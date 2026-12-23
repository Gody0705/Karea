'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { ChevronRight, HeartHandshake } from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { createClient } from '@/lib/supabase/client'
import { useCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { loadMyCreatorCharter, markCreatorCharterNoticeSeen } from '@/lib/legal/creatorCharter'
import { CREATOR_CHARTER_VERSION, LEGAL_PATHS } from '@/content/legal/constants'

const OPEN_DELAY_MS = 1200
// Une autre fenêtre est ouverte (bonus de bienvenue, notifications…) : on réessaie un peu plus tard
const RETRY_DELAY_MS = 1500
const SEEN_KEY = (userId: string) => `karea_charter_notice_seen:${userId}:${CREATOR_CHARTER_VERSION}`

function seenHere(userId: string): boolean {
  try {
    return localStorage.getItem(SEEN_KEY(userId)) === '1'
  } catch {
    return false
  }
}

function markSeenHere(userId: string) {
  try {
    localStorage.setItem(SEEN_KEY(userId), '1')
  } catch {
    // Stockage indisponible : la base garde quand même la fenêtre comme vue
  }
}

/**
 * Femmes déjà inscrites : petite fenêtre d'information « Nos règles évoluent : découvrez la Charte des créatrices »,
 * une seule fois par compte. Elle ne bloque rien : « J'ai compris », Échap, le fond ou « Lire la Charte » la ferment
 * pour de bon (mark_my_creator_charter_notice_seen). La base décide qui la voit (get_my_creator_charter : notice).
 * Elle attend qu'aucun appel ni aucune autre fenêtre ne soit à l'écran.
 */
export function CreatorCharterNotice({
  userId,
  gender,
  ready,
  suspended: suspendedByShell,
}: {
  userId: string | null
  gender: string | null | undefined
  ready: boolean
  suspended: boolean
}) {
  const { t, locale, dir } = useI18n()
  const callOnScreen = useCallOnScreen()
  const suspended = suspendedByShell || callOnScreen
  const supabase = useMemo(() => createClient(), [])
  const [pending, setPending] = useState(false)
  const [open, setOpen] = useState(false)
  const okRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const id = useId()

  // La base dit si la fenêtre est à montrer (déjà inscrite, pas encore vue)
  useEffect(() => {
    if (!ready || !userId || gender !== 'female' || seenHere(userId)) return
    let cancelled = false
    void loadMyCreatorCharter(supabase).then((status) => {
      if (!cancelled && status?.notice) setPending(true)
    })
    return () => {
      cancelled = true
    }
  }, [ready, userId, gender, supabase])

  // Ouverture : quand rien d'autre n'est affiché
  useEffect(() => {
    if (!pending || open || suspended) return
    let timer: ReturnType<typeof setTimeout>
    const tryOpen = () => {
      if (document.querySelector('[aria-modal="true"]')) {
        timer = setTimeout(tryOpen, RETRY_DELAY_MS)
        return
      }
      setOpen(true)
    }
    timer = setTimeout(tryOpen, OPEN_DELAY_MS)
    return () => clearTimeout(timer)
  }, [pending, open, suspended])

  const close = useCallback(() => {
    if (!userId) return
    markSeenHere(userId)
    setOpen(false)
    setPending(false)
    void markCreatorCharterNoticeSeen(supabase)
  }, [supabase, userId])

  const visible = open && pending && !suspended

  // Une autre fenêtre s'ouvre en même temps (bonus de bienvenue, notifications) : celle-ci s'efface et attend
  // son tour, pour qu'il n'y en ait jamais deux à la fois
  useEffect(() => {
    if (!visible) return
    const yieldIfOther = () => {
      const others = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => !containerRef.current?.contains(el))
      if (others.length > 0) setOpen(false)
    }
    const frame = requestAnimationFrame(yieldIfOther)
    const observer = new MutationObserver(yieldIfOther)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    okRef.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, close])

  if (!visible) return null

  return createPortal(
    <div
      ref={containerRef}
      lang={locale}
      dir={dir}
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      data-testid="charter-notice"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        className="w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#14101F] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6 text-white shadow-2xl sm:rounded-3xl"
      >
        <div className="flex flex-col items-center text-center">
          <span aria-hidden="true" className={`flex h-14 w-14 items-center justify-center rounded-full ${BRAND_GRADIENT} shadow-lg shadow-[#FE2B72]/30`}>
            <HeartHandshake className="h-7 w-7 text-white" />
          </span>
          <h2 id={`${id}-title`} className="mt-4 text-lg font-extrabold leading-snug" data-testid="charter-notice-title">
            {t('charter.noticeTitle')}
          </h2>
          <p id={`${id}-text`} className="mt-2 text-[15px] leading-relaxed text-white/75" data-testid="charter-notice-text">
            {t('charter.noticeText')}
          </p>
        </div>

        <Link
          href={LEGAL_PATHS.charter}
          onClick={close}
          className={`mt-5 flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/[0.04] px-4 text-base font-semibold text-white hover:bg-white/[0.08] ${FOCUS_RING}`}
          data-testid="charter-notice-read"
        >
          {t('charter.read')}
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-white/60 rtl:rotate-180" />
        </Link>

        <button
          ref={okRef}
          type="button"
          onClick={close}
          className={`mt-3 flex min-h-14 w-full items-center justify-center rounded-2xl ${BRAND_GRADIENT} px-6 text-lg font-bold text-white shadow-lg shadow-[#FE2B72]/30 active:scale-[0.98] touch-manipulation cursor-pointer ${FOCUS_RING}`}
          data-testid="charter-notice-ok"
        >
          {t('charter.ok')}
        </button>
      </div>
    </div>,
    document.body
  )
}
