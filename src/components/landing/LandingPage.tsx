import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { LogIn, UserPlus } from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING, GRADIENT_TEXT } from '@/components/brand/styles'
import { InstallButton } from '@/components/install/InstallButton'
import { getServerI18n } from '@/lib/i18n/server'
import { LEGAL_PATHS } from '@/content/legal/constants'

const SIGNUP_PATH = '/register/gender'

const BIG_BUTTON = `flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-4 text-lg font-bold transition active:scale-[0.98] touch-manipulation ${FOCUS_RING}`

/** Lien légal du bas : petit texte sur une ligne, mais 44 px de haut pour le doigt. */
const LEGAL_LINK = 'inline-flex min-h-11 items-center whitespace-nowrap hover:text-white'

function delay(ms: number): CSSProperties {
  return { animationDelay: `${ms}ms` }
}

/**
 * Page d'accueil épurée : le logo, une phrase, une image, deux gros boutons.
 * Tout tient sur un écran de téléphone, sans défiler.
 */
export async function LandingPage() {
  const { t } = await getServerI18n()

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-clip bg-[#06050F] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[520px] overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-[#FE2B72]/20 blur-[120px]" />
      </div>

      <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-4 pt-6 sm:pt-10">
        {/* Logo */}
        <div className="karea-rise flex items-center justify-center gap-3">
          <Image
            src="/karea-icon.png"
            alt={t('common.logoAlt')}
            width={56}
            height={56}
            loading="eager"
            fetchPriority="high"
            className="h-14 w-14"
          />
          <span className={`text-4xl font-black tracking-tight ${GRADIENT_TEXT}`}>Karea</span>
        </div>

        {/* Une phrase */}
        <h1
          className="karea-rise mt-4 text-balance text-center text-2xl font-bold leading-snug text-white"
          style={delay(80)}
        >
          {t('common.tagline')}
        </h1>

        {/* L'image : une rencontre en appel vidéo (illustration, aucun vrai membre) */}
        <div
          aria-hidden="true"
          className="karea-rise relative mt-6 min-h-[140px] flex-1 overflow-hidden rounded-[2rem] border border-white/10 bg-[#1B1426] shadow-2xl shadow-[#FE2B72]/10"
          style={delay(160)}
        >
          <Image
            src="/landing/awa.png"
            alt=""
            fill
            sizes="(min-width: 448px) 408px, 92vw"
            loading="eager"
            className="object-cover object-[50%_30%]"
          />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#06050F]/70 to-transparent" />
          <div className="absolute bottom-4 end-4 aspect-[3/4] w-[24%] max-w-28 overflow-hidden rounded-2xl border-2 border-white/25 shadow-lg shadow-black/50">
            <Image src="/landing/homme.png" alt="" fill sizes="112px" className="object-cover object-[50%_30%]" />
          </div>
        </div>

        {/* Deux gros boutons */}
        <div className="karea-rise mt-6 space-y-3" style={delay(240)}>
          <Link
            href={SIGNUP_PATH}
            className={`${BIG_BUTTON} ${BRAND_GRADIENT} text-white shadow-lg shadow-[#FE2B72]/30 hover:brightness-110`}
            data-testid="landing-signup"
          >
            <UserPlus className="h-6 w-6" />
            {t('login.createAccount')}
          </Link>
          <Link
            href="/login"
            className={`${BIG_BUTTON} border-2 border-white/20 bg-white/[0.05] text-white hover:bg-white/[0.1]`}
            data-testid="landing-login"
          >
            <LogIn className="h-6 w-6 rtl:-scale-x-100" />
            {t('common.signIn')}
          </Link>
          {/* Installer Karea sur l'écran d'accueil (caché si Karea est ouvert depuis son icône) */}
          <InstallButton />
        </div>
      </main>

      {/* Mentions minimales : réservé aux adultes, conditions, confidentialité (exigées notamment par Google) et sécurité.
          Une seule ligne avec des libellés courts, pour que la page tienne sans défiler sur un écran de 360 × 640.
          Sur un écran plus étroit, les liens passent à la ligne plutôt que d'être coupés. */}
      <footer className="relative pb-3 pt-1">
        <nav
          aria-label={t('common.legalNav')}
          className="flex flex-wrap items-center justify-center gap-x-3 px-4 text-[11px] text-white/45"
          data-testid="landing-legal"
        >
          <span dir="ltr" title={t('common.adultsOnly')} aria-label={t('common.adultsOnly')} className="font-black text-[#FF6A98]">
            18+
          </span>
          <Link href={LEGAL_PATHS.terms} className={LEGAL_LINK} data-testid="landing-terms">
            {t('common.footerTerms')}
          </Link>
          <Link href={LEGAL_PATHS.privacy} className={LEGAL_LINK} data-testid="landing-privacy">
            {t('common.footerPrivacy')}
          </Link>
          <Link href={LEGAL_PATHS.safety} className={LEGAL_LINK} data-testid="landing-safety">
            {t('common.safety')}
          </Link>
        </nav>
      </footer>
    </div>
  )
}
