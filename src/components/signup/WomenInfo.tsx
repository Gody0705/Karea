'use client'

import Link from 'next/link'
import { useEffect, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, ArrowUpRight, Coins, Gift, ShieldCheck, TrendingUp, Video, Wallet } from 'lucide-react'
import { SignupShell } from '@/components/signup/SignupShell'
import { useI18n } from '@/components/i18n/I18nProvider'
import { EYEBROW, GRADIENT_TEXT, PRIMARY_BTN, SECONDARY_BTN } from '@/components/brand/styles'
import { readSignupGender } from '@/lib/auth/signupGender'
import type { MessageKey } from '@/lib/i18n/translate'
import { LEGAL_PATHS } from '@/content/legal/constants'

const POINTS: { icon: typeof Video; title: MessageKey; text: MessageKey }[] = [
  { icon: Video, title: 'women.callsTitle', text: 'women.callsText' },
  { icon: Gift, title: 'women.giftsTitle', text: 'women.giftsText' },
  { icon: TrendingUp, title: 'women.levelsTitle', text: 'women.levelsText' },
  { icon: Wallet, title: 'women.withdrawTitle', text: 'women.withdrawText' },
]

const noopSubscribe = () => () => {}

function LevelMockup() {
  const { t } = useI18n()
  const bars = [30, 46, 64, 84]
  const current = 2

  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-sm">
      <div className="rounded-3xl border border-white/10 bg-black/30 p-6 pt-12 backdrop-blur">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-white/50">{t('women.levelLabel')}</p>
            <p className="mt-1 text-lg font-bold text-white">{t('women.levelValue')}</p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FE2B72]/15 text-[#FF6A98]">
            <TrendingUp className="h-5 w-5 rtl:-scale-x-100" />
          </span>
        </div>

        <div className="mt-6 flex h-36 items-end gap-3">
          {bars.map((h, i) => (
            <div
              key={h}
              className={`flex-1 rounded-xl ${i <= current ? 'bg-gradient-to-t from-[#FE2B72] to-[#FD6C5D]' : 'bg-white/10'} ${i < current ? 'opacity-45' : ''}`}
              style={{ height: `${h}%` }}
            />
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] font-medium text-white/45">
          <span>{t('women.levelAxis')}</span>
          <span className="inline-flex items-center gap-1 text-[#FD9A86]">
            {t('women.rateAxis')}
            <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          </span>
        </div>
      </div>

      <div className="absolute -start-3 -top-6 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#141020]/95 px-3.5 py-2.5 shadow-xl shadow-black/40 sm:-start-8">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
          <Coins className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xs font-bold text-white">{t('women.callEnded')}</p>
          <p className="text-[11px] text-emerald-300">{t('women.earningsAdded')}</p>
        </div>
      </div>

      <div className="absolute -bottom-5 -end-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-[#141020]/95 px-3.5 py-2.5 shadow-xl shadow-black/40 sm:-end-6">
        <Gift className="h-4 w-4 text-[#FD6C5D]" />
        <p className="text-xs font-bold text-white">{t('women.giftReceived')}</p>
      </div>
    </div>
  )
}

/**
 * Écran d'information réservé aux femmes, affiché juste après le choix « Femme » :
 * - `signup` : choix fait avant l'inscription (genre mémorisé dans le navigateur), on continue vers le formulaire ;
 * - `member` : choix fait après la création du compte (genre déjà vérifié côté serveur), on reprend
 *   l'inscription guidée : prénom, photo, puis selfie de vérification (obligatoire pour recevoir des appels et gagner).
 */
export function WomenInfo({ mode = 'signup' }: { mode?: 'signup' | 'member' }) {
  const { t } = useI18n()
  const router = useRouter()
  const isMember = mode === 'member'
  // undefined pendant le rendu serveur, puis le genre réellement choisi côté navigateur
  const storedGender = useSyncExternalStore(noopSubscribe, readSignupGender, () => undefined)
  const gender = isMember ? 'female' : storedGender
  const backHref = isMember ? undefined : '/register/gender'

  useEffect(() => {
    if (!isMember && storedGender !== undefined && storedGender !== 'female') router.replace('/register/gender')
  }, [isMember, storedGender, router])

  if (gender !== 'female') return <SignupShell backHref={backHref} />

  return (
    <SignupShell backHref={backHref}>
      <div className="grid flex-1 items-center gap-10 pb-6 pt-1 sm:gap-12 sm:py-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="karea-rise">
          <p className={EYEBROW}>{t('women.eyebrow')}</p>
          <h1 className="mt-2 text-balance text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl rtl:tracking-normal">
            <span className={GRADIENT_TEXT}>{t('women.title')}</span>
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-white/65 sm:mt-4 sm:text-base">{t('women.intro')}</p>

          <ul className="mt-4 grid gap-3.5 sm:mt-8 sm:grid-cols-2 sm:gap-5">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3 sm:gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-[#FF6A98] sm:h-10 sm:w-10">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-white">{t(title)}</h2>
                  <p className="mt-0.5 text-[13px] leading-snug text-white/60 sm:mt-1 sm:text-sm sm:leading-relaxed">{t(text)}</p>
                </div>
              </li>
            ))}
          </ul>

          {/* « Continuer » juste sous les quatre points : visible sans défiler sur un petit téléphone */}
          <div className="karea-rise mt-4 flex flex-col-reverse gap-3 sm:mt-8 sm:flex-row" style={{ animationDelay: '100ms' }} data-testid="women-actions">
            {backHref && (
              <Link href={backHref} className={SECONDARY_BTN}>
                {t('common.back')}
              </Link>
            )}
            <Link href={isMember ? '/onboarding' : '/register'} className={PRIMARY_BTN} data-testid="women-continue">
              {t('common.continue')}
              <ArrowRight className="h-5 w-5 rtl:rotate-180" />
            </Link>
          </div>

          {/* Vérification obligatoire : annoncée dès le choix « Femme » */}
          <div className="mt-8 flex gap-3.5 rounded-2xl border border-[#FE2B72]/30 bg-[#FE2B72]/[0.07] p-4" data-testid="women-verify-notice">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FE2B72]/15 text-[#FF6A98]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">{t('women.verifyTitle')}</h2>
              <p className="mt-1 text-sm leading-relaxed text-white/60">{t('women.verifyText')}</p>
            </div>
          </div>
        </div>

        <div className="karea-rise py-6" style={{ animationDelay: '150ms' }} data-testid="women-levels">
          <LevelMockup />
        </div>
      </div>

      <p className="karea-rise mt-4 text-xs leading-relaxed text-white/45" style={{ animationDelay: '250ms' }}>
        {t.rich('women.finePrint', {
          terms: (chunk) => (
            <Link href={LEGAL_PATHS.terms} className="underline underline-offset-2 hover:text-white/80">
              {chunk}
            </Link>
          ),
          charter: (chunk) => (
            <Link href={LEGAL_PATHS.charter} className="underline underline-offset-2 hover:text-white/80" data-testid="women-charter-link">
              {chunk}
            </Link>
          ),
        })}
      </p>
    </SignupShell>
  )
}
