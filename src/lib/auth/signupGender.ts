export type SignupGender = 'male' | 'female'

// Genre choisi avant l'inscription, repris pour pré-sélectionner l'étape d'onboarding
// (localStorage : survit au retour de Google et au lien de confirmation ouvert dans un nouvel onglet).
const STORAGE_KEY = 'karea_signup_gender'

export function readSignupGender(): SignupGender | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'male' || value === 'female' ? value : null
  } catch {
    return null
  }
}

export function saveSignupGender(gender: SignupGender) {
  try {
    localStorage.setItem(STORAGE_KEY, gender)
  } catch {
    // Stockage indisponible (navigation privée) : l'onboarding redemandera simplement le genre.
  }
}
