'use client'

import Image from 'next/image'
import { useState } from 'react'
import { CircleCheck, Download, X } from 'lucide-react'
import { FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useInstall } from './InstallButton'

/** Bandeau fermé sur cet appareil (l'installation se fait par appareil, pas par compte) */
const CLOSED_KEY = 'karea_install_banner_closed'

function wasClosed(): boolean {
  try {
    return localStorage.getItem(CLOSED_KEY) !== null
  } catch {
    return false
  }
}

/**
 * Bandeau « Installe Karea sur ton téléphone » en haut de la Galerie, la page où l'on arrive juste après
 * l'inscription. Android : le bouton ouvre la vraie fenêtre d'installation du navigateur ; iPhone : le geste
 * (ou « ouvre ce lien dans Safari »). Jamais affiché si Karea est déjà installé ; ✕ le cache sur cet appareil
 * (la ligne « Installer Karea » reste dans le Profil).
 */
export function InstallBanner({ className = '' }: { className?: string }) {
  const { t, locale, dir } = useI18n()
  const { mode, visible, isPrompting, start, sheet } = useInstall()
  // Lu au premier affichage dans le navigateur (le bandeau n'existe pas côté serveur : mode « unknown »)
  const [closed, setClosed] = useState(wasClosed)

  if (!visible || closed) return sheet

  const close = () => {
    try {
      localStorage.setItem(CLOSED_KEY, new Date().toISOString())
    } catch {
      // ignoré : il sera simplement caché jusqu'au prochain chargement
    }
    setClosed(true)
  }

  return (
    <div
      lang={locale}
      dir={dir}
      className={`rounded-2xl border border-[var(--app-primary)]/30 bg-[var(--app-primary-subtle)] p-3.5 text-start ${className}`}
      data-testid="install-banner"
      data-mode={mode}
    >
      <div className="flex items-start gap-3">
        <Image src="/icons/karea-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-sm font-extrabold leading-snug text-[var(--app-text-primary)]">{t('install.bannerTitle')}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--app-text-secondary)]">{t('install.bannerText')}</p>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label={t('install.bannerClose')}
          title={t('install.bannerClose')}
          className={`-me-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer touch-manipulation ${FOCUS_RING}`}
          data-testid="install-banner-close"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      {mode === 'installed' ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-600" data-testid="install-done">
          <CircleCheck aria-hidden="true" className="h-5 w-5 shrink-0" />
          {t('install.installed')}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          disabled={isPrompting}
          className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--app-primary)] px-4 text-sm font-bold text-white shadow-sm active:scale-[0.98] transition-all touch-manipulation cursor-pointer disabled:opacity-60 ${FOCUS_RING}`}
          data-testid="install-banner-button"
        >
          <Download aria-hidden="true" className="h-4 w-4" />
          {t('install.button')}
        </button>
      )}
      {sheet}
    </div>
  )
}
