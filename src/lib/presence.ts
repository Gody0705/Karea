import type { Profile } from '@/types/database'

/**
 * Délai au-delà duquel un profil est considéré hors ligne s'il n'a plus envoyé
 * de battement de présence (le layout principal envoie un ping toutes les 20 s).
 * Utilisé uniquement en secours, quand la présence temps réel n'est pas encore
 * synchronisée (voir `PresenceContext`).
 */
export const PRESENCE_TIMEOUT_MS = 60_000

type PresenceFields = Pick<Profile, 'id' | 'status' | 'in_call' | 'last_seen_at'>

/** Le dernier battement de présence est-il récent ? */
export function hasRecentHeartbeat(profile: PresenceFields, now: number = Date.now()): boolean {
  if (!profile.last_seen_at) return false
  const lastSeen = new Date(profile.last_seen_at).getTime()
  if (Number.isNaN(lastSeen)) return false
  return now - lastSeen <= PRESENCE_TIMEOUT_MS
}

/**
 * Le profil est-il connecté à l'application ?
 * - Si la présence temps réel est disponible (`onlineIds`), elle fait foi.
 * - Sinon, on se rabat sur le battement `last_seen_at`.
 */
export function isProfileConnected(
  profile: PresenceFields,
  onlineIds?: Set<string> | null,
  now: number = Date.now()
): boolean {
  if (onlineIds) return onlineIds.has(profile.id)
  return profile.status !== 'offline' && hasRecentHeartbeat(profile, now)
}

/** Le profil est-il connecté ET en appel / occupé ? */
export function isProfileOccupied(
  profile: PresenceFields,
  onlineIds?: Set<string> | null,
  now: number = Date.now()
): boolean {
  if (!isProfileConnected(profile, onlineIds, now)) return false
  return Boolean(profile.in_call) || profile.status === 'busy' || profile.status === 'in_call'
}

/** Le profil est-il connecté ET libre ? */
export function isProfileOnline(
  profile: PresenceFields,
  onlineIds?: Set<string> | null,
  now: number = Date.now()
): boolean {
  if (!isProfileConnected(profile, onlineIds, now)) return false
  return !isProfileOccupied(profile, onlineIds, now)
}
