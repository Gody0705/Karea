'use client'

import React, { useMemo, useState } from 'react'
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { REPORT_DETAILS_MAX, REPORT_REASONS, reportErrorKey, submitReport } from '@/lib/reports'
import type { ReportReason } from '@/types/database'

interface ReportDialogProps {
  reporterId: string
  reportedId: string
  reportedName: string
  /** Appel concerné (pendant ou juste après un appel) */
  callSessionId?: string | null
  onClose: () => void
}

/** Fenêtre « Signaler » : motif, détails, envoi confidentiel. */
export function ReportDialog({ reporterId, reportedId, reportedName, callSessionId, onClose }: ReportDialogProps) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [isSent, setIsSent] = useState(false)

  const detailsRequired = reason === 'other'
  const canSubmit = !!reason && (!detailsRequired || details.trim().length > 0) && !isSending

  const send = async () => {
    if (!reason) return
    setIsSending(true)
    setError(null)
    try {
      await submitReport(supabase, { reporterId, reportedId, reason, details, callSessionId })
      setIsSent(true)
    } catch (err) {
      console.error('[signalement] Envoi impossible :', err)
      setError(reportErrorKey(err))
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={() => !isSending && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('report.title', { name: reportedName })}
        className="w-full max-w-md overflow-hidden rounded-t-3xl border border-[var(--app-border,#2a2236)] bg-[var(--app-surface,#14101f)] pb-[env(safe-area-inset-bottom)] text-[var(--app-text-primary,#fff)] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="report-dialog"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
              <Flag className="h-4 w-4" />
            </span>
            <h2 className="text-base font-extrabold leading-tight">{t('report.title', { name: reportedName })}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSending}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5 text-[var(--app-text-secondary,#ccc)] hover:bg-black/10 cursor-pointer disabled:opacity-40"
            aria-label={t('report.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isSent ? (
          <div className="space-y-4 px-5 pb-6 pt-6 text-center" data-testid="report-success">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <div className="space-y-1">
              <p className="text-base font-bold">{t('report.successTitle')}</p>
              <p className="text-sm text-[var(--app-text-secondary,#ccc)]">{t('report.successText')}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-[var(--app-surface-subtle,#1f1830)] py-3 text-sm font-bold border border-[var(--app-border,#2a2236)] cursor-pointer"
            >
              {t('report.close')}
            </button>
          </div>
        ) : (
          <div className="space-y-4 px-5 pb-5 pt-3">
            <p className="text-xs leading-relaxed text-[var(--app-text-muted,#999)]">{t('report.subtitle')}</p>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--app-text-muted,#999)] rtl:tracking-normal">
                {t('report.reasonLabel')}
              </legend>
              {REPORT_REASONS.map((key) => (
                <label
                  key={key}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold transition-colors ${
                    reason === key
                      ? 'border-red-500/70 bg-red-500/10 text-[var(--app-text-primary,#fff)]'
                      : 'border-[var(--app-border,#2a2236)] bg-[var(--app-surface-subtle,#1f1830)] text-[var(--app-text-secondary,#ccc)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={key}
                    checked={reason === key}
                    onChange={() => {
                      setReason(key)
                      setError(null)
                    }}
                    className="h-4 w-4 accent-red-500"
                  />
                  {t(`report.reasons.${key}` as MessageKey)}
                </label>
              ))}
            </fieldset>

            {reason && (
              <label className="block space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--app-text-secondary,#ccc)]">
                  {detailsRequired ? t('report.detailsRequired') : t('report.detailsOptional')}
                </span>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value.slice(0, REPORT_DETAILS_MAX))}
                  rows={3}
                  maxLength={REPORT_DETAILS_MAX}
                  placeholder={t('report.detailsPlaceholder')}
                  className="w-full resize-none rounded-xl border border-[var(--app-border,#2a2236)] bg-[var(--app-surface-subtle,#1f1830)] px-3 py-2.5 text-sm text-[var(--app-text-primary,#fff)] placeholder:text-[var(--app-text-muted,#999)] focus:border-red-500/70 focus:outline-none"
                  data-testid="report-details"
                />
              </label>
            )}

            {error && <p className="text-xs font-semibold text-red-500" role="alert">{t(error)}</p>}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSending}
                className="rounded-2xl border border-[var(--app-border,#2a2236)] bg-[var(--app-surface-subtle,#1f1830)] py-3 text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {t('report.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void send()}
                disabled={!canSubmit}
                className="flex items-center justify-center gap-2 rounded-2xl bg-red-500 py-3 text-sm font-bold text-white hover:bg-red-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="report-submit"
              >
                {isSending && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSending ? t('report.sending') : t('report.submit')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
