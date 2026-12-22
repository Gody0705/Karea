'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { SESSION_COOKIE_STAMP_PATH } from '@/lib/auth/sessionCookies'

// Au retour au premier plan, Supabase annonce de nouveau la session (SIGNED_IN) : une demande toutes les 5 minutes au plus
const SIGNED_IN_STAMP_INTERVAL_MS = 5 * 60 * 1000

/**
 * Après chaque écriture de la session par l'appli (connexion par e-mail, session rafraîchie, compte modifié),
 * demande au serveur de renvoyer les mêmes cookies : Safari limite à 7 jours ceux écrits par la page
 * (voir src/lib/auth/sessionCookies.ts). Ne change rien à la session elle-même.
 */
export function SessionCookieKeeper() {
  useEffect(() => {
    const supabase = createClient()
    let lastStampAt = 0

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED' && event !== 'USER_UPDATED') return
      const now = Date.now()
      if (event === 'SIGNED_IN' && now - lastStampAt < SIGNED_IN_STAMP_INTERVAL_MS) return
      lastStampAt = now
      // Sans attendre : aucun appel à Supabase dans ce rappel
      void fetch(SESSION_COOKIE_STAMP_PATH, { method: 'POST', credentials: 'same-origin', cache: 'no-store' }).catch(() => {
        // Hors ligne : les cookies seront renvoyés à la prochaine ouverture d'une page
      })
    })

    return () => subscription.unsubscribe()
  }, [])

  return null
}
