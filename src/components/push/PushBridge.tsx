'use client'

import { useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/components/i18n/I18nProvider'
import { createClient } from '@/lib/supabase/client'
import { syncPushSubscription } from '@/lib/push/client'
import { PUSH_OPEN_MESSAGE } from '@/lib/push/config'
import { NotificationPrompt } from './NotificationPrompt'

/**
 * Notifications dans l'appli (monté une fois dans MainAppShell) :
 * - notifications déjà autorisées : cet appareil est (ré)enregistré pour le compte, avec la langue de l'appli ;
 * - notification touchée alors que Karea est déjà ouvert : on va sur la bonne page (sans recharger,
 *   un appel en cours continue) ;
 * - après l'inscription : la fenêtre « Active les notifications ».
 */
export function PushBridge({ userId, ready, suspended }: { userId: string | null; ready: boolean; suspended: boolean }) {
  const router = useRouter()
  const { locale } = useI18n()
  const supabase = useMemo(() => createClient(), [])

  useEffect(() => {
    if (!ready || !userId) return
    syncPushSubscription(supabase, locale).catch((err) => {
      console.warn('[notifications] Appareil non enregistré :', err instanceof Error ? err.message : err)
    })
  }, [ready, userId, locale, supabase])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null
      if (data?.type !== PUSH_OPEN_MESSAGE || typeof data.url !== 'string') return
      // Seulement une page de Karea
      if (!data.url.startsWith('/') || data.url.startsWith('//')) return
      router.push(data.url)
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    navigator.serviceWorker.startMessages?.()
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [router])

  return <NotificationPrompt userId={userId} ready={ready} suspended={suspended} />
}
