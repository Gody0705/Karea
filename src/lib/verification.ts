import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Profile } from '@/types/database'

export const VERIFICATION_BUCKET = 'verification-selfies'
const SIGNED_URL_TTL_SECONDS = 600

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

export async function getSelfieSignedUrl(supabase: Client, path: string) {
  const { data, error } = await supabase.storage.from(VERIFICATION_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
  if (error) throw error
  return data.signedUrl
}
