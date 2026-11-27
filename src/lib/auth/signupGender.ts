import type { User } from '@supabase/supabase-js'

export type SignupGender = 'male' | 'female'

// Genre choisi avant l'inscription, en attente d'être enregistré dans le profil une fois le compte créé.
// localStorage : survit à la redirection Google et au lien de confirmation ouvert dans un nouvel onglet.
const STORAGE_KEY = 'karea_signup_gender'
// Au-delà, le choix est considéré comme abandonné (ex. appareil partagé) et l'écran de choix réapparaît.
const MAX_AGE_MS = 24 * 60 * 60 * 1000
// Copie dans les métadonnées du compte (inscription par e-mail), si le lien de confirmation est ouvert dans un autre navigateur.
export const SIGNUP_GENDER_METADATA_KEY = 'signup_gender'

const isGender = (value: unknown): value is SignupGender => value === 'male' || value === 'female'

export function readSignupGender(): SignupGender | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    // Ancien format (valeur brute, sans date)
    if (isGender(raw)) return raw
    const { gender, savedAt } = JSON.parse(raw) as { gender?: unknown; savedAt?: unknown }
    if (!isGender(gender) || typeof savedAt !== 'number' || Date.now() - savedAt > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return null
    }
    return gender
  } catch {
    return null
  }
}

export function saveSignupGender(gender: SignupGender) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ gender, savedAt: Date.now() }))
  } catch {
    // Stockage indisponible (navigation privée) : l'onboarding redemandera simplement le genre.
  }
}

export function clearSignupGender() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Rien à nettoyer
  }
}

/** Genre choisi avant l'inscription : celui du compte en priorité, sinon celui mémorisé dans ce navigateur. */
export function getPendingSignupGender(user: User): SignupGender | null {
  const fromAccount = user.user_metadata?.[SIGNUP_GENDER_METADATA_KEY]
  return isGender(fromAccount) ? fromAccount : readSignupGender()
}
