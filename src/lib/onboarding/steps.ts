import type { User } from '@supabase/supabase-js'
import type { createClient } from '@/lib/supabase/client'
import type { MyVerification, Profile } from '@/types/database'

type Client = ReturnType<typeof createClient>

/**
 * Inscription guidée, un écran par étape. L'étape se déduit des données du compte, ce qui permet
 * de reprendre là où on s'est arrêté (autre appareil, application fermée en plein milieu…).
 * - gender : avant les étapes numérotées, seulement si le profil n'existe pas encore
 * - name   : prénom
 * - photo  : photo de profil
 * - selfie : selfie de vérification (femmes uniquement)
 */
export type OnboardingStep = 'gender' | 'name' | 'photo' | 'selfie' | 'done'

export type OnboardingProfile = Pick<Profile, 'id' | 'gender' | 'first_name' | 'avatar_url'>

export const ONBOARDING_PROFILE_COLUMNS = 'id, gender, first_name, avatar_url'

/** Étapes numérotées (« Étape 1 sur 3 ») selon le genre */
export function numberedSteps(gender: Profile['gender'] | null | undefined): OnboardingStep[] {
  return gender === 'female' ? ['name', 'photo', 'selfie'] : ['name', 'photo']
}

/** Prénom pas encore choisi : vide, valeur par défaut de la base (« User ») ou pseudo automatique User_XXXXXX. */
export function isPlaceholderFirstName(name: string | null | undefined): boolean {
  const value = (name ?? '').trim()
  return value === '' || /^user$/i.test(value) || /^user_[0-9a-f]{6}$/i.test(value)
}

export const FIRST_NAME_MIN = 2
export const FIRST_NAME_MAX = 30

/** Prénom saisi acceptable : 2 à 30 caractères, au moins une lettre, pas un pseudo automatique. */
export function isValidFirstName(name: string): boolean {
  const value = name.trim()
  return (
    value.length >= FIRST_NAME_MIN &&
    value.length <= FIRST_NAME_MAX &&
    /\p{L}/u.test(value) &&
    !isPlaceholderFirstName(value)
  )
}

/** Prénom proposé d'office (compte Google…) : le premier mot du nom du compte. */
export function suggestedFirstName(user: User): string {
  const raw = (user.user_metadata?.full_name || user.user_metadata?.name || '') as string
  const first = raw.trim().split(/\s+/)[0] ?? ''
  return isValidFirstName(first) ? first.slice(0, FIRST_NAME_MAX) : ''
}

export function hasProfilePhoto(profile: OnboardingProfile, verification: MyVerification | null): boolean {
  // Femmes : la base compte aussi une photo de galerie prête ; hommes : la photo de profil
  return Boolean(profile.avatar_url) || Boolean(verification?.applicable && verification.has_photo)
}

/**
 * Prochaine étape à afficher. `later` : étapes photo et selfie remises à plus tard par la personne
 * (ignoré sur l'écran d'inscription lui-même, qui montre toujours ce qui reste à faire).
 */
export function nextOnboardingStep(
  profile: OnboardingProfile | null,
  verification: MyVerification | null,
  later = false
): OnboardingStep {
  if (!profile?.gender) return 'gender'
  if (isPlaceholderFirstName(profile.first_name)) return 'name'
  if (later) return 'done'

  const hasPhoto = hasProfilePhoto(profile, verification)
  if (!hasPhoto) return 'photo'
  if (
    profile.gender === 'female' &&
    verification?.applicable &&
    (verification.status === 'not_submitted' || verification.status === 'rejected')
  ) {
    return 'selfie'
  }
  return 'done'
}

/** Statut de vérification, utile seulement pour les femmes (null pour les hommes). */
export async function fetchOnboardingVerification(
  supabase: Client,
  profile: Pick<Profile, 'gender'> | null
): Promise<MyVerification | null> {
  if (profile?.gender !== 'female') return null
  const { data, error } = await supabase.rpc('get_my_verification')
  if (error) throw error
  return data
}

// --- « Plus tard » ---------------------------------------------------------------------------
// Homme : la photo est facultative, son choix est mémorisé sur cet appareil.
// Femme : photo et selfie sont nécessaires pour apparaître dans la galerie, l'écran revient donc
// à chaque nouvelle ouverture de l'application (mémoire de l'onglet seulement).

const laterKey = (userId: string) => `karea:onboarding-later:${userId}`

function laterStorage(gender: Profile['gender'] | null | undefined): Storage | null {
  try {
    return gender === 'female' ? window.sessionStorage : window.localStorage
  } catch {
    return null
  }
}

export function isOnboardingPostponed(userId: string, gender: Profile['gender'] | null | undefined): boolean {
  try {
    return laterStorage(gender)?.getItem(laterKey(userId)) === '1'
  } catch {
    return false
  }
}

export function postponeOnboarding(userId: string, gender: Profile['gender'] | null | undefined) {
  try {
    laterStorage(gender)?.setItem(laterKey(userId), '1')
  } catch {
    // Stockage indisponible (navigation privée) : l'écran reviendra simplement
  }
}

// --- Contrôle déjà passé dans cet onglet : les pages s'affichent sans attendre -----------------

const CHECKED_KEY = 'karea:onboarding-checked'

export function wasOnboardingChecked(): boolean {
  try {
    return Boolean(window.sessionStorage.getItem(CHECKED_KEY))
  } catch {
    return false
  }
}

export function markOnboardingChecked(userId: string | null) {
  try {
    if (userId) window.sessionStorage.setItem(CHECKED_KEY, userId)
    else window.sessionStorage.removeItem(CHECKED_KEY)
  } catch {
    // Rien
  }
}
