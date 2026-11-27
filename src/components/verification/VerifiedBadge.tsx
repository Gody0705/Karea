'use client'

import { BadgeCheck } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'

/** Badge « Profil vérifié » : affiché uniquement pour les femmes dont le selfie a été validé. */
export function VerifiedBadge({ variant = 'pill', className = '' }: { variant?: 'pill' | 'icon'; className?: string }) {
  const { t, locale, dir } = useI18n()
  const label = t('verification.badge')

  if (variant === 'icon') {
    return (
      <span title={label} className={`inline-flex shrink-0 ${className}`}>
        <BadgeCheck role="img" aria-label={label} className="h-full w-full fill-sky-500 text-white" />
      </span>
    )
  }

  return (
    <span
      lang={locale}
      dir={dir}
      className={`inline-flex items-center gap-1 rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm ${className}`}
    >
      <BadgeCheck aria-hidden="true" className="h-3 w-3" />
      {label}
    </span>
  )
}
