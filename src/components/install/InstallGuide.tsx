'use client'

import type { ComponentType, ReactNode } from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  EllipsisVertical,
  ExternalLink,
  Globe,
  Lock,
  Share,
  Smartphone,
  SquarePlus,
  X,
} from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'

/** Les cas où l'on montre un geste à faire (l'installation directe n'est pas possible) */
export type GuideMode = 'ios' | 'menu' | 'in-app-android' | 'in-app-ios'

const HIGHLIGHT = 'bg-[#FE2B72]/25 text-white ring-2 ring-[#FE2B72]'

/**
 * L'élément à toucher, entouré en rose. Les petites icônes ont en plus un halo qui pulse
 * (sans animation si l'appareil la refuse) ; une ligne de menu, plus large, reste fixe.
 */
function Target({ children, className = '', pulse = false }: { children: ReactNode; className?: string; pulse?: boolean }) {
  return (
    <span className={`relative inline-flex items-center rounded-lg ${HIGHLIGHT} ${className}`}>
      {pulse && <span className="absolute inset-0 rounded-lg ring-2 ring-[#FE2B72]/60 motion-safe:animate-ping" />}
      {children}
    </span>
  )
}

/** Cadre d'une petite image (dessin d'un écran de téléphone, sans vrai texte à lire) */
function Picture({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="mt-2.5 rounded-2xl border border-white/10 bg-[#1B1426] p-3" data-testid="install-picture">
      {children}
    </div>
  )
}

/** Barre du bas de Safari : le bouton « Partager » au milieu */
function ShareBarPicture() {
  return (
    <div className="flex items-center justify-around rounded-xl bg-white/[0.06] px-2 py-2 text-white/35">
      <ChevronLeft className="h-5 w-5 rtl:-scale-x-100" />
      <ChevronRight className="h-5 w-5 rtl:-scale-x-100" />
      <Target className="p-1.5" pulse>
        <Share className="h-5 w-5" />
      </Target>
      <BookOpen className="h-5 w-5" />
      <Copy className="h-5 w-5" />
    </div>
  )
}

/** Barre du haut : les trois points au bout */
function DotsBarPicture({ vertical, inApp }: { vertical: boolean; inApp: boolean }) {
  const Dots = vertical ? EllipsisVertical : Ellipsis
  const Start = inApp ? X : Lock
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.06] px-2.5 py-2 text-white/35">
      <Start className="h-5 w-5 shrink-0" />
      <span className="h-3 flex-1 rounded-full bg-white/10" />
      <Target className="p-1" pulse>
        <Dots className="h-5 w-5" />
      </Target>
    </div>
  )
}

/** Un menu : la ligne à toucher, avec son nom, entre deux lignes grises */
function MenuPicture({ icon: Icon, label }: { icon: ComponentType<{ className?: string }>; label: string }) {
  const placeholder = (width: string) => (
    <div className="flex items-center gap-2.5 px-2.5 py-1.5">
      <span className="h-4 w-4 shrink-0 rounded bg-white/10" />
      <span className={`h-2.5 rounded-full bg-white/10 ${width}`} />
    </div>
  )
  return (
    <div className="space-y-1.5 rounded-xl bg-white/[0.06] p-2">
      {placeholder('w-2/5')}
      <Target className="flex w-full gap-2.5 px-2.5 py-2 text-sm font-semibold">
        <Icon className="h-5 w-5 shrink-0" />
        <span className="min-w-0 text-start">{label}</span>
      </Target>
      {placeholder('w-1/3')}
    </div>
  )
}

function Step({ number, text, hint, children }: { number: number; text: string; hint?: string; children: ReactNode }) {
  return (
    <li data-testid="install-step">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${BRAND_GRADIENT} text-sm font-black text-white`}
        >
          {number}
        </span>
        <div className="min-w-0 pt-0.5">
          <p className="text-base font-bold leading-snug text-white">{text}</p>
          {hint && <p className="mt-0.5 text-sm text-white/55">{hint}</p>}
        </div>
      </div>
      <Picture>{children}</Picture>
    </li>
  )
}

/**
 * Le geste à faire pour installer Karea, en deux étapes avec une image chacune :
 * - iPhone : « Partager », puis « Sur l'écran d'accueil »
 * - autre navigateur Android : menu ⋮, puis « Ajouter à l'écran d'accueil »
 * - navigateur d'une appli (Facebook, Instagram, TikTok, WhatsApp…) : ⋯, puis « Ouvrir dans le navigateur »,
 *   et sur Android un bouton qui ouvre directement la page dans Chrome.
 */
export function InstallGuide({ mode, chromeHref }: { mode: GuideMode; chromeHref?: string }) {
  const { t } = useI18n()
  const inApp = mode === 'in-app-android' || mode === 'in-app-ios'

  return (
    <div data-testid="install-guide" data-mode={mode}>
      {inApp && (
        <p className="text-lg font-bold leading-snug text-white" data-testid="install-in-app">
          {t('install.inAppTitle')}
        </p>
      )}

      {mode === 'in-app-android' && chromeHref && (
        <>
          <a
            href={chromeHref}
            className={`mt-4 flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl ${BRAND_GRADIENT} px-6 text-lg font-bold text-white shadow-lg shadow-[#FE2B72]/30 active:scale-[0.98] touch-manipulation ${FOCUS_RING}`}
            data-testid="install-open-chrome"
          >
            <Globe className="h-6 w-6" />
            {t('install.openChrome')}
          </a>
          <p className="my-3 text-center text-sm font-semibold text-white/45">{t('install.or')}</p>
        </>
      )}

      <ol className={`space-y-4 ${inApp && mode !== 'in-app-android' ? 'mt-4' : ''}`}>
        {mode === 'ios' && (
          <>
            <Step number={1} text={t('install.iosShare')} hint={t('install.iosShareHint')}>
              <ShareBarPicture />
            </Step>
            <Step number={2} text={t('install.then', { label: t('install.iosAddLabel') })}>
              <MenuPicture icon={SquarePlus} label={t('install.iosAddLabel')} />
            </Step>
          </>
        )}
        {mode === 'menu' && (
          <>
            <Step number={1} text={t('install.menuDots')}>
              <DotsBarPicture vertical inApp={false} />
            </Step>
            <Step number={2} text={t('install.then', { label: t('install.menuAddLabel') })}>
              <MenuPicture icon={Smartphone} label={t('install.menuAddLabel')} />
            </Step>
          </>
        )}
        {inApp && (
          <>
            <Step number={1} text={t('install.inAppDots')}>
              <DotsBarPicture vertical={false} inApp />
            </Step>
            <Step number={2} text={t('install.then', { label: t('install.inAppOpenLabel') })}>
              <MenuPicture icon={ExternalLink} label={t('install.inAppOpenLabel')} />
            </Step>
          </>
        )}
      </ol>
    </div>
  )
}
