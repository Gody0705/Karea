'use client'

import { useEffect, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { welcomeNextCheckMs, welcomeStopKey } from '@/lib/newMen'
import type { Profile, WelcomeDeliveryResult } from '@/types/database'

function isStopped(userId: string): boolean {
  try {
    return localStorage.getItem(welcomeStopKey(userId)) === '1'
  } catch {
    return false
  }
}

function rememberStop(userId: string) {
  try {
    localStorage.setItem(welcomeStopKey(userId), '1')
  } catch {
    // ignoré : le serveur répondra de nouveau « terminé » à la prochaine ouverture
  }
}

/**
 * Messages d'accueil d'un nouvel homme (monté une fois dans MainAppShell, rien d'affiché) : demande au serveur
 * (receive_my_welcome_messages) à l'ouverture de l'appli, au retour sur l'appli et de temps en temps. Le serveur
 * décide seul : nouvel homme, femmes en ligne qui ont écrit leur message, 3 au plus, par vagues, jamais deux fois la
 * même. Les messages arrivent dans Messages comme les autres. Réponse définitive (terminé, plus nouveau…) :
 * plus aucune demande sur cet appareil.
 */
export function WelcomeMessagesReceiver({
  userId,
  gender,
  ready,
}: {
  userId: string | null
  gender: Profile['gender'] | null | undefined
  ready: boolean
}) {
  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    if (!ready || !userId || gender !== 'male' || isStopped(userId)) return
    let cancelled = false
    let inFlight = false
    let timer: ReturnType<typeof setTimeout> | null = null
    // Moment de la prochaine demande prévue (0 : à faire dès que l'appli est de nouveau visible)
    let nextAt = 0

    const schedule = (ms: number) => {
      if (timer) clearTimeout(timer)
      nextAt = Date.now() + ms
      timer = setTimeout(() => void run(), ms)
    }

    const run = async () => {
      if (cancelled || inFlight) return
      if (document.visibilityState !== 'visible') {
        nextAt = 0
        return
      }
      inFlight = true
      let result: WelcomeDeliveryResult | null = null
      try {
        const { data, error } = await supabase.rpc('receive_my_welcome_messages')
        if (!error && data) result = data
        else if (error) console.warn('[messages d’accueil] Demande impossible :', error.message)
      } catch (err) {
        console.warn('[messages d’accueil] Demande impossible :', err)
      } finally {
        inFlight = false
      }
      if (cancelled) return
      const delay = welcomeNextCheckMs(result)
      if (delay === null) {
        rememberStop(userId)
        nextAt = Number.POSITIVE_INFINITY
        return
      }
      schedule(delay)
    }

    const onVisible = () => {
      if (document.visibilityState !== 'visible' || inFlight || cancelled) return
      if (nextAt !== Number.POSITIVE_INFINITY && Date.now() >= nextAt) void run()
    }

    void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready, userId, gender, supabase])

  return null
}
