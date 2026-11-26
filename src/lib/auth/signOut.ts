import type { createClient } from '@/lib/supabase/client'

type BrowserSupabase = ReturnType<typeof createClient>

/**
 * Déconnexion propre : passe d'abord le profil à « hors ligne » dans la base
 * (pour que les autres utilisateurs le voient déconnecté tout de suite),
 * puis ferme la session Supabase.
 */
export async function signOutAndGoOffline(supabase: BrowserSupabase): Promise<void> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (user) {
      await supabase
        .from('profiles')
        .update({ status: 'offline', last_seen_at: new Date().toISOString() })
        .eq('id', user.id)
    }
  } catch {
    // Ne jamais bloquer la déconnexion si la mise à jour échoue
  }

  // Quitte aussi tous les salons temps réel (dont le salon de présence)
  await supabase.removeAllChannels()
  await supabase.auth.signOut()
}
