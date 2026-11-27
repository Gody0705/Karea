/**
 * Diffusion instantanée des changements de photo de profil dans l'application.
 *
 * - Même onglet : tous les écrans abonnés (en-tête, Discover, profil, admin…) sont prévenus
 *   immédiatement, sans rechargement.
 * - Autres onglets du même navigateur : relais via BroadcastChannel.
 * - Autres appareils / autres membres : Supabase Realtime sur `profiles` (géré par les pages).
 */
type AvatarListener = (userId: string, avatarUrl: string | null) => void

const listeners = new Set<AvatarListener>()
let channel: BroadcastChannel | null = null

function getChannel(): BroadcastChannel | null {
  if (channel || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return channel
  try {
    channel = new BroadcastChannel('karea-avatar')
    channel.onmessage = (event: MessageEvent<{ userId?: string; avatarUrl?: string | null }>) => {
      const { userId, avatarUrl } = event.data ?? {}
      if (typeof userId === 'string') notify(userId, avatarUrl ?? null)
    }
  } catch {
    channel = null
  }
  return channel
}

function notify(userId: string, avatarUrl: string | null) {
  listeners.forEach((listener) => {
    try {
      listener(userId, avatarUrl)
    } catch {
      // Un écran défaillant ne bloque pas les autres
    }
  })
}

/** Annonce la nouvelle photo de profil d'un utilisateur (null = plus de photo de profil). */
export function publishAvatarChange(userId: string, avatarUrl: string | null) {
  notify(userId, avatarUrl)
  try {
    getChannel()?.postMessage({ userId, avatarUrl })
  } catch {
    // Onglets voisins non prévenus : ils se mettront à jour au prochain chargement
  }
}

/** S'abonne aux changements de photo de profil. Renvoie la fonction de désabonnement. */
export function subscribeAvatarChanges(listener: AvatarListener): () => void {
  getChannel()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Applique un changement de photo à une liste de profils (même référence si rien ne change). */
export function withAvatar<T extends { id: string; avatar_url: string | null }>(
  list: T[],
  userId: string,
  avatarUrl: string | null
): T[] {
  return list.some((p) => p.id === userId && p.avatar_url !== avatarUrl)
    ? list.map((p) => (p.id === userId ? { ...p, avatar_url: avatarUrl } : p))
    : list
}
