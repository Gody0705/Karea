'use client'

import { useTransition } from 'react'
import { ChevronDown, Globe } from 'lucide-react'
import { ACTIVE_LOCALES, LOCALES, isLocale } from '@/lib/i18n/config'
import { useI18n } from './I18nProvider'

export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { t, locale, setLocale } = useI18n()
  const [isPending, startTransition] = useTransition()

  return (
    <label className={`relative inline-flex items-center ${isPending ? 'opacity-60' : ''} ${className}`}>
      <span className="sr-only">{t('common.language')}</span>
      <Globe aria-hidden="true" className="pointer-events-none absolute start-3 h-4 w-4 text-white/55" />
      <select
        value={locale}
        disabled={isPending}
        onChange={(e) => {
          const next = e.target.value
          if (isLocale(next)) startTransition(() => setLocale(next))
        }}
        className="cursor-pointer appearance-none rounded-xl border border-white/10 bg-white/[0.04] py-2 pe-8 ps-9 text-sm font-medium text-white/80 transition hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FD6C5D]"
      >
        {ACTIVE_LOCALES.map((code) => (
          <option key={code} value={code} lang={code} className="bg-[#0D0B18] text-white">
            {LOCALES[code].name}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-2.5 h-4 w-4 text-white/45" />
    </label>
  )
}
