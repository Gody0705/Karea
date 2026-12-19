'use client'

import Link from 'next/link'
import { Camera, ChevronRight, Clock, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useMyVerification } from '@/lib/hooks/useMyVerification'
import { pendingVerificationText, verificationReason } from '@/lib/verification'

/**
 * Bandeau des femmes non vérifiées (jamais affiché aux hommes : `applicable` = false pour eux).
 * - aucun selfie : pourquoi vérifier, et le bouton pour prendre le selfie en direct ;
 * - en attente : elle sera prévenue, et peut déjà envoyer des messages ;
 * - refusé : motif (écrit par l'admin, ou traduit pour un refus automatique), et bouton pour renvoyer un selfie ;
 *   une nouvelle photo de profil après la validation s'affiche comme « vérification à refaire ».
 */
export function VerificationBanner({ className = '' }: { className?: string }) {
  const { t, locale, dir } = useI18n()
  const { verification } = useMyVerification()

  if (!verification?.applicable || verification.status === 'verified') return null

  const { status } = verification
  const reason = verificationReason(verification, t)
  const isPending = status === 'pending'
  const isRejected = status === 'rejected'
  const isReverify = isRejected && verification.reason_code === 'profile_photo_changed'
  const Icon = isPending ? Clock : isRejected ? ShieldAlert : ShieldCheck
  const tone = isPending ? 'text-amber-500' : isRejected ? 'text-red-500' : 'text-[var(--app-primary)]'

  return (
    <div
      lang={locale}
      dir={dir}
      data-testid="verification-banner"
      data-status={status}
      className={`p-3.5 rounded-2xl border space-y-2 text-start ${
        isPending
          ? 'bg-amber-500/10 border-amber-500/30'
          : isRejected
            ? 'bg-red-500/10 border-red-500/30'
            : 'bg-[var(--app-primary-subtle)] border-[var(--app-primary)]/30'
      } ${className}`}
    >
      <p className="flex items-center gap-2 text-sm font-extrabold text-[var(--app-text-primary)]">
        <Icon className={`w-5 h-5 shrink-0 ${tone}`} />
        {isPending
          ? t('verification.bannerPendingTitle')
          : isReverify
            ? t('verification.reverifyTitle')
            : isRejected
              ? t('verification.bannerRejectedTitle')
              : t('verification.bannerTitle')}
      </p>

      <p className="text-xs leading-relaxed text-[var(--app-text-secondary)]">
        {isPending ? pendingVerificationText(verification, t) : isRejected ? t('verification.bannerRejected') : t('verification.why')}
      </p>

      {isRejected && reason && (
        <p className="text-xs leading-relaxed text-[var(--app-text-primary)] whitespace-pre-line" data-testid="verification-banner-reason">
          <span className="font-bold text-red-500">{t('verification.reasonLabel')} — </span>
          {reason}
        </p>
      )}

      {!isPending && (
        <Link
          href="/verification"
          className="w-full min-h-12 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--app-primary)] text-white text-sm font-bold shadow-sm active:scale-[0.98] transition-all touch-manipulation"
        >
          <Camera className="w-4 h-4" />
          {isRejected ? t('verification.retryCta') : t('verification.bannerCta')}
          <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
        </Link>
      )}
    </div>
  )
}
