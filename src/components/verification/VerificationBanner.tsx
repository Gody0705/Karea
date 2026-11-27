'use client'

import Link from 'next/link'
import { ChevronRight, Clock, ShieldAlert } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useMyVerification } from '@/lib/hooks/useMyVerification'

/** Rappel affiché aux femmes non vérifiées : appels et gains bloqués, et comment y remédier. */
export function VerificationBanner({ className = '' }: { className?: string }) {
  const { t, locale, dir } = useI18n()
  const { verification } = useMyVerification()

  if (!verification?.applicable || verification.status === 'verified') return null

  const isPending = verification.status === 'pending'
  const text = isPending
    ? t('verification.bannerPending')
    : verification.status === 'rejected'
      ? t('verification.bannerRejected')
      : t('verification.bannerText')
  const Icon = isPending ? Clock : ShieldAlert

  return (
    <div
      lang={locale}
      dir={dir}
      className={`p-3 rounded-2xl border flex items-center gap-3 text-start ${
        isPending
          ? 'bg-amber-500/10 border-amber-500/30'
          : 'bg-[var(--app-primary-subtle)] border-[var(--app-primary)]/30'
      } ${className}`}
    >
      <Icon className={`w-5 h-5 shrink-0 ${isPending ? 'text-amber-500' : 'text-[var(--app-primary)]'}`} />
      <p className="flex-1 text-xs leading-relaxed font-medium text-[var(--app-text-primary)]">{text}</p>
      {!isPending && (
        <Link
          href="/verification"
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--app-primary)] text-white text-[11px] font-bold shadow-sm active:scale-95 transition-all"
        >
          {t('verification.bannerCta')}
          <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
        </Link>
      )}
    </div>
  )
}
