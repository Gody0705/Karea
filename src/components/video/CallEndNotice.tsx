'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Coins, Gift, PhoneOff } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useI18n } from '@/components/i18n/I18nProvider'

/**
 * Message de fin d'appel (G3) : affiché quelques secondes après la fermeture de l'écran d'appel,
 * quand l'appel n'a pas été terminé par la personne elle-même.
 * - « balance » : l'homme n'a plus assez de tokens pour la minute suivante (jamais montré à la femme) ;
 * - « partner_absent » : l'autre personne ne donne plus signe de vie (connexion perdue) ;
 * - « ended » : l'autre a raccroché, ou le serveur a terminé l'appel ;
 * - « free_ended » : la minute offerte par Karea au nouvel homme est finie et il n'a pas de quoi payer la suivante
 *   (jamais montré à la femme), avec « Recharger ».
 * Un seul message par appel : la raison la plus précise l'emporte (le serveur et la page peuvent
 * annoncer la même fin à quelques millisecondes d'écart).
 */
export type CallEndReason = 'balance' | 'partner_absent' | 'ended' | 'free_ended'

export const CALL_END_NOTICE_EVENT = 'karea:call-end-notice'

export interface CallEndNoticeDetail {
  sessionId: string
  reason: CallEndReason
  partnerName?: string
}

const VISIBLE_MS = 5_000
/** Fin de la minute offerte : un peu plus longtemps, le temps de toucher « Recharger » */
const FREE_ENDED_VISIBLE_MS = 9_000
const PRIORITY: Record<CallEndReason, number> = { ended: 1, partner_absent: 2, balance: 3, free_ended: 4 }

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
    const timer = setTimeout(() => setNotice(null), notice.reason === 'free_ended' ? FREE_ENDED_VISIBLE_MS : VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  if (!notice || typeof document === 'undefined') return null

  if (notice.reason === 'free_ended') {
    return createPortal(
      <div
        lang={locale}
        dir={dir}
        className="fixed inset-x-4 top-[calc(1rem+env(safe-area-inset-top))] z-[1100] mx-auto max-w-md animate-in fade-in slide-in-from-top duration-300"
        role="status"
        aria-live="polite"
        data-testid="call-end-notice"
        data-reason={notice.reason}
      >
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 text-[var(--app-text-primary)] shadow-2xl">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--app-primary-subtle)] text-[var(--app-primary)]">
              <Gift className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold">{t('freeCall.endedTitle')}</p>
              <p className="mt-0.5 text-sm text-[var(--app-text-secondary)]">
                {notice.partnerName ? t('freeCall.endedText', { name: notice.partnerName }) : t('freeCall.endedTextNoName')}
              </p>
            </div>
          </div>
          <Link
            href="/recharge"
            onClick={() => setNotice(null)}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--app-primary)] px-4 text-base font-bold text-white shadow-sm active:scale-[0.98] transition-all touch-manipulation"
            data-testid="call-end-recharge"
          >
            <Coins className="h-5 w-5" aria-hidden />
            {t('call.recharge')}
          </Link>
        </div>
      </div>,
      document.body
    )
  }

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
