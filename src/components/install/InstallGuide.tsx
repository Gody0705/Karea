'use client'

import { useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Ellipsis,
  EllipsisVertical,
  ExternalLink,
  Globe,
  Link2,
  Lock,
  Share,
  Smartphone,
  SquarePlus,
  X,
} from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { safariInstallLink } from '@/lib/install'

/** Les cas où l'on montre un geste à faire (l'installation directe n'est pas possible) */
export type GuideMode = 'ios' | 'ios-browser' | 'menu' | 'in-app-android' | 'in-app-ios'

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

/** Barre d'adresse : le lien, et l'icône « copier » au bout */
function CopyLinkPicture() {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.06] px-2.5 py-2 text-white/35">
      <Link2 className="h-5 w-5 shrink-0" />
      <span className="h-3 flex-1 rounded-full bg-white/10" />
      <Target className="p-1" pulse>
        <Copy className="h-5 w-5" />
      </Target>
    </div>
  )
}

/** Écran d'accueil : l'appli Safari (boussole), entourée, parmi d'autres applis */
function SafariAppPicture() {
  const app = <span className="h-11 w-11 rounded-xl bg-white/10" />
  return (
    <div className="flex items-center justify-around rounded-xl bg-white/[0.06] px-2 py-2.5">
      {app}
      <Target className="p-1.5" pulse>
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-sky-500">
          <Compass className="h-8 w-8" strokeWidth={1.75} />
        </span>
      </Target>
      {app}
      {app}
    </div>
  )
}

/**
 * Le lien à ouvrir dans Safari, avec un bouton « Copier le lien ».
 * Si le navigateur refuse la copie, le lien est sélectionné : il reste à appuyer longuement dessus.
 */
function CopyLink() {
  const { t } = useI18n()
  const [link] = useState(safariInstallLink)
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const inputRef = useRef<HTMLInputElement>(null)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setState('copied')
    } catch {
      inputRef.current?.focus()
      inputRef.current?.select()
      setState('manual')
    }
  }

  return (
    <div className="mt-2.5 space-y-2">
      <input
        ref={inputRef}
        readOnly
        value={link}
        dir="ltr"
        onFocus={(event) => event.currentTarget.select()}
        aria-label={t('install.copyButton')}
        className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white/85"
        data-testid="install-link"
      />
      <button
        type="button"
        onClick={() => void copy()}
        className={`flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl ${BRAND_GRADIENT} px-6 text-base font-bold text-white shadow-lg shadow-[#FE2B72]/30 active:scale-[0.98] touch-manipulation cursor-pointer ${FOCUS_RING}`}
        data-testid="install-copy-link"
      >
        {state === 'copied' ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
        {state === 'copied' ? t('install.copied') : t('install.copyButton')}
      </button>
      {state === 'manual' && (
        <p role="status" className="text-sm text-white/70" data-testid="install-copy-manual">
          {t('install.copyManual')}
        </p>
      )}
      {state === 'copied' && <span role="status" className="sr-only">{t('install.copied')}</span>}
    </div>
  )
}

function Step({ number, text, hint, extra, children }: { number: number; text: string; hint?: string; extra?: ReactNode; children: ReactNode }) {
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
      {extra}
    </li>
  )
}

/**
 * Le geste à faire pour installer Karea, en deux étapes avec une image chacune :
 * - iPhone dans Safari : « Partager », puis « Sur l'écran d'accueil »
 * - iPhone dans un autre navigateur (Chrome, Firefox…) : copier le lien, puis l'ouvrir dans Safari
 * - autre navigateur Android : menu ⋮, puis « Ajouter à l'écran d'accueil »
 * - navigateur d'une appli (Facebook, Instagram, TikTok, WhatsApp…) : ⋯, puis « Ouvrir dans le navigateur »,
 *   et sur Android un bouton qui ouvre directement la page dans Chrome ; sur iPhone, le lien à copier pour Safari.
 */
export function InstallGuide({ mode, chromeHref }: { mode: GuideMode; chromeHref?: string }) {
  const { t } = useI18n()
  const inApp = mode === 'in-app-android' || mode === 'in-app-ios'
  // iPhone hors de Safari : on ne peut installer que depuis Safari
  const needsSafari = mode === 'ios-browser' || mode === 'in-app-ios'

  return (
    <div data-testid="install-guide" data-mode={mode}>
      {(inApp || needsSafari) && (
        <p className="text-lg font-bold leading-snug text-white" data-testid={inApp ? 'install-in-app' : 'install-safari'}>
          {needsSafari ? t('install.safariTitle') : t('install.inAppTitle')}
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

      <ol className={`space-y-4 ${needsSafari ? 'mt-4' : ''}`}>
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
        {mode === 'ios-browser' && (
          <>
            <Step number={1} text={t('install.copyStep')} extra={<CopyLink />}>
              <CopyLinkPicture />
            </Step>
            <Step number={2} text={t('install.pasteInSafari')} hint={t('install.safariHint')}>
              <SafariAppPicture />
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

      {/* Navigateur d'une appli sur iPhone : si le menu ⋯ n'existe pas, copier le lien pour Safari */}
      {mode === 'in-app-ios' && (
        <div className="mt-4">
          <p className="text-center text-sm font-semibold text-white/45">{t('install.or')}</p>
          <p className="mt-2 text-base font-bold leading-snug text-white">{t('install.inAppCopy')}</p>
          <CopyLink />
        </div>
      )}
    </div>
  )
}
