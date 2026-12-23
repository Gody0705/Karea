import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, MyVerification, Profile, VerificationReasonCode } from '@/types/database'
import type { MessageKey } from '@/lib/i18n/translate'

export const VERIFICATION_BUCKET = 'verification-selfies'
const SIGNED_URL_TTL_SECONDS = 600
const AUTO_VERIFICATION_TIMEOUT_MS = 35_000

/** Événement du navigateur : visage validé à l'instant (le bonus de bienvenue est alors contrôlé tout de suite) */
export const VERIFICATION_APPROVED_EVENT = 'karea:verification-approved'

export function announceVerificationApproved() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(VERIFICATION_APPROVED_EVENT))
}

/** Motifs des refus automatiques, traduits dans la langue de la membre */
const REASON_KEYS: Record<VerificationReasonCode, MessageKey> = {
  no_face: 'verification.reasonNoFace',
  multiple_faces: 'verification.reasonMultipleFaces',
  profile_photo_changed: 'verification.reasonPhotoChanged',
  manual_review: 'verification.manualReviewText',
}

/**
 * Texte d'une demande en attente : message neutre quand elle nécessite un contrôle manuel
 * (la raison n'est jamais montrée à la membre), sinon le texte habituel.
 */
export function pendingVerificationText(verification: Pick<MyVerification, 'reason_code'>, t: (key: MessageKey) => string) {
  return verification.reason_code === 'manual_review' ? t('verification.manualReviewText') : t('verification.pendingText')
}

/** Motif à afficher : traduit pour un refus automatique, texte de l'admin pour un refus manuel. */
export function verificationReason(verification: Pick<MyVerification, 'rejection_reason' | 'reason_code'>, t: (key: MessageKey) => string) {
  const key = verification.reason_code ? REASON_KEYS[verification.reason_code] : undefined
  return key ? t(key) : verification.rejection_reason || null
}

type Client = SupabaseClient<Database>

/**
 * Une femme dont le profil n'est pas encore validé (les hommes ne sont jamais concernés).
 * `is_verified` absent = migration de vérification pas encore appliquée : personne n'est bloqué.
 */
export function needsVerification(profile: Pick<Profile, 'gender' | 'is_verified'> | null | undefined) {
  return profile?.gender === 'female' && profile.is_verified === false
}

/**
 * Galerie : une femme non vérifiée n'y apparaît jamais. La base la masque déjà à tous les hommes,
 * sauf à ceux avec qui elle a une conversation (pour la messagerie) : on l'écarte aussi dans ce cas.
 */
export function isListedInGallery(profile: Pick<Profile, 'gender' | 'is_verified'>) {
  return !needsVerification(profile)
}

/**
 * Codes levés par la base (triggers d'appels et de gains) :
 * 'self' = l'utilisatrice elle-même n'est pas vérifiée, 'partner' = l'autre personne ne l'est pas.
 */
export function getVerificationErrorCode(message: string | null | undefined): 'self' | 'partner' | null {
  if (!message) return null
  if (message.includes('KAREA_VERIFICATION_REQUIRED')) return 'self'
  if (message.includes('KAREA_PARTNER_NOT_VERIFIED')) return 'partner'
  return null
}

/** Envoie le selfie dans le bucket privé puis le soumet à la validation. */
export async function submitVerificationSelfie(supabase: Client, userId: string, selfie: Blob) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const storage = supabase.storage.from(VERIFICATION_BUCKET)

  const { error: uploadError } = await storage.upload(path, selfie, { contentType: 'image/jpeg', upsert: false })
  if (uploadError) throw uploadError

  const { data, error } = await supabase.rpc('submit_verification_selfie', { p_path: path })
  if (error) {
    await storage.remove([path])
    throw error
  }

  // Nettoyage silencieux de l'ancien selfie refusé
  if (data?.previous_path && data.previous_path !== path) {
    await storage.remove([data.previous_path])
  }
}

/**
 * Demande au serveur l'analyse automatique du selfie qui vient d'être envoyé (Face++).
 * Ne lève jamais d'erreur : null si le service ne répond pas (la demande reste alors en attente,
 * pour la vérification manuelle).
 */
export async function requestAutoVerification(): Promise<'verified' | 'rejected' | 'manual' | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), AUTO_VERIFICATION_TIMEOUT_MS)
  try {
    const response = await fetch('/api/verification/auto', { method: 'POST', cache: 'no-store', signal: controller.signal })
    if (!response.ok) return null
    const { result } = (await response.json()) as { result?: string }
    if (result === 'verified') announceVerificationApproved()
    return result === 'verified' || result === 'rejected' || result === 'manual' ? result : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function getSelfieSignedUrl(supabase: Client, path: string) {
  const { data, error } = await supabase.storage.from(VERIFICATION_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
  if (error) throw error
  return data.signedUrl
}
