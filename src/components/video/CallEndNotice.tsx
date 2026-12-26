'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AlertTriangle, PhoneOff } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useI18n } from '@/components/i18n/I18nProvider'

/**
 * Message de fin d'appel (G3) : affiché quelques secondes après la fermeture de l'écran d'appel,
 * quand l'appel n'a pas été terminé par la personne elle-même.
 * - « balance » : l'homme n'a plus assez de tokens pour la minute suivante (jamais montré à la femme) ;
 * - « partner_absent » : l'autre personne ne donne plus signe de vie (connexion perdue) ;
 * - « ended » : l'autre a raccroché, ou le serveur a terminé l'appel.
 * Un seul message par appel : la raison la plus précise l'emporte (le serveur et la page peuvent
 * annoncer la même fin à quelques millisecondes d'écart).
 */
export type CallEndReason = 'balance' | 'partner_absent' | 'ended'

export const CALL_END_NOTICE_EVENT = 'karea:call-end-notice'

export interface CallEndNoticeDetail {
  sessionId: string
  reason: CallEndReason
  partnerName?: string
}

const VISIBLE_MS = 5_000
const PRIORITY: Record<CallEndReason, number> = { ended: 1, partner_absent: 2, balance: 3 }

export function announceCallEnd(detail: CallEndNoticeDetail) {
  if (typeof window === 'undefined' || !detail.sessionId) return
  window.dispatchEvent(new CustomEvent<CallEndNoticeDetail>(CALL_END_NOTICE_EVENT, { detail }))
}

export function CallEndNotice() {
  const { t, locale, dir } = useI18n()
  const [notice, setNotice] = useState<CallEndNoticeDetail | null>(null)
  // Meilleure raison déjà annoncée pour chaque appel (évite deux messages pour la même fin)
  const announcedRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<CallEndNoticeDetail>).detail
      if (!detail?.sessionId || !(detail.reason in PRIORITY)) return
      const priority = PRIORITY[detail.reason]
      const previous = announcedRef.current.get(detail.sessionId) ?? 0
      if (priority <= previous) return
      announcedRef.current.set(detail.sessionId, priority)
      setNotice(detail)
    }
    window.addEventListener(CALL_END_NOTICE_EVENT, onNotice)
    return () => window.removeEventListener(CALL_END_NOTICE_EVENT, onNotice)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  if (!notice || typeof document === 'undefined') return null

  const text =
    notice.reason === 'balance'
      ? t('call.endedBalance')
      : notice.reason === 'partner_absent' && notice.partnerName
        ? t('call.endedPartnerLost', { name: notice.partnerName })
        : t('gallery.callEnded')
  const Icon = notice.reason === 'ended' ? PhoneOff : AlertTriangle

  return createPortal(
    <div
      lang={locale}
      dir={dir}
      className="fixed inset-x-4 top-[calc(1rem+env(safe-area-inset-top))] z-[1100] mx-auto max-w-md pointer-events-none animate-in fade-in slide-in-from-top duration-300"
      role="status"
      aria-live="polite"
      data-testid="call-end-notice"
      data-reason={notice.reason}
    >
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 ps-4 text-base text-[var(--app-text-primary)] shadow-2xl">
        <Icon className={`w-5 h-5 shrink-0 ${notice.reason === 'ended' ? 'text-[var(--app-text-muted)]' : 'text-amber-500'}`} aria-hidden />
        <span className="font-medium">{text}</span>
      </div>
    </div>,
    document.body
  )
}
