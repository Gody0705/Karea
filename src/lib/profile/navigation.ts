/** Liens vers la page profil d'un membre, et retour vers Discover. */
const FROM_DISCOVER_KEY = 'karea:profile-from-discover'

export const profileHref = (id: string) => `/profile/${id}`
export const discoverCallHref = (id: string) => `/discover?call=${encodeURIComponent(id)}`

/**
 * Une liste (Discover, Visiteurs) ouvre un profil : le bouton retour du profil y reviendra
 * (à la même position de la grille pour Discover).
 */
export function rememberOpenedFromDiscover(id: string) {
  try {
    sessionStorage.setItem(FROM_DISCOVER_KEY, id)
  } catch {
    // Stockage indisponible (navigation privée) : retour par lien direct vers Discover
  }
}

export function openedFromDiscover(id: string): boolean {
  try {
    return sessionStorage.getItem(FROM_DISCOVER_KEY) === id
  } catch {
    return false
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isProfileId = (value: string) => UUID_RE.test(value)
