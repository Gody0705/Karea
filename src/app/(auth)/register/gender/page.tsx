'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight, Info, Mars, Venus } from 'lucide-react'
import { SignupShell } from '@/components/signup/SignupShell'
import { useI18n } from '@/components/i18n/I18nProvider'
import { FOCUS_RING } from '@/components/brand/styles'
import { saveSignupGender, type SignupGender } from '@/lib/auth/signupGender'
import type { MessageKey } from '@/lib/i18n/translate'

const OPTIONS: { gender: SignupGender; icon: typeof Mars; label: MessageKey; hint: MessageKey; iconClass: string }[] = [
  {
    gender: 'male',
    icon: Mars,
    label: 'gender.male',
    hint: 'gender.maleHint',
    iconClass: 'border-sky-400/25 bg-sky-400/10 text-sky-300',
  },
  {
    gender: 'female',
    icon: Venus,
    label: 'gender.female',
    hint: 'gender.femaleHint',
    iconClass: 'border-[#FE2B72]/30 bg-[#FE2B72]/10 text-[#FF6A98]',
  },
]

export default function GenderChoicePage() {
  const { t } = useI18n()
  const router = useRouter()

  const choose = (gender: SignupGender) => {
    saveSignupGender(gender)
    router.push(gender === 'female' ? '/register/women' : '/register')
  }

  return (
    <SignupShell backHref="/">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-6">
        <div className="karea-rise text-center">
          <Image src="/karea-icon.png" alt={t('common.logoAlt')} width={64} height={64} className="mx-auto h-16 w-16" />
          <h1 className="mt-6 text-balance text-3xl font-extrabold tracking-tight sm:text-4xl rtl:tracking-normal">
            {t('gender.title')}
          </h1>
          <p className="mt-3 text-base text-white/60">{t('gender.subtitle')}</p>
        </div>

        <div className="karea-rise mt-10 grid gap-3 sm:grid-cols-2 sm:gap-4" style={{ animationDelay: '120ms' }}>
          {OPTIONS.map(({ gender, icon: Icon, label, hint, iconClass }) => (
            <button
              key={gender}
              type="button"
              onClick={() => choose(gender)}
              className={`group flex cursor-pointer items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-5 text-start transition hover:border-[#FD6C5D]/50 hover:bg-white/[0.07] active:scale-[0.98] sm:flex-col sm:items-start sm:p-6 ${FOCUS_RING}`}
            >
              <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border ${iconClass}`}>
                <Icon className="h-7 w-7" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold text-white">{t(label)}</span>
                <span className="mt-0.5 block text-sm text-white/55">{t(hint)}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-white/35 transition group-hover:text-white/70 sm:hidden rtl:rotate-180" />
            </button>
          ))}
        </div>

        <p className="karea-rise mt-6 flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-xs leading-relaxed text-white/55" style={{ animationDelay: '200ms' }}>
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FD9A86]" />
          {t('gender.note')}
        </p>

        <p className="mt-8 text-center text-sm text-white/50">
          {t('gender.haveAccount')}{' '}
          <Link href="/login" className="font-semibold text-[#FD9A86] transition hover:text-[#FD6C5D]">
            {t('common.signIn')}
          </Link>
        </p>
      </div>
    </SignupShell>
  )
}
