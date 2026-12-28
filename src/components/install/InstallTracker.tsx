'use client'

import { useEffect, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { subscribeInstall } from '@/lib/install'
import { recordInstallIfNeeded } from '@/lib/installTracking'

/**
 * Comptage des installations pour l'Admin (monté une fois dans MainAppShell, rien d'affiché) :
 * à l'ouverture de l'appli par un compte connecté, et dès que le navigateur annonce l'installation
 * (« appinstalled ») ou que Karea passe en mode installé. Une seule fois par compte et par appareil.
 */
export function InstallTracker({ userId, ready }: { userId: string | null; ready: boolean }) {
  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    if (!ready || !userId) return
    const record = () => {
      void recordInstallIfNeeded(supabase, userId).then((status) => {
        if (status === 'invalid') console.warn('[installation] Comptage refusé par le serveur (valeurs invalides).')
      })
    }
    record()
    return subscribeInstall(record)
  }, [ready, userId, supabase])

  return null
}
