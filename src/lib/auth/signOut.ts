import type { createClient } from '@/lib/supabase/client'
import { forgetPushSubscription } from '@/lib/push/client'
import { isSessionCookieName } from '@/lib/auth/sessionCookies'

type BrowserSupabase = ReturnType<typeof createClient>

/**
 * Résultat de la déconnexion :
 * - done : déconnecté (de ce téléphone, ou de tous les appareils si demandé) ;
 * - this_device_only : « tous les appareils » demandé, mais seul ce téléphone a pu être déconnecté
 *   (pas de réseau) : les autres appareils gardent leur session ou leurs notifications.
 */
export type SignOutOutcome = 'done' | 'this_device_only'

/** Page de connexion après la déconnexion (message affiché par /login). */
export function loginPathAfterSignOut(outcome: SignOutOutcome): string {
  return outcome === 'done' ? '/login?message=signed_out' : '/login?message=signed_out_partial'
}

/** Page de connexion quand la session a été fermée depuis un autre appareil. */
export const LOGIN_PATH_SIGNED_OUT_ELSEWHERE = '/login?message=signed_out_elsewhere'

let signingOut = false

/**
 * Vrai pendant une déconnexion lancée sur ce téléphone : le battement de présence ne remet pas
 * « en ligne », et la fin de session n'est pas prise pour une déconnexion faite ailleurs.
 */
export function isSigningOut(): boolean {
  return signingOut
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T | 'timeout'> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ])
}

/** Dernier recours (pas de réseau et session expirée) : la session est effacée de ce navigateur. */
function clearLocalSessionCookies() {
  try {
    document.cookie
      .split(';')
      .map((part) => part.split('=')[0]?.trim() ?? '')
      .filter((name) => isSessionCookieName(name))
      .forEach((name) => {
        document.cookie = `${name}=; Max-Age=0; path=/`
      })
  } catch {
    // Rien d'autre à faire
  }
}

/**
 * Déconnexion propre, dans cet ordre :
 * 1. le profil passe « hors ligne » (les autres le voient déconnecté tout de suite) ;
 * 2. ce téléphone ne reçoit plus les notifications du compte (serveur + désabonnement du téléphone) ;
 *    avec `allDevices`, tous les appareils du compte sont retirés ;
 * 3. la session est fermée : sur ce téléphone seulement (par défaut), ou sur tous les appareils.
 * Une étape qui échoue (réseau) n'empêche jamais les suivantes : ce téléphone est toujours déconnecté.
 */
export async function signOutAndGoOffline(
  supabase: BrowserSupabase,
  { allDevices = false }: { allDevices?: boolean } = {}
): Promise<SignOutOutcome> {
  signingOut = true
  try {
    // 1. Hors ligne
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const userId = session?.user?.id
      if (userId) {
        await withTimeout(
          supabase
            .from('profiles')
            .update({ status: 'offline', last_seen_at: new Date().toISOString() })
            .eq('id', userId),
          3000
        )
      }
    } catch {
      // Ne jamais bloquer la déconnexion si la mise à jour échoue
    }

    // 2. Notifications de ce téléphone (ou de tous les appareils)
    const devicesForgotten = await forgetPushSubscription(supabase, { allDevices })

    // 3. Session : quitte aussi tous les salons temps réel (dont le salon de présence)
    try {
      await supabase.removeAllChannels()
    } catch {
      // Ignorer
    }
    let sessionClosedEverywhere = true
    try {
      const { error } = await supabase.auth.signOut({ scope: allDevices ? 'global' : 'local' })
      if (error) sessionClosedEverywhere = false
    } catch {
      sessionClosedEverywhere = false
    }

    // La session est-elle bien partie de ce téléphone ? Sinon (pas de réseau), on l'efface ici.
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (session) {
        sessionClosedEverywhere = false
        clearLocalSessionCookies()
      }
    } catch {
      clearLocalSessionCookies()
    }

    if (allDevices && (!sessionClosedEverywhere || !devicesForgotten)) return 'this_device_only'
    return 'done'
  } finally {
    signingOut = false
  }
}
