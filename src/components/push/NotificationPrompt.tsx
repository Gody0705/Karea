'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, BellOff, CircleCheck, Loader2, X } from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { InstallGuide } from '@/components/install/InstallGuide'
import { createClient } from '@/lib/supabase/client'
import { useCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { enablePush, getPushState, iosInstallGuideMode } from '@/lib/push/client'
import { announcePushStateChange } from './usePushState'

/** Fenêtre déjà montrée à ce compte sur cet appareil (on ne la remontre pas) */
const seenKey = (userId: string) => `karea_push_prompt:${userId}`
const FIRST_DELAY_MS = 3000
const RETRY_DELAY_MS = 5000

type Mode = 'ask' | 'install'
type Outcome = 'idle' | 'working' | 'enabled' | 'denied' | 'error'

function wasSeen(userId: string): boolean {
  try {
    return localStorage.getItem(seenKey(userId)) !== null
  } catch {
    // Stockage bloqué : on ne redemande pas à chaque ouverture
    return true
  }
}

function markSeen(userId: string) {
  try {
    localStorage.setItem(seenKey(userId), new Date().toISOString())
  } catch {
    // ignoré
  }
}

/**
 * Après l'inscription, une seule fois par compte et par appareil :
 * - « Active les notifications pour savoir quand on t'appelle », avec un bouton qui demande la permission
 *   (la permission n'est JAMAIS demandée sans ce toucher) ;
 * - sur iPhone hors de l'appli installée : « Installe Karea pour recevoir les appels », avec le geste.
 * Attend qu'aucune autre fenêtre ni aucun appel ne soit à l'écran, et se cache pendant un appel
 * (appel entrant, ou appel lancé depuis la Galerie ou le Hasard).
 */
export function NotificationPrompt({ userId, ready, suspended: suspendedByShell }: { userId: string | null; ready: boolean; suspended: boolean }) {
  const { t, locale, dir } = useI18n()
  const callOnScreen = useCallOnScreen()
  const suspended = suspendedByShell || callOnScreen
  const supabase = useMemo(() => createClient(), [])
  const [mode, setMode] = useState<Mode | null>(null)
  const [outcome, setOutcome] = useState<Outcome>('idle')
  const closeRef = useRef<HTMLButtonElement>(null)

  // Ouverture : quelques secondes après l'arrivée dans l'appli, quand rien d'autre n'est affiché
  useEffect(() => {
    if (!ready || !userId || suspended || mode) return
    if (wasSeen(userId)) return
    const state = getPushState()
    const next: Mode | null = state === 'default' ? 'ask' : state === 'ios-install' ? 'install' : null
    if (!next) return

    let timer: ReturnType<typeof setTimeout>
    const tryOpen = () => {
      if (document.querySelector('[aria-modal="true"]')) {
        timer = setTimeout(tryOpen, RETRY_DELAY_MS)
        return
      }
      markSeen(userId)
      setMode(next)
    }
    timer = setTimeout(tryOpen, FIRST_DELAY_MS)
    return () => clearTimeout(timer)
  }, [ready, userId, suspended, mode])

  const close = useCallback(() => {
    setMode(null)
    setOutcome('idle')
  }, [])

  // Notifications activées : petit message, puis la fenêtre se ferme seule
  useEffect(() => {
    if (outcome !== 'enabled') return
    const timer = setTimeout(close, 1800)
    return () => clearTimeout(timer)
  }, [outcome, close])

  useEffect(() => {
    if (!mode || suspended) return
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, suspended, close])

  // Appelé directement dans le toucher : Safari n'accepte la demande de permission que dans un geste
  const activate = () => {
    if (outcome === 'working') return
    setOutcome('working')
    enablePush(supabase, locale)
      .then((state) => setOutcome(state === 'granted' ? 'enabled' : state === 'denied' ? 'denied' : 'idle'))
      .catch((err) => {
        console.warn('[notifications] Activation impossible :', err instanceof Error ? err.message : err)
        setOutcome('error')
      })
      .finally(announcePushStateChange)
  }

  if (!mode || suspended) return null

  const title = mode === 'install' ? t('push.installTitle') : t('push.promptTitle')

  return createPortal(
    <div lang={locale} dir={dir} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="push-prompt-title"
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#14101F] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
        data-testid="push-prompt"
        data-mode={mode}
      >
        <div className="flex justify-end">
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            className={`flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/15 cursor-pointer ${FOCUS_RING}`}
            aria-label={t('push.close')}
            data-testid="push-prompt-close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center">
          <span aria-hidden="true" className={`flex h-16 w-16 items-center justify-center rounded-full ${BRAND_GRADIENT} shadow-lg shadow-[#FE2B72]/30`}>
            <Bell className="h-8 w-8 text-white" />
          </span>
          <h2 id="push-prompt-title" className="mt-4 text-xl font-extrabold leading-snug">
            {title}
          </h2>
          <p className="mt-2 text-base text-white/70">{mode === 'install' ? t('push.installText') : t('push.promptText')}</p>
        </div>

        {mode === 'install' ? (
          <>
            <div className="mt-5">
              <InstallGuide mode={iosInstallGuideMode()} />
            </div>
            <button
              type="button"
              onClick={close}
              className={`mt-5 flex min-h-12 w-full items-center justify-center rounded-2xl bg-white/10 px-6 text-base font-bold text-white hover:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
              data-testid="push-prompt-later"
            >
              {t('push.later')}
            </button>
          </>
        ) : outcome === 'enabled' ? (
          <p role="status" className="mt-6 flex items-center justify-center gap-2 text-base font-semibold text-emerald-300" data-testid="push-prompt-enabled">
            <CircleCheck aria-hidden="true" className="h-5 w-5 shrink-0" />
            {t('push.enabled')}
          </p>
        ) : outcome === 'denied' ? (
          <>
            <p role="status" className="mt-6 flex items-start gap-2 text-base text-amber-200" data-testid="push-prompt-denied">
              <BellOff aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
              {t('push.denied')}
            </p>
            <button
              type="button"
              onClick={close}
              className={`mt-5 flex min-h-12 w-full items-center justify-center rounded-2xl bg-white/10 px-6 text-base font-bold text-white hover:bg-white/15 cursor-pointer touch-manipulation ${FOCUS_RING}`}
            >
              {t('push.close')}
            </button>
          </>
        ) : (
          <>
            {outcome === 'error' && (
              <p role="alert" className="mt-4 text-center text-sm font-semibold text-rose-300" data-testid="push-prompt-error">
                {t('push.error')}
              </p>
            )}
            <button
              type="button"
              onClick={activate}
              disabled={outcome === 'working'}
              className={`mt-6 flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl ${BRAND_GRADIENT} px-6 text-lg font-bold text-white shadow-lg shadow-[#FE2B72]/30 active:scale-[0.98] touch-manipulation cursor-pointer disabled:opacity-70 ${FOCUS_RING}`}
              data-testid="push-prompt-enable"
            >
              {outcome === 'working' ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Bell aria-hidden="true" className="h-5 w-5" />}
              {t('push.promptButton')}
            </button>
            <button
              type="button"
              onClick={close}
              className={`mt-2 flex min-h-12 w-full items-center justify-center rounded-2xl px-6 text-base font-semibold text-white/70 hover:text-white cursor-pointer touch-manipulation ${FOCUS_RING}`}
              data-testid="push-prompt-later"
            >
              {t('push.later')}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
