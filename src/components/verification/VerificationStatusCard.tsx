'use client'

import Link from 'next/link'
import { BadgeCheck, Camera, Clock, ImagePlus, Lock, ShieldAlert } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MyVerification, VerificationStatus } from '@/types/database'

const STATUS_STYLE: Record<VerificationStatus, { pill: string; icon: typeof Clock }> = {
  not_submitted: { pill: 'bg-[var(--app-surface-subtle)] text-[var(--app-text-secondary)] border-[var(--app-border)]', icon: Camera },
  pending: { pill: 'bg-amber-500/15 text-amber-500 border-amber-500/30', icon: Clock },
  verified: { pill: 'bg-sky-500/15 text-sky-500 border-sky-500/30', icon: BadgeCheck },
  rejected: { pill: 'bg-red-500/15 text-red-500 border-red-500/30', icon: ShieldAlert },
}

/** Statut de vérification d'une femme et prochaine étape à accomplir (page Profil). */
export function VerificationStatusCard({ verification }: { verification: MyVerification | null }) {
  const { t, locale, dir } = useI18n()
  if (!verification?.applicable) return null

  const { status, has_photo: hasPhoto, rejection_reason: reason } = verification
  const { pill, icon: StatusIcon } = STATUS_STYLE[status]
  const canSubmit = (status === 'not_submitted' || status === 'rejected') && hasPhoto

  const description =
    status === 'verified'
      ? t('verification.verifiedText')
      : status === 'pending'
        ? t('verification.pendingText')
        : !hasPhoto
          ? t('verification.needPhoto')
          : status === 'rejected'
            ? t('verification.rejectedText')
            : t('verification.notSubmittedText')

  return (
    <section
      lang={locale}
      dir={dir}
      className="p-4 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-sm space-y-3 transition-colors duration-200"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-extrabold text-[var(--app-text-primary)] flex items-center gap-2">
          <BadgeCheck className="w-4 h-4 text-[var(--app-primary)]" />
          {t('verification.cardTitle')}
        </h3>
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${pill}`}>
          <StatusIcon className="w-3.5 h-3.5" />
          {t(`verification.status.${status}`)}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-[var(--app-text-secondary)]">{description}</p>

      {status === 'rejected' && reason && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/25 space-y-1">
          <p className="text-[11px] font-bold text-red-500">{t('verification.reasonLabel')}</p>
          <p className="text-xs text-[var(--app-text-primary)] whitespace-pre-line">{reason}</p>
        </div>
      )}

      {status !== 'verified' && (
        <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--app-text-muted)]">
          <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          {t('verification.lockedInfo')}
        </p>
      )}

      {canSubmit && (
        <Link
          href="/verification"
          className="w-full py-3 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all"
        >
          <Camera className="w-4 h-4" />
          {status === 'rejected' ? t('verification.retryCta') : t('verification.startCta')}
        </Link>
      )}

      {!hasPhoto && status !== 'verified' && status !== 'pending' && (
        // Mène à l'inscription guidée : photo de profil, puis selfie, sans avoir à chercher la suite
        <Link
          href="/onboarding"
          className="w-full min-h-12 py-3 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all touch-manipulation"
          data-testid="verification-card-add-photo"
        >
          <ImagePlus className="w-4 h-4" />
          {t('verification.addPhotoCta')}
        </Link>
      )}
    </section>
  )
}
