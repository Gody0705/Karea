'use client'

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

/**
 * Présence en temps réel (Supabase Realtime Presence).
 *
 * Chaque utilisateur connecté rejoint le salon `karea_online_presence`.
 * Tous les autres voient immédiatement qui entre et qui sort :
 * - connexion / ouverture de l'app  → apparaît « En ligne »
 * - déconnexion / fermeture de l'app / perte réseau → disparaît du salon
 *
 * `onlineIds` vaut `null` tant que la première synchronisation n'a pas eu lieu
 * (dans ce cas, on se rabat sur le battement `last_seen_at`).
 */
interface PresenceContextValue {
  onlineIds: Set<string> | null
}

const PresenceContext = createContext<PresenceContextValue>({ onlineIds: null })

const PRESENCE_CHANNEL = 'karea_online_presence'

export function PresenceProvider({
  userId,
  children,
}: {
  userId: string | null
  children: React.ReactNode
}) {
  const supabase = useMemo(() => createClient(), [])
  const [onlineIds, setOnlineIds] = useState<Set<string> | null>(null)

  useEffect(() => {
    if (!userId) return

    let channel: RealtimeChannel | null = supabase.channel(PRESENCE_CHANNEL, {
      config: { presence: { key: userId } },
    })

    const refreshFromState = () => {
      if (!channel) return
      setOnlineIds(new Set(Object.keys(channel.presenceState())))
    }

    channel
      .on('presence', { event: 'sync' }, refreshFromState)
      .on('presence', { event: 'join' }, refreshFromState)
      .on('presence', { event: 'leave' }, refreshFromState)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && channel) {
          await channel.track({ online_at: new Date().toISOString() })
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          // Présence indisponible : on revient au mode « battement » (last_seen_at)
          setOnlineIds(null)
        }
      })

    return () => {
      const current = channel
      channel = null
      setOnlineIds(null)
      if (current) {
        current.untrack().finally(() => {
          supabase.removeChannel(current)
        })
      }
    }
  }, [supabase, userId])

  return <PresenceContext.Provider value={{ onlineIds }}>{children}</PresenceContext.Provider>
}

/** Ensemble des identifiants actuellement connectés (ou `null` si pas encore synchronisé). */
export function useOnlineIds(): Set<string> | null {
  return useContext(PresenceContext).onlineIds
}
