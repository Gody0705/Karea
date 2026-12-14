import type { createClient } from '@/lib/supabase/server'
import { isValidDeviceId } from '@/lib/device'
import type { AccountStatus, MyAccountStatus } from '@/types/database'

type ServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * Statut du compte vu depuis cet appareil (cookie « karea_device ») : un appareil bloqué lors
 * d'un bannissement donne « banned ». Repli sur la version simple si l'étape 2 n'est pas installée.
 */
export async function getAccountStatusForDevice(supabase: ServerClient, deviceId: string | null | undefined): Promise<MyAccountStatus | null> {
  if (isValidDeviceId(deviceId)) {
    const { data, error } = await supabase.rpc('get_my_account_status', { p_device_id: deviceId })
    if (!error) return data
  }
  const { data } = await supabase.rpc('get_my_account_status')
  return data ?? null
}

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
