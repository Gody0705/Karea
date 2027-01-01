'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CALL_ENDED_EVENT } from '@/lib/reports'
import { DEVICE_REGISTERED_EVENT, fetchMyFreeCall } from '@/lib/newMen'
import type { MyFreeCall } from '@/types/database'

/** Pas plus d'une lecture toutes les 30 secondes au retour sur l'appli */
const REFRESH_ON_RETURN_MS = 30_000

/**
 * Minute d'appel offerte de l'homme connecté (get_my_free_call), relue quand l'appareil vient d'être enregistré,
 * après un appel et au retour sur l'appli. `enabled` : seulement pour un homme (rien n'est demandé sinon).
 */
export function useMyFreeCall(enabled: boolean) {
  const supabase = useMemo(() => createClient(), [])
  const [freeCall, setFreeCall] = useState<MyFreeCall | null>(null)
  const lastReadRef = useRef(0)

  const refresh = useCallback((): Promise<MyFreeCall | null> => {
    if (!enabled) return Promise.resolve(null)
    lastReadRef.current = Date.now()
    return fetchMyFreeCall(supabase).then((next) => {
      if (next) setFreeCall(next)
      return next
    })
  }, [enabled, supabase])

  useEffect(() => {
    if (!enabled) return
    void refresh()

    const onDevice = () => void refresh()
    // La minute est réservée au décrochage : relue dès la fin de l'appel (le bandeau disparaît aussitôt)
    const onCallEnded = () => void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastReadRef.current > REFRESH_ON_RETURN_MS) void refresh()
    }
    window.addEventListener(DEVICE_REGISTERED_EVENT, onDevice)
    window.addEventListener(CALL_ENDED_EVENT, onCallEnded)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(DEVICE_REGISTERED_EVENT, onDevice)
      window.removeEventListener(CALL_ENDED_EVENT, onCallEnded)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, refresh])

  // Pas un homme : rien à montrer (l'ancienne valeur n'est jamais affichée)
  return { freeCall: enabled ? freeCall : null, refresh }
}
