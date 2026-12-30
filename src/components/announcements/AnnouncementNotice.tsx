'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { createClient } from '@/lib/supabase/client'
import { useCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { loadMyAnnouncement, markAnnouncementSeen, pickAnnouncementText } from '@/lib/announcements'
import type { Direction, Locale } from '@/lib/i18n/config'
import type { MyAnnouncement } from '@/types/database'

// Plus tard que le bonus de bienvenue et la Charte (1200 ms) : ces fenêtres passent en premier
const OPEN_DELAY_MS = 1500
// Une autre fenêtre est ouverte : on réessaie un peu plus tard
const RETRY_DELAY_MS = 1500
// Retour sur l'appli : la base est relue au plus une fois par période
const RECHECK_MS = 30_000
const SEEN_KEY = (userId: string, id: string) => `karea_announcement_seen:${userId}:${id}`

function seenHere(userId: string, id: string): boolean {
  try {
    return localStorage.getItem(SEEN_KEY(userId, id)) === '1'
  } catch {
    return false
  }
}

function markSeenHere(userId: string, id: string) {
  try {
    localStorage.setItem(SEEN_KEY(userId, id), '1')
  } catch {
    // Stockage indisponible : la base garde quand même l'annonce comme vue
  }
}

/** Carte de l'annonce (aussi utilisée pour l'aperçu dans Admin › Annonces) */
export function AnnouncementCard({
  header,
  signature,
  okLabel,
  text,
  textLocale,
  textDir,
  titleId,
  textId,
  okRef,
  onOk,
  dialog = false,
}: {
  header: string
  signature: string
  okLabel: string
  text: string
  textLocale: Locale
  textDir: Direction
  titleId?: string
  textId?: string
  okRef?: Ref<HTMLButtonElement>
  onOk?: () => void
  /** Vraie fenêtre (pas l'aperçu de l'Admin) : rôle « dialog » pour les lecteurs d'écran */
  dialog?: boolean
}) {
  return (
    <div
      role={dialog ? 'dialog' : undefined}
      aria-modal={dialog ? true : undefined}
      aria-labelledby={dialog ? titleId : undefined}
      aria-describedby={dialog ? textId : undefined}
      className="w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#14101F] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6 text-white shadow-2xl sm:rounded-3xl">
      <div className="flex items-center gap-3">
        <Image src="/karea-icon.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-2xl" />
        <h2 id={titleId} className="text-base font-extrabold leading-snug" data-testid="announcement-header">
          {header}
        </h2>
      </div>
      <p
        id={textId}
        lang={textLocale}
        dir={textDir}
        className="mt-4 max-h-[50vh] overflow-y-auto whitespace-pre-line break-words text-[15px] leading-relaxed text-white/85"
        data-testid="announcement-text"
      >
        {text}
      </p>
      <p className="mt-3 text-end text-sm font-semibold text-white/60" data-testid="announcement-signature">
        {signature}
      </p>
      <button
        ref={okRef}
        type="button"
        onClick={onOk}
        className={`mt-5 flex min-h-14 w-full items-center justify-center rounded-2xl ${BRAND_GRADIENT} px-6 text-lg font-bold text-white shadow-lg shadow-[#FE2B72]/30 active:scale-[0.98] touch-manipulation cursor-pointer ${FOCUS_RING}`}
        data-testid="announcement-ok"
      >
        {okLabel}
      </button>
    </div>
  )
}

/**
 * Annonce de l'équipe Karea (Admin › Annonces) : une fenêtre, une seule fois par compte, à l'ouverture de l'appli
 * ou au retour sur l'appli. « J'ai compris », Échap ou le fond la ferment pour de bon (mark_my_announcement_seen,
 * valable sur tous les appareils). La base décide qui la voit (get_my_announcement : le bon public, un compte créé
 * avant l'envoi, pas encore vue). Texte dans la langue de l'appli, sinon en français.
 * Elle attend qu'aucun appel ni aucune autre fenêtre ne soit à l'écran, et s'efface si une autre s'ouvre.
 */
export function AnnouncementNotice({ userId, ready, suspended: suspendedByShell }: { userId: string | null; ready: boolean; suspended: boolean }) {
  const { t, locale, dir } = useI18n()
  const callOnScreen = useCallOnScreen()
  const suspended = suspendedByShell || callOnScreen
  const supabase = useMemo(() => createClient(), [])
  // L'annonce garde le compte auquel elle appartient : un autre compte sur ce téléphone ne la voit jamais
  const [pending, setPending] = useState<{ userId: string; item: MyAnnouncement } | null>(null)
  const announcement = pending && pending.userId === userId ? pending.item : null
  // Annonce dont la fenêtre est ouverte (null : fermée ou en attente de son tour)
  const [openId, setOpenId] = useState<string | null>(null)
  const open = !!announcement && openId === announcement.id
  const okRef = useRef<HTMLButtonElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const lastCheckRef = useRef(0)
  const id = useId()

  /** Prochaine annonce de la base, sauf si elle a déjà été fermée sur ce téléphone */
  const fetchNext = useCallback(async (): Promise<MyAnnouncement | null> => {
    if (!userId) return null
    lastCheckRef.current = Date.now()
    const next = await loadMyAnnouncement(supabase)
    // Déjà fermée sur ce téléphone mais « vue » pas encore enregistrée (réseau) : on la renvoie sans la remontrer
    if (next && seenHere(userId, next.id)) {
      void markAnnouncementSeen(supabase, next.id)
      return null
    }
    return next
  }, [supabase, userId])

  // À l'ouverture de l'appli (inscription terminée), puis au retour sur l'appli
  useEffect(() => {
    if (!ready || !userId) return
    let cancelled = false
    const run = () =>
      void fetchNext().then((next) => {
        if (!cancelled) setPending(next ? { userId, item: next } : null)
      })
    run()
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheckRef.current > RECHECK_MS) run()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready, userId, fetchNext])

  // Ouverture : quand rien d'autre n'est affiché
  useEffect(() => {
    if (!announcement || open || suspended) return
    const targetId = announcement.id
    let timer: ReturnType<typeof setTimeout>
    const tryOpen = () => {
      if (document.querySelector('[aria-modal="true"]')) {
        timer = setTimeout(tryOpen, RETRY_DELAY_MS)
        return
      }
      setOpenId(targetId)
    }
    timer = setTimeout(tryOpen, OPEN_DELAY_MS)
    return () => clearTimeout(timer)
  }, [announcement, open, suspended])

  const close = useCallback(() => {
    if (!userId || !announcement) return
    const seenId = announcement.id
    markSeenHere(userId, seenId)
    setOpenId(null)
    setPending(null)
    // Une autre annonce attend peut-être : la base la donne après celle-ci
    void markAnnouncementSeen(supabase, seenId)
      .then((saved) => (saved ? fetchNext() : null))
      .then((next) => {
        if (next) setPending({ userId, item: next })
      })
  }, [supabase, userId, announcement, fetchNext])

  const picked = announcement ? pickAnnouncementText(announcement.body, locale) : null
  const visible = open && !!picked && !suspended

  // Une autre fenêtre s'ouvre en même temps : celle-ci s'efface et attend son tour
  useEffect(() => {
    if (!visible) return
    const yieldIfOther = () => {
      const others = [...document.querySelectorAll('[aria-modal="true"]')].filter((el) => !containerRef.current?.contains(el))
      if (others.length > 0) setOpenId(null)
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

  if (!visible || !picked) return null

  return createPortal(
    <div
      ref={containerRef}
      lang={locale}
      dir={dir}
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      data-testid="announcement-notice"
      data-announcement-id={announcement?.id}
    >
      <AnnouncementCard
        dialog
        header={t('announcement.header')}
        signature={t('announcement.signature')}
        okLabel={t('announcement.ok')}
        text={picked.text}
        textLocale={picked.locale}
        textDir={picked.dir}
        titleId={`${id}-title`}
        textId={`${id}-text`}
        okRef={okRef}
        onOk={close}
      />
    </div>,
    document.body
  )
}
