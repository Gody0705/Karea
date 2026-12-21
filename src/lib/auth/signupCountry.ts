import type { User } from '@supabase/supabase-js'
import { isCountryCode } from '@/lib/utils/country'

/**
 * Pays de résidence choisi à l'inscription.
 * - Inscription par e-mail : envoyé dans les métadonnées du compte (« country »).
 * - Inscription Google : gardé dans ce navigateur pendant le passage par Google, puis écrit sur le profil
 *   à sa création (onboarding).
 * - Compte Google créé depuis /login (aucun choix) : pays de la connexion, sinon la RD Congo.
 */

/** Pays proposé quand rien n'est choisi ni détecté (marché principal). */
export const DEFAULT_SIGNUP_COUNTRY = 'CD'
/** Clé des métadonnées du compte (inscription par e-mail). */
export const SIGNUP_COUNTRY_METADATA_KEY = 'country'

// localStorage : survit à la redirection Google et au lien de confirmation
const STORAGE_KEY = 'karea_signup_country'
// Au-delà, le choix est considéré comme oublié (appareil prêté)
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const DETECT_TIMEOUT_MS = 3000

const normalize = (value: unknown): string | null => {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return isCountryCode(code) ? code : null
}

export function readPendingSignupCountry(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { code, savedAt } = JSON.parse(raw) as { code?: unknown; savedAt?: unknown }
    const country = normalize(code)
    if (!country || typeof savedAt !== 'number' || Date.now() - savedAt > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }
    return country
  } catch {
    return null
  }
}

export function savePendingSignupCountry(code: string) {
  try {
    const country = normalize(code)
    if (country) localStorage.setItem(STORAGE_KEY, JSON.stringify({ code: country, savedAt: Date.now() }))
  } catch {
    // Stockage indisponible (navigation privée) : le pays de la connexion sera utilisé
  }
}

export function clearPendingSignupCountry() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Rien à nettoyer
  }
}

/** Pays de la connexion (donné par Vercel, voir /api/country), ou null s'il est inconnu. */
export async function fetchDetectedCountry(): Promise<string | null> {
  try {
    const response = await fetch('/api/country', { cache: 'no-store', signal: AbortSignal.timeout(DETECT_TIMEOUT_MS) })
    if (!response.ok) return null
    const body: unknown = await response.json()
    return normalize(typeof body === 'object' && body !== null ? (body as { country?: unknown }).country : null)
  } catch {
    return null
  }
}

/** Pays à enregistrer sur un nouveau profil : choix de l'inscription, sinon pays de la connexion, sinon la RD Congo. */
export async function resolveSignupCountry(user: User): Promise<string> {
  return (
    normalize(user.user_metadata?.[SIGNUP_COUNTRY_METADATA_KEY]) ??
    readPendingSignupCountry() ??
    (await fetchDetectedCountry()) ??
    DEFAULT_SIGNUP_COUNTRY
  )
}
