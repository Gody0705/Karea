'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CircleCheck, Download, Smartphone, UserPlus } from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING, GRADIENT_TEXT } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { chromeIntentUrl, promptInstall } from '@/lib/install'
import { inviteCodeFromLocation, savePendingInviteCode } from '@/lib/referral'
import { InstallGuide } from './InstallGuide'
import { useInstallMode } from './useInstallMode'

// Une seule tentative automatique d'ouverture dans Chrome par visite (évite toute boucle)
const CHROME_TRY_KEY = 'karea_install_chrome_try'

// Code d'invitation lu dans l'adresse (…/installer?code=XXXXXX), seulement dans le navigateur
const noSubscribe = () => () => {}

const BIG_BUTTON = `flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl ${BRAND_GRADIENT} px-6 text-lg font-bold text-white shadow-lg shadow-[#FE2B72]/30 transition hover:brightness-110 active:scale-[0.98] touch-manipulation disabled:opacity-60 cursor-pointer ${FOCUS_RING}`

/**
 * Page livekarea.app/installer (liens de pub) : même chose que le bouton de l'accueil,
 * mais le geste à faire est affiché tout de suite, sans toucher de bouton.
 */
export function InstallPage() {
  const { t } = useI18n()
  const mode = useInstallMode()
  const [showMenuGuide, setShowMenuGuide] = useState(false)
  const [isPrompting, setIsPrompting] = useState(false)
  const inviteCode = useSyncExternalStore(noSubscribe, inviteCodeFromLocation, () => '')

  // Lien d'invitation d'une marraine : le code est gardé pour l'inscription (rempli tout seul)
  useEffect(() => {
    if (inviteCode) savePendingInviteCode(inviteCode)
  }, [inviteCode])

  // Navigateur d'une appli sur Android : on essaie une fois d'ouvrir directement la page dans Chrome
  useEffect(() => {
    if (mode !== 'in-app-android') return
    try {
      if (sessionStorage.getItem(CHROME_TRY_KEY)) return
      sessionStorage.setItem(CHROME_TRY_KEY, '1')
    } catch {
      return
    }
    window.location.href = chromeIntentUrl(window.location.href)
  }, [mode])

  const install = async () => {
    setIsPrompting(true)
    const outcome = await promptInstall()
    setIsPrompting(false)
    if (outcome === 'unavailable') setShowMenuGuide(true)
  }

  let content: ReactNode = <div className="h-40" />
  if (mode === 'already-installed') {
    content = (
      <div className="space-y-5 text-center">
        <p className="flex items-center justify-center gap-2 text-lg font-bold text-emerald-300" data-testid="install-already">
          <CircleCheck className="h-6 w-6 shrink-0" />
          {t('install.alreadyInstalled')}
        </p>
        <Link href="/" className={BIG_BUTTON} data-testid="install-open-app">
          {t('install.open')}
        </Link>
      </div>
    )
  } else if (mode === 'installed') {
    content = (
      <p role="status" className="flex items-center justify-center gap-2 text-center text-lg font-bold text-emerald-300" data-testid="install-done">
        <CircleCheck className="h-6 w-6 shrink-0" />
        {t('install.installed')}
      </p>
    )
  } else if (showMenuGuide) {
    content = <InstallGuide mode="menu" />
  } else if (mode === 'prompt') {
    content = (
      <button type="button" onClick={() => void install()} disabled={isPrompting} className={BIG_BUTTON} data-testid="install-button" data-mode={mode}>
        <Download className="h-6 w-6" />
        {t('install.button')}
      </button>
    )
  } else if (mode === 'ios' || mode === 'ios-browser' || mode === 'menu' || mode === 'in-app-ios') {
    content = <InstallGuide mode={mode} />
  } else if (mode === 'in-app-android') {
    content = <InstallGuide mode={mode} chromeHref={chromeIntentUrl(window.location.href)} />
  } else if (mode === 'unsupported') {
    content = (
      <p className="flex items-center justify-center gap-2 text-center text-base font-semibold text-white/75" data-testid="install-desktop">
        <Smartphone className="h-5 w-5 shrink-0 text-[#FF6A98]" />
        {t('install.desktop')}
      </p>
    )
  }

  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-clip bg-[#06050F] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-[#FE2B72]/20 blur-[120px]" />
      </div>

      <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-6 pt-6 sm:pt-10">
        <div className="flex items-center justify-center gap-3">
          <Image src="/karea-icon.png" alt={t('common.logoAlt')} width={48} height={48} loading="eager" className="h-12 w-12" />
          <span className={`text-3xl font-black tracking-tight ${GRADIENT_TEXT}`}>Karea</span>
        </div>

        <h1 className="mt-4 text-balance text-center text-2xl font-bold leading-snug">{t('install.pageTitle')}</h1>

        {/* Code de la marraine en gros : sur iPhone, l'appli installée ne voit pas le stockage de Safari,
            la personne doit pouvoir le noter et le taper à l'inscription */}
        {inviteCode && (
          <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-5 text-center" data-testid="install-invite-code">
            <p className="flex items-center justify-center gap-2 text-base font-bold text-white">
              <UserPlus aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-300" />
              {t('install.inviteCode')}
            </p>
            <p
              dir="ltr"
              className="mt-2 select-all break-all pl-[0.2em] font-mono text-4xl font-black tracking-[0.2em] text-white"
              data-testid="install-invite-code-value"
            >
              {inviteCode}
            </p>
            <p className="mt-2 text-pretty text-sm text-white/70">{t('install.inviteCodeHint')}</p>
          </div>
        )}

        <div className="mt-6" data-testid="install-page" data-mode={mode}>
          {content}
        </div>

        {mode !== 'already-installed' && mode !== 'unknown' && (
          <Link
            href="/"
            className={`mx-auto mt-auto flex min-h-11 items-center px-4 pt-6 text-sm font-semibold text-white/55 hover:text-white ${FOCUS_RING}`}
            data-testid="install-skip"
          >
            {t('install.skip')}
          </Link>
        )}
      </main>
    </div>
  )
}
