'use client'

import React, { useEffect, useState } from 'react'
import { Flag, X } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { CALL_ENDED_EVENT, type CallEndedDetail } from '@/lib/reports'
import { ReportDialog } from './ReportDialog'

const VISIBLE_MS = 15_000

/** Après un appel : propose discrètement de signaler la personne pendant quelques secondes. */
export function PostCallReportPrompt({ userId }: { userId: string | null }) {
  const { t } = useI18n()
  const [lastCall, setLastCall] = useState<CallEndedDetail | null>(null)
  const [isReporting, setIsReporting] = useState(false)

  useEffect(() => {
    const onCallEnded = (event: Event) => {
      const detail = (event as CustomEvent<CallEndedDetail>).detail
      if (detail?.connected && detail.partnerId) {
        setIsReporting(false)
        setLastCall(detail)
      }
    }
    window.addEventListener(CALL_ENDED_EVENT, onCallEnded)
    return () => window.removeEventListener(CALL_ENDED_EVENT, onCallEnded)
  }, [])

  useEffect(() => {
    if (!lastCall || isReporting) return
    const timer = setTimeout(() => setLastCall(null), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [lastCall, isReporting])

  if (!lastCall || !userId) return null

  if (isReporting) {
    return (
      <ReportDialog
        reporterId={userId}
        reportedId={lastCall.partnerId}
        reportedName={lastCall.partnerName}
        callSessionId={lastCall.sessionId}
        onClose={() => {
          setIsReporting(false)
          setLastCall(null)
        }}
      />
    )
  }

  return (
    <div className="fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-md animate-in fade-in slide-in-from-bottom duration-300" data-testid="post-call-report">
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-[var(--app-text-primary)] shadow-2xl">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold">{t('report.afterCallTitle', { name: lastCall.partnerName })}</p>
          <p className="text-[11px] text-[var(--app-text-muted)]">{t('report.afterCallText')}</p>
        </div>
        <button
          type="button"
          onClick={() => setIsReporting(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-500 cursor-pointer"
        >
          <Flag className="h-3.5 w-3.5" />
          {t('report.button')}
        </button>
        <button
          type="button"
          onClick={() => setLastCall(null)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] hover:bg-[var(--app-surface-subtle)] cursor-pointer"
          aria-label={t('report.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
