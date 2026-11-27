/**
 * Service de la galerie de photos Karea (hommes & femmes).
 *
 * Flux d'envoi sécurisé (aucune clé secrète côté client) :
 *   1. Validation + compression locale (imageProcessing.ts)
 *   2. RPC `create_profile_photo_slot` → le serveur réserve un chemin et applique
 *      la limite de 15 photos + la limite de débit
 *   3. Envoi Storage sur ce chemin exact (politique RLS : chemin réservé uniquement)
 *   4. RPC `finalize_profile_photo` → le serveur vérifie la présence, le type et la taille
 *      des fichiers puis publie la photo
 *   En cas d'échec : `cancel_profile_photo_upload` + suppression des fichiers envoyés.
 *
 * Les fichiers obsolètes passent par une file de nettoyage côté base, vidée automatiquement
 * (avec reprise) par `flushPhotoCleanup`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ProfilePhoto } from '@/types/database'
import {
  GALLERY_MAX_PHOTOS,
  PhotoValidationError,
  processAvatarCrop,
  processAvatarImage,
  processGalleryImage,
  type CropArea,
} from './imageProcessing'

/** Bucket public en lecture (URLs stables, affichage immédiat) ; écriture sur emplacement réservé uniquement */
export const GALLERY_BUCKET = 'profile-photos'
export const AVATAR_BUCKET = 'avatars'

type KareaClient = SupabaseClient<Database>

export interface GalleryPhoto {
  id: string
  userId: string
  /** Chemin du fichier grand format (identifie la photo de profil) */
  storagePath: string
  /** Ordre d'ajout (le plus petit = la plus ancienne) */
  position: number
  thumbUrl: string
  fullUrl: string
  width: number | null
  height: number | null
  createdAt: string
  updatedAt: string
}

/** Traduit les erreurs techniques (Postgres / Storage / réseau) en messages compréhensibles. */
export function toFriendlyPhotoError(error: unknown): string {
  if (error instanceof PhotoValidationError) return error.message

  const raw =
    typeof error === 'string'
      ? error
      : (error as { message?: string; error?: string })?.message ||
        (error as { error?: string })?.error ||
        ''
  const msg = raw.toUpperCase()

  if (msg.includes('PHOTO_LIMIT_REACHED')) {
    return `Limite atteinte : ${GALLERY_MAX_PHOTOS} photos maximum. Supprimez une photo pour en ajouter une nouvelle.`
  }
  if (msg.includes('PHOTO_RATE_LIMIT')) {
    return 'Trop d’envois en peu de temps. Patientez quelques minutes avant de réessayer.'
  }
  if (msg.includes('INVALID_FILE_TYPE') || msg.includes('MIME') || msg.includes('INVALID_MIME_TYPE')) {
    return 'Format non autorisé. Formats acceptés : JPEG, PNG ou WebP.'
  }
  if (msg.includes('PAYLOAD TOO LARGE') || msg.includes('EXCEEDED THE MAXIMUM') || msg.includes('ENTITY TOO LARGE')) {
    return 'Photo trop lourde. La taille maximale est de 5 Mo.'
  }
  if (msg.includes('UPLOAD_INCOMPLETE')) {
    return 'L’envoi de la photo n’a pas abouti. Vérifiez votre connexion et réessayez.'
  }
  if (msg.includes('INVALID_AVATAR_URL')) {
    return 'Cette photo ne peut pas devenir votre photo de profil. Choisissez une photo de votre galerie ou importez-en une.'
  }
  if (msg.includes('PHOTO_NOT_FOUND')) {
    return 'Cette photo n’existe plus ou ne vous appartient pas.'
  }
  if (msg.includes('NOT_AUTHENTICATED') || msg.includes('JWT')) {
    return 'Votre session a expiré. Reconnectez-vous puis réessayez.'
  }
  if (msg.includes('ROW-LEVEL SECURITY') || msg.includes('UNAUTHORIZED') || msg.includes('403')) {
    return 'Action non autorisée sur cette photo.'
  }
  if (msg.includes('FAILED TO FETCH') || msg.includes('NETWORK') || msg.includes('TIMEOUT')) {
    return 'Connexion Internet instable. Vérifiez votre réseau et réessayez.'
  }
  return 'Une erreur est survenue avec cette photo. Veuillez réessayer.'
}

// ------------------------------------------------------------------------------
// LECTURE
// ------------------------------------------------------------------------------

/** URL publique d'un fichier de la galerie (aucun appel réseau). */
export function getGalleryPublicUrl(supabase: KareaClient, path: string): string {
  return supabase.storage.from(GALLERY_BUCKET).getPublicUrl(path).data.publicUrl
}

export function toGalleryPhoto(supabase: KareaClient, row: ProfilePhoto): GalleryPhoto {
  return {
    id: row.id,
    userId: row.user_id,
    storagePath: row.storage_path,
    position: row.position,
    thumbUrl: getGalleryPublicUrl(supabase, row.thumb_path),
    fullUrl: getGalleryPublicUrl(supabase, row.storage_path),
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** Cette photo est-elle la photo de profil (`profiles.avatar_url`) ? */
export function isProfilePhoto(photo: Pick<GalleryPhoto, 'storagePath'>, avatarUrl: string | null | undefined): boolean {
  if (!avatarUrl) return false
  return avatarUrl.split('?')[0].endsWith(`/${GALLERY_BUCKET}/${photo.storagePath}`)
}

/**
 * Récupère les photos publiées d'un utilisateur (les plus récentes en premier),
 * avec l'URL publique de la miniature et de la version grand format.
 */
export async function fetchGalleryPhotos(supabase: KareaClient, userId: string): Promise<GalleryPhoto[]> {
  const { data, error } = await supabase
    .from('profile_photos')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'ready')
    .order('position', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(GALLERY_MAX_PHOTOS)

  if (error) throw error
  return ((data || []) as ProfilePhoto[]).map((row) => toGalleryPhoto(supabase, row))
}

// ------------------------------------------------------------------------------
// PHOTO DE PROFIL (choisie parmi les photos de la galerie, visible par tous)
// ------------------------------------------------------------------------------

/**
 * Définit une photo de la galerie comme photo de profil. Renvoie la nouvelle URL.
 * Si l'ancienne photo de profil était une photo importée (bucket `avatars`), son fichier est supprimé.
 */
export async function setProfilePhoto(
  supabase: KareaClient,
  userId: string,
  photo: Pick<GalleryPhoto, 'storagePath'>,
  previousUrl?: string | null
): Promise<string> {
  const url = getGalleryPublicUrl(supabase, photo.storagePath)
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: url, updated_at: new Date().toISOString() })
    .eq('id', userId)
  if (error) throw error
  await removeUploadedAvatar(supabase, userId, previousUrl)
  return url
}

/** Retire la photo de profil (le fichier importé éventuel est supprimé ; la galerie n'est pas touchée). */
export async function removeProfilePhoto(
  supabase: KareaClient,
  userId: string,
  previousUrl: string | null | undefined
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_url: null, updated_at: new Date().toISOString() })
    .eq('id', userId)
  if (error) throw error
  await removeUploadedAvatar(supabase, userId, previousUrl)
}

/**
 * Première photo publiée (la plus ancienne) de chaque profil demandé : sert d'image
 * de repli pour les profils sans photo de profil. Renvoie userId -> URL publique.
 */
export async function fetchCoverPhotoUrls(supabase: KareaClient, userIds: string[]): Promise<Map<string, string>> {
  const covers = new Map<string, string>()
  const ids = [...new Set(userIds)]
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    const { data, error } = await supabase
      .from('profile_photos')
      .select('user_id, storage_path, position, created_at')
      .in('user_id', chunk)
      .eq('status', 'ready')
      .order('position', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(chunk.length * GALLERY_MAX_PHOTOS)
    if (error) throw error
    for (const row of (data || []) as Pick<ProfilePhoto, 'user_id' | 'storage_path'>[]) {
      if (!covers.has(row.user_id)) covers.set(row.user_id, getGalleryPublicUrl(supabase, row.storage_path))
    }
  }
  return covers
}

/**
 * Photo de profil par défaut : si l'utilisateur n'en a pas encore, la photo donnée
 * (ou à défaut la plus ancienne de sa galerie) le devient. Sans effet sinon.
 * Renvoie la nouvelle URL, ou null si rien n'a changé.
 */
export async function ensureDefaultProfilePhoto(
  supabase: KareaClient,
  userId: string,
  photo?: Pick<GalleryPhoto, 'storagePath'>
): Promise<string | null> {
  let path = photo?.storagePath
  if (!path) {
    const { data } = await supabase
      .from('profile_photos')
      .select('storage_path')
      .eq('user_id', userId)
      .eq('status', 'ready')
      .order('position', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle<{ storage_path: string }>()
    path = data?.storage_path
  }
  if (!path) return null

  const url = getGalleryPublicUrl(supabase, path)
  // Mise à jour conditionnelle : ne remplace jamais une photo de profil existante
  const { data, error } = await supabase
    .from('profiles')
    .update({ avatar_url: url, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .is('avatar_url', null)
    .select('avatar_url')
  if (error) throw error
  return data && data.length > 0 ? url : null
}

/** Photo de profil actuelle en base (après une suppression ou un remplacement). */
export async function fetchAvatarUrl(supabase: KareaClient, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('avatar_url')
    .eq('id', userId)
    .maybeSingle<{ avatar_url: string | null }>()
  if (error) throw error
  return data?.avatar_url ?? null
}

// ------------------------------------------------------------------------------
// NETTOYAGE (ANTI-ORPHELINS)
// ------------------------------------------------------------------------------

/**
 * Vide la file de nettoyage de l'utilisateur courant. Sans effet si elle est vide.
 * Peut être appelée à tout moment : les chemins encore utilisés ne sont jamais renvoyés.
 */
export async function flushPhotoCleanup(supabase: KareaClient): Promise<void> {
  try {
    const { data: paths, error } = await supabase.rpc('get_profile_photo_cleanup_paths')
    if (error || !paths || paths.length === 0) return

    const { error: removeError } = await supabase.storage.from(GALLERY_BUCKET).remove(paths)
    if (removeError) return

    // Second appel : purge les entrées dont les fichiers sont désormais supprimés
    await supabase.rpc('get_profile_photo_cleanup_paths')
  } catch {
    // Le nettoyage sera retenté au prochain passage
  }
}

async function removeQuietly(supabase: KareaClient, paths: string[]) {
  const clean = paths.filter(Boolean)
  if (clean.length === 0) return
  try {
    await supabase.storage.from(GALLERY_BUCKET).remove(clean)
  } catch {
    // Les chemins restent dans la file de nettoyage côté base
  }
}

// ------------------------------------------------------------------------------
// ÉCRITURE
// ------------------------------------------------------------------------------

async function uploadPair(
  supabase: KareaClient,
  slot: { storage_path: string; thumb_path: string },
  full: { blob: Blob; mime: string },
  thumb: { blob: Blob; mime: string }
) {
  // Chemins versionnés et immuables : cache navigateur/CDN longue durée
  const options = { upsert: false, cacheControl: '31536000' }

  const [thumbRes, fullRes] = await Promise.all([
    supabase.storage
      .from(GALLERY_BUCKET)
      .upload(slot.thumb_path, thumb.blob, { ...options, contentType: thumb.mime }),
    supabase.storage
      .from(GALLERY_BUCKET)
      .upload(slot.storage_path, full.blob, { ...options, contentType: full.mime }),
  ])

  if (thumbRes.error) throw thumbRes.error
  if (fullRes.error) throw fullRes.error
}

/** Ajoute une nouvelle photo à la galerie de l'utilisateur connecté. */
export async function addGalleryPhoto(supabase: KareaClient, file: File): Promise<ProfilePhoto> {
  const { full, thumb } = await processGalleryImage(file)

  const { data: slot, error: slotError } = await supabase.rpc('create_profile_photo_slot', {
    p_ext: full.ext,
  })
  if (slotError || !slot) throw slotError || new Error('UPLOAD_INCOMPLETE')

  try {
    await uploadPair(supabase, slot, full, thumb)

    const { data: photo, error: finalizeError } = await supabase.rpc('finalize_profile_photo', {
      p_photo_id: slot.id,
      p_width: full.width,
      p_height: full.height,
    })
    if (finalizeError || !photo) throw finalizeError || new Error('UPLOAD_INCOMPLETE')

    return photo
  } catch (err) {
    // Annulation propre : libère l'emplacement et supprime les fichiers déjà envoyés
    try {
      const { data: paths } = await supabase.rpc('cancel_profile_photo_upload', { p_photo_id: slot.id })
      await removeQuietly(supabase, paths || [slot.storage_path, slot.thumb_path])
    } catch {
      // La réservation expirera automatiquement (30 min) et sera nettoyée
    }
    throw err
  }
}

/** Remplace une photo existante (même emplacement, même ordre d'affichage). */
export async function replaceGalleryPhoto(
  supabase: KareaClient,
  photoId: string,
  file: File
): Promise<ProfilePhoto> {
  const { full, thumb } = await processGalleryImage(file)

  const { data: slot, error: slotError } = await supabase.rpc('begin_replace_profile_photo', {
    p_photo_id: photoId,
    p_ext: full.ext,
  })
  if (slotError || !slot) throw slotError || new Error('UPLOAD_INCOMPLETE')

  try {
    await uploadPair(supabase, slot, full, thumb)

    const { data: result, error: finalizeError } = await supabase.rpc('finalize_replace_profile_photo', {
      p_photo_id: photoId,
      p_width: full.width,
      p_height: full.height,
    })
    if (finalizeError || !result) throw finalizeError || new Error('UPLOAD_INCOMPLETE')

    // Suppression immédiate des anciens fichiers (sinon reprise via la file de nettoyage)
    await removeQuietly(supabase, result.old_paths || [])
    void flushPhotoCleanup(supabase)

    return result.photo
  } catch (err) {
    try {
      const { data: paths } = await supabase.rpc('cancel_profile_photo_upload', { p_photo_id: photoId })
      await removeQuietly(supabase, paths || [])
    } catch {
      // Expiration automatique de la réservation
    }
    throw err
  }
}

/** Supprime définitivement une photo (ligne + fichiers). */
export async function deleteGalleryPhoto(supabase: KareaClient, photoId: string): Promise<void> {
  const { data: paths, error } = await supabase.rpc('delete_profile_photo', { p_photo_id: photoId })
  if (error) throw error

  await removeQuietly(supabase, paths || [])
  void flushPhotoCleanup(supabase)
}

// ------------------------------------------------------------------------------
// PHOTO PRINCIPALE (indépendante de la galerie, bucket public existant `avatars`)
// ------------------------------------------------------------------------------

function avatarPathFromUrl(url: string | null | undefined, userId: string): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`
  const idx = url.indexOf(marker)
  if (idx === -1) return null
  const path = decodeURIComponent(url.slice(idx + marker.length).split('?')[0])
  // On ne supprime jamais un fichier hors du dossier de l'utilisateur
  return path.startsWith(`${userId}/`) ? path : null
}

/** La photo de profil est-elle une photo importée (bucket `avatars`) de cet utilisateur ? */
export function isUploadedAvatar(url: string | null | undefined, userId: string): boolean {
  return avatarPathFromUrl(url, userId) !== null
}

async function removeUploadedAvatar(supabase: KareaClient, userId: string, url: string | null | undefined) {
  const path = avatarPathFromUrl(url, userId)
  if (!path) return
  try {
    await supabase.storage.from(AVATAR_BUCKET).remove([path])
  } catch {
    // Fichier orphelin sans conséquence : il n'est plus référencé
  }
}

/**
 * Importe une nouvelle photo de profil (recadrée si `crop` est fourni) et l'enregistre.
 * Ne compte PAS dans la limite des 15 photos de galerie. L'ancien fichier importé est supprimé.
 */
export async function updateMainPhoto(
  supabase: KareaClient,
  userId: string,
  file: File,
  previousUrl: string | null,
  crop?: CropArea
): Promise<string> {
  const processed = crop ? await processAvatarCrop(file, crop) : await processAvatarImage(file)
  const path = `${userId}/avatar-${Date.now()}.${processed.ext}`

  const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(path, processed.blob, {
    upsert: false,
    contentType: processed.mime,
    cacheControl: '31536000',
  })
  if (uploadError) throw uploadError

  const {
    data: { publicUrl },
  } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path)

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
    .eq('id', userId)

  if (updateError) {
    await supabase.storage.from(AVATAR_BUCKET).remove([path]).catch(() => undefined)
    throw updateError
  }

  const oldPath = avatarPathFromUrl(previousUrl, userId)
  if (oldPath && oldPath !== path) {
    await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]).catch(() => undefined)
  }

  return publicUrl
}
