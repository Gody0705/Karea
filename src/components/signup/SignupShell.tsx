'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import { useI18n } from '@/components/i18n/I18nProvider'
import { FOCUS_RING } from '@/components/brand/styles'

/** Cadre commun des écrans qui précèdent le formulaire d'inscription (fond, retour, langue). */
export function SignupShell({ backHref, children }: { backHref?: string; children?: ReactNode }) {
  const { t } = useI18n()

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-[#06050F] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[560px] overflow-hidden">
        <div className="absolute -top-56 left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-[#FE2B72]/20 blur-[120px]" />
      </div>

      <header className="relative z-10 mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-5">
        {backHref ? (
          <Link
            href={backHref}
            aria-label={t('common.back')}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/75 transition hover:text-white ${FOCUS_RING}`}
          >
            <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
          </Link>
        ) : (
          <span aria-hidden="true" />
        )}
        <LanguageSwitcher />
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-12">{children}</main>
    </div>
  )
}
