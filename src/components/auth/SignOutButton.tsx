'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Loader2, LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { loginPathAfterSignOut, signOutAndGoOffline } from '@/lib/auth/signOut'

/** Rouge lisible sur les thèmes clairs (#DC2626) et sombres (#F87171) : contraste d'au moins 4,5:1. */
const RED_TEXT = 'text-[#DC2626] [[data-theme^=black]_&]:text-[#F87171]'

/**
 * « Se déconnecter » : texte rouge discret (bas de la page Profil, page Réglages), qui ouvre une fenêtre
 * de confirmation avec l'option « Se déconnecter de tous les appareils ».
 * Bloqué tant qu'un appel est à l'écran (appel qui sonne ou en cours), avec un message clair.
 */
export function SignOutButton({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  const callOnScreen = useCallOnScreen()
  const [isOpen, setIsOpen] = useState(false)
  const inCallId = useId()

  return (
    <div className={`flex flex-col items-center gap-1 ${className}`} data-testid="logout-section">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        disabled={callOnScreen}
        aria-describedby={callOnScreen ? inCallId : undefined}
        className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-base font-medium ${RED_TEXT} cursor-pointer touch-manipulation underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline`}
        data-testid="logout-button"
      >
        <LogOut aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
        {t('logout.button')}
      </button>
      {callOnScreen && (
        <p id={inCallId} role="status" className="px-4 text-center text-sm text-[var(--app-text-muted)]" data-testid="logout-in-call">
          {t('logout.inCall')}
        </p>
      )}
      {isOpen && <SignOutDialog onClose={() => setIsOpen(false)} />}
    </div>
  )
}

function SignOutDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()
  const callOnScreen = useCallOnScreen()
  const [allDevices, setAllDevices] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const textId = useId()

  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isBusy, onClose])

  const confirm = async () => {
    // Un appel est arrivé pendant que la fenêtre était ouverte : on ne coupe jamais un appel
    if (callOnScreen || isBusy) return
    setIsBusy(true)
    setHasFailed(false)
    try {
      const outcome = await signOutAndGoOffline(supabase, { allDevices })
      router.replace(loginPathAfterSignOut(outcome))
      router.refresh()
    } catch (err) {
      console.error('[déconnexion] Impossible :', err)
      setIsBusy(false)
      setHasFailed(true)
    }
  }

  return createPortal(
    <div
      lang={locale}
      dir={dir}
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={() => !isBusy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        className="w-full max-w-md rounded-t-3xl border border-[var(--app-border)] bg-[var(--app-surface)] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5 text-[var(--app-text-primary)] shadow-2xl sm:rounded-3xl sm:pb-5"
        onClick={(event) => event.stopPropagation()}
        data-testid="logout-dialog"
      >
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-500/10 ${RED_TEXT}`}>
            <LogOut aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
          </span>
          <h2 id={titleId} className="text-xl font-bold">
            {t('logout.title')}
          </h2>
        </div>

        <p id={textId} className="mt-3 text-base text-[var(--app-text-secondary)]">
          {t('logout.text')}
        </p>

        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-[var(--app-surface-subtle)] p-4">
          <input
            type="checkbox"
            checked={allDevices}
            onChange={(event) => setAllDevices(event.target.checked)}
            disabled={isBusy}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#DC2626]"
            data-testid="logout-all-devices"
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-base font-medium">{t('logout.allDevices')}</span>
            <span className="text-sm text-[var(--app-text-muted)]">{t('logout.allDevicesHint')}</span>
          </span>
        </label>

        {callOnScreen && (
          <p role="status" className="mt-4 text-sm font-medium text-[var(--app-text-primary)]" data-testid="logout-dialog-in-call">
            {t('logout.inCall')}
          </p>
        )}
        {hasFailed && (
          <p role="alert" className={`mt-4 text-sm font-medium ${RED_TEXT}`} data-testid="logout-failed">
            {t('logout.failed')}
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="min-h-12 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] px-3 text-base font-semibold cursor-pointer touch-manipulation disabled:opacity-50"
            data-testid="logout-cancel"
          >
            {t('logout.cancel')}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={isBusy || callOnScreen}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#DC2626] px-3 text-base font-semibold text-white cursor-pointer touch-manipulation disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="logout-confirm"
          >
            {isBusy ? (
              <>
                <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                {t('logout.inProgress')}
              </>
            ) : (
              t('logout.confirm')
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
