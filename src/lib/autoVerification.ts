/**
 * Vérification automatique des selfies : UNIQUEMENT côté serveur (route /api/verification/auto).
 *
 * Service utilisé : Face++ (src/lib/faceVerification/facepp.ts). Amazon Rekognition, bloqué par Amazon,
 * est gardé mais désactivé : il ne sert que si KAREA_FACE_PROVIDER=rekognition (variable de Vercel).
 *
 * Étapes : la base autorise l'analyse (interrupteur, demande en attente, limite sur 24 h), le serveur
 * télécharge le selfie et la photo de profil depuis Supabase Storage, les convertit en JPEG de moins de 2 Mo
 * (formats et poids acceptés par Face++ et Amazon), compte les visages et estime le genre sur le selfie,
 * puis compare les deux visages. Il transmet les mesures à la base, qui décide (seuil donné par Face++
 * pour cette comparaison, ou seuils de Karea pour Amazon).
 *
 * Toute panne (clés absentes, service indisponible ou saturé, image illisible) laisse la demande
 * « En attente » pour la vérification manuelle : cette fonction ne lève jamais d'erreur.
 */
import sharp from 'sharp'
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin'
import { VERIFICATION_BUCKET } from '@/lib/verification'
import { faceppServiceFromEnv } from '@/lib/faceVerification/facepp'
import { rekognitionServiceFromEnv } from '@/lib/faceVerification/rekognition'
import type { DetectedGender, FaceProviderName, FaceService } from '@/lib/faceVerification/types'

/** Résultat renvoyé au navigateur : la page relit ensuite le statut avec get_my_verification. */
export type AutoVerificationResult = 'verified' | 'rejected' | 'manual'

const PUBLIC_PHOTO_BUCKETS = ['avatars', 'profile-photos'] as const
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024
// Face++ refuse les images de plus de 2 Mo (Amazon : 5 Mo) : on vise un peu moins, en réduisant si besoin
const MAX_IMAGE_BYTES = 2 * 1024 * 1024 - 64 * 1024
const JPEG_STEPS = [
  { side: 1600, quality: 90 },
  { side: 1280, quality: 82 },
  { side: 1024, quality: 75 },
] as const

const MISSING_KEYS: Record<FaceProviderName, string> = {
  facepp: 'clés Face++ absentes (FACEPP_API_KEY, FACEPP_API_SECRET)',
  rekognition: 'clés AWS absentes (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)',
}

type Failure = 'service_error' | 'no_profile_photo'

interface Measures {
  selfieFaces?: number
  /** Genre estimé sur le selfie (un seul visage) ; confiance en % avec Amazon seulement */
  gender?: DetectedGender | null
  genderConfidence?: number | null
  similarity?: number | null
  /** Seuil donné par Face++ pour cette comparaison */
  matchThreshold?: number | null
  profileFaces?: number | null
  failure?: Failure
  error?: string
}

/** Service actif : Face++, sauf KAREA_FACE_PROVIDER=rekognition (Amazon, actuellement bloqué). */
export function activeFaceProvider(): FaceProviderName {
  return process.env.KAREA_FACE_PROVIDER?.trim().toLowerCase() === 'rekognition' ? 'rekognition' : 'facepp'
}

function faceServiceFromEnv(provider: FaceProviderName): FaceService | null {
  return provider === 'rekognition' ? rekognitionServiceFromEnv() : faceppServiceFromEnv()
}

/**
 * Photo de profil exploitable : une URL publique de NOTRE stockage Supabase (bucket avatars ou
 * profile-photos), dans le dossier de la membre. Une URL externe (ex. Google) ne l'est pas.
 */
export function profilePhotoObject(avatarUrl: string | null | undefined, supabaseUrl: string | undefined, userId: string) {
  if (!avatarUrl || !supabaseUrl) return null
  let photo: URL
  let base: URL
  try {
    photo = new URL(avatarUrl)
    base = new URL(supabaseUrl)
  } catch {
    return null
  }
  if (photo.origin !== base.origin) return null

  const match = photo.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/)
  if (!match || !(PUBLIC_PHOTO_BUCKETS as readonly string[]).includes(match[1])) return null

  let path: string
  try {
    path = decodeURIComponent(match[2])
  } catch {
    return null
  }
  if (!path.startsWith(`${userId}/`) || path.split('/').includes('..')) return null
  return { bucket: match[1], path }
}

export async function download(admin: AdminClient, bucket: string, path: string): Promise<Buffer> {
  const { data, error } = await admin.storage.from(bucket).download(path)
  if (error || !data) throw new Error(`download_failed: ${error?.message ?? 'fichier introuvable'}`)
  if (data.size > MAX_DOWNLOAD_BYTES) throw new Error('download_failed: fichier trop volumineux')
  return Buffer.from(await data.arrayBuffer())
}

/** JPEG redressé (orientation EXIF), réduit jusqu'à passer sous 2 Mo : format accepté par les deux services. */
export async function toJpeg(input: Buffer): Promise<Buffer> {
  for (const { side, quality } of JPEG_STEPS) {
    const output = await sharp(input)
      .rotate()
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality })
      .toBuffer()
    if (output.length <= MAX_IMAGE_BYTES) return output
  }
  throw new Error('image trop lourde, même réduite')
}

export function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300)
  return String(err).slice(0, 300)
}

/** Mesures : nombre de visages et genre sur le selfie, puis ressemblance avec la photo de profil. */
async function measure(
  admin: AdminClient,
  service: FaceService,
  selfiePath: string,
  profile: { bucket: string; path: string } | null
): Promise<Measures> {
  let selfie: Buffer
  try {
    selfie = await toJpeg(await download(admin, VERIFICATION_BUCKET, selfiePath))
  } catch (err) {
    return { failure: 'service_error', error: `selfie: ${describeError(err)}` }
  }

  let detected: Awaited<ReturnType<FaceService['detectSelfie']>>
  try {
    detected = await service.detectSelfie(selfie)
  } catch (err) {
    return { failure: 'service_error', error: `${service.label} : ${describeError(err)}` }
  }

  // Aucun visage ou plusieurs : inutile de comparer, la base refuse avec un motif clair
  if (detected.faces !== 1) return { selfieFaces: detected.faces }

  // Le genre est toujours transmis : c'est la base qui décide. La comparaison a lieu quand même,
  // pour que l'admin ait aussi le score de ressemblance.
  const face: Measures = { selfieFaces: 1, gender: detected.gender, genderConfidence: detected.genderConfidence }

  if (!profile) return { ...face, failure: 'no_profile_photo', error: 'photo de profil absente ou externe' }

  let profileJpeg: Buffer
  try {
    profileJpeg = await toJpeg(await download(admin, profile.bucket, profile.path))
  } catch (err) {
    return { ...face, failure: 'no_profile_photo', error: `photo de profil: ${describeError(err)}` }
  }

  try {
    const compared = await service.compare(selfie, profileJpeg)
    return { ...face, similarity: compared.similarity, matchThreshold: compared.matchThreshold, profileFaces: compared.profileFaces }
  } catch (err) {
    return { ...face, failure: 'service_error', error: `${service.label} : ${describeError(err)}` }
  }
}

/** Analyse automatique du selfie en attente de cette membre (identifiée par sa session). */
export async function runAutoVerification(userId: string): Promise<AutoVerificationResult> {
  try {
    const admin = createAdminClient()
    if (!admin) {
      console.warn('[auto-verification] SUPABASE_SERVICE_ROLE_KEY absente : vérification manuelle.')
      return 'manual'
    }

    const { data: begin, error: beginError } = await admin.rpc('begin_auto_verification', { p_user_id: userId })
    if (beginError || !begin) {
      console.error('[auto-verification] Démarrage impossible :', beginError?.message)
      return 'manual'
    }
    if (!begin.proceed) return 'manual'

    const provider = activeFaceProvider()
    const service = faceServiceFromEnv(provider)
    const measures: Measures = service
      ? await measure(
          admin,
          service,
          begin.selfie_path,
          profilePhotoObject(begin.avatar_url, process.env.NEXT_PUBLIC_SUPABASE_URL, userId)
        ).catch((err): Measures => ({ failure: 'service_error', error: describeError(err) }))
      : { failure: 'service_error', error: MISSING_KEYS[provider] }

    if (measures.failure === 'service_error') console.error(`[auto-verification] ${provider} :`, measures.error)

    const { data: finish, error: finishError } = await admin.rpc('finish_auto_verification', {
      p_attempt_id: begin.attempt_id,
      p_selfie_faces: measures.selfieFaces ?? null,
      p_similarity: measures.similarity ?? null,
      p_profile_faces: measures.profileFaces ?? null,
      p_failure: measures.failure ?? null,
      p_error: measures.error ?? null,
      p_gender: measures.gender ?? null,
      p_gender_confidence: measures.genderConfidence ?? null,
      p_provider: provider,
      // Seuil de Face++ pour cette comparaison ; la base refuse un seuil venant d'Amazon
      p_match_threshold: provider === 'facepp' ? (measures.matchThreshold ?? null) : null,
    })
    if (finishError || !finish) {
      console.error('[auto-verification] Enregistrement impossible :', finishError?.message)
      return 'manual'
    }

    return finish.status === 'verified' ? 'verified' : finish.status === 'rejected' ? 'rejected' : 'manual'
  } catch (err) {
    console.error('[auto-verification] Erreur inattendue :', describeError(err))
    return 'manual'
  }
}
