'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CircleCheck, Download, X } from 'lucide-react'
import { FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { chromeIntentUrl, promptInstall } from '@/lib/install'
import { InstallGuide, type GuideMode } from './InstallGuide'
import { useInstallMode } from './useInstallMode'

/** Feuille en bas de l'écran avec le geste à faire */
function InstallSheet({ mode, onClose }: { mode: GuideMode; onClose: () => void }) {
  const { t, locale, dir } = useI18n()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Rendue directement dans la page : l'animation d'apparition des boutons de l'accueil
  // enfermerait sinon la feuille dans leur zone au lieu de couvrir tout l'écran
  return createPortal(
    <div
      lang={locale}
      dir={dir}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('install.title')}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#14101F] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
        data-testid="install-sheet"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{t('install.title')}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/15 cursor-pointer ${FOCUS_RING}`}
            aria-label={t('install.close')}
            data-testid="install-sheet-close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <InstallGuide mode={mode} chromeHref={mode === 'in-app-android' ? chromeIntentUrl(window.location.href) : undefined} />
      </div>
    </div>,
    document.body
  )
}

/**
 * Logique commune du bouton « Installer Karea » (accueil et page Profil) :
 * - visible : faux si Karea est déjà installé, pendant le rendu serveur, ou sur un ordinateur sans installation
 * - start : Android → fenêtre d'installation du navigateur ; sinon → feuille avec le geste à faire
 * - sheet : la feuille à afficher (null si fermée)
 */
export function useInstall({ onAccepted }: { onAccepted?: () => void } = {}) {
  const mode = useInstallMode()
  const [sheetMode, setSheetMode] = useState<GuideMode | null>(null)
  const [isPrompting, setIsPrompting] = useState(false)
  const closeSheet = useCallback(() => setSheetMode(null), [])

  const visible = mode !== 'unknown' && mode !== 'already-installed' && mode !== 'unsupported'

  const start = async () => {
    if (mode === 'unknown' || mode === 'already-installed' || mode === 'unsupported' || mode === 'installed') return
    if (mode !== 'prompt') {
      setSheetMode(mode)
      return
    }
    setIsPrompting(true)
    const outcome = await promptInstall()
    setIsPrompting(false)
    if (outcome === 'accepted') onAccepted?.()
    // Le navigateur ne propose finalement pas l'installation : on montre le geste du menu
    if (outcome === 'unavailable') setSheetMode('menu')
  }

  const sheet = sheetMode ? <InstallSheet mode={sheetMode} onClose={closeSheet} /> : null

  return { mode, visible, isPrompting, start, sheet }
}

/**
 * Bouton « Installer Karea » de la page d'accueil.
 * Android : fenêtre d'installation du navigateur. iPhone, navigateur d'une appli ou autre navigateur :
 * le geste à faire. Caché si Karea est déjà installé (ou sur un ordinateur sans installation).
 */
export function InstallButton() {
  const { t } = useI18n()
  const { mode, visible, isPrompting, start, sheet } = useInstall()

  if (!visible) return null

  if (mode === 'installed') {
    return (
      <p role="status" className="flex items-center justify-center gap-2 text-center text-sm font-semibold text-emerald-300" data-testid="install-done">
        <CircleCheck className="h-5 w-5 shrink-0" />
        {t('install.installed')}
      </p>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={isPrompting}
        className={`flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-[#FE2B72]/50 bg-[#FE2B72]/10 px-6 text-base font-bold text-white transition hover:bg-[#FE2B72]/20 active:scale-[0.98] touch-manipulation disabled:opacity-60 cursor-pointer ${FOCUS_RING}`}
        data-testid="install-button"
        data-mode={mode}
      >
        <Download className="h-5 w-5 text-[#FF6A98]" />
        {t('install.button')}
      </button>
      {sheet}
    </>
  )
}
