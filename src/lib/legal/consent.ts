import type { SupabaseClient, User } from '@supabase/supabase-js'
import { LEGAL_VERSION } from '@/content/legal/constants'

/**
 * Case obligatoire à l'inscription : « J'ai 18 ans ou plus et j'accepte les conditions d'utilisation
 * et la politique de confidentialité ». L'acceptation est gardée dans les métadonnées du compte
 * (date + version des textes), pour ne pas la redemander et pour en garder une trace.
 *
 * - Inscription par e-mail : écrite directement à la création du compte.
 * - Inscription Google depuis /register : gardée dans le navigateur le temps de la redirection Google,
 *   puis écrite dans le compte au début de l'onboarding.
 * - Compte Google créé depuis /login (case jamais cochée) : l'onboarding demande la case avant de créer le profil.
 */

export const TERMS_ACCEPTED_AT_KEY = 'terms_accepted_at'
export const TERMS_VERSION_KEY = 'terms_version'

const STORAGE_KEY = 'karea_terms_accepted'
// Le temps de passer par Google (ou d'ouvrir le lien de confirmation) ; au-delà, la case est redemandée.
const MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Métadonnées à joindre au compte au moment où la case est cochée. */
export function termsAcceptanceMetadata(acceptedAt = new Date()): Record<string, string> {
  return { [TERMS_ACCEPTED_AT_KEY]: acceptedAt.toISOString(), [TERMS_VERSION_KEY]: LEGAL_VERSION }
}

/** Le compte a-t-il déjà accepté les textes (n'importe quelle version) ? */
export function hasAcceptedTerms(user: User): boolean {
  const value = user.user_metadata?.[TERMS_ACCEPTED_AT_KEY]
  return typeof value === 'string' && value.length > 0
}

/** Case cochée sur /register juste avant le bouton Google. */
export function savePendingTermsAcceptance() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ acceptedAt: new Date().toISOString(), version: LEGAL_VERSION, savedAt: Date.now() }))
  } catch {
    // Stockage indisponible (navigation privée) : la case sera redemandée au début de l'onboarding.
  }
}

function readPendingTermsAcceptance(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { acceptedAt, version, savedAt } = JSON.parse(raw) as { acceptedAt?: unknown; version?: unknown; savedAt?: unknown }
    if (
      typeof acceptedAt !== 'string' ||
      version !== LEGAL_VERSION ||
      typeof savedAt !== 'number' ||
      Date.now() - savedAt > MAX_AGE_MS ||
      Number.isNaN(Date.parse(acceptedAt))
    ) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }
    return acceptedAt
  } catch {
    return null
  }
}

export function clearPendingTermsAcceptance() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Rien à nettoyer
  }
}

/**
 * Case cochée sur /register avant Google : l'écrit dans le compte. Renvoie true si le compte
 * a maintenant accepté les textes.
 */
export async function attachPendingTermsAcceptance(supabase: SupabaseClient, user: User): Promise<boolean> {
  if (hasAcceptedTerms(user)) {
    clearPendingTermsAcceptance()
    return true
  }
  const acceptedAt = readPendingTermsAcceptance()
  if (!acceptedAt) return false
  const { error } = await supabase.auth.updateUser({ data: termsAcceptanceMetadata(new Date(acceptedAt)) })
  if (error) {
    console.error('[legal] Enregistrement de l’acceptation impossible :', error.message)
    return false
  }
  clearPendingTermsAcceptance()
  return true
}

/** Case cochée au début de l'onboarding. */
export async function acceptTermsNow(supabase: SupabaseClient): Promise<boolean> {
  const { error } = await supabase.auth.updateUser({ data: termsAcceptanceMetadata() })
  if (error) {
    console.error('[legal] Enregistrement de l’acceptation impossible :', error.message)
    return false
  }
  clearPendingTermsAcceptance()
  return true
}
