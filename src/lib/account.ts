import type { AccountStatus } from '@/types/database'

/** Page affichée aux comptes suspendus ou bannis (motif, date de fin, déconnexion). */
export const ACCOUNT_BLOCKED_PATH = '/account-blocked'

/**
 * Compte bloqué : banni, ou suspendu et la suspension n'est pas terminée.
 * `account_status` absent = migration 20261128120000 pas encore appliquée : personne n'est bloqué.
 */
export function isAccountRestricted(
  profile: { account_status?: AccountStatus | null; suspended_until?: string | null } | null | undefined,
  now: number = Date.now()
): boolean {
  if (!profile?.account_status || profile.account_status === 'active') return false
  if (profile.account_status === 'banned') return true
  return !profile.suspended_until || new Date(profile.suspended_until).getTime() > now
}

/** Erreur levée par la base quand un appel ou un message implique un compte bloqué. */
export function isAccountRestrictedError(message: string | null | undefined): boolean {
  return !!message && message.includes('KAREA_ACCOUNT_RESTRICTED')
}
