'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Fraunces } from 'next/font/google'
import { useI18n } from '@/components/i18n/I18nProvider'
import { createClient } from '@/lib/supabase/client'
import { useCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { VERIFICATION_APPROVED_EVENT } from '@/lib/verification'
import type { WelcomeBonus } from '@/types/database'

// Police du titre : chargée seulement quand la fenêtre s'affiche (pas de préchargement pour tout le monde)
const titleFont = Fraunces({ subsets: ['latin', 'latin-ext'], weight: '600', display: 'swap', preload: false })

/** Fenêtre déjà fermée sur cet appareil (si l'enregistrement « vue » a échoué, on ne la remontre pas ici) */
const seenKey = (userId: string) => `karea_welcome_bonus_seen:${userId}`
const OPEN_DELAY_MS = 1200
const RETRY_DELAY_MS = 4000
// Le compteur démarre quand le cadeau s'ouvre
const COUNT_DELAY_MS = 1000
const COUNT_DURATION_MS = 1500
// Le serveur a 30 s pour contrôler le visage (Face++)
const CHECK_TIMEOUT_MS = 35_000

// Quelques confettis discrets, toujours les mêmes (position finale, rotation, couleur, délai)
const CONFETTI: { x: number; y: number; r: number; color: string; delay: number; round?: boolean }[] = [
  { x: -86, y: -54, r: -38, color: '#F6C96B', delay: 0 },
  { x: -58, y: -88, r: 24, color: '#FE2B72', delay: 40, round: true },
  { x: -24, y: -104, r: -12, color: '#FFE7B0', delay: 90 },
  { x: 12, y: -112, r: 46, color: '#FD6C5D', delay: 20 },
  { x: 44, y: -96, r: -30, color: '#F6C96B', delay: 70, round: true },
  { x: 76, y: -70, r: 18, color: '#FE2B72', delay: 10 },
  { x: 94, y: -36, r: -52, color: '#FFE7B0', delay: 110, round: true },
  { x: -100, y: -22, r: 34, color: '#FD6C5D', delay: 60 },
  { x: -40, y: -70, r: 60, color: '#E9B04F', delay: 130, round: true },
  { x: 30, y: -66, r: -64, color: '#E9B04F', delay: 150 },
]

const noopSubscribe = () => () => {}
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function wasSeenHere(userId: string): boolean {
  try {
    return localStorage.getItem(seenKey(userId)) !== null
  } catch {
    return false
  }
}

function markSeenHere(userId: string) {
  try {
    localStorage.setItem(seenKey(userId), new Date().toISOString())
  } catch {
    // Stockage bloqué : la base garde de toute façon « vue »
  }
}

/**
 * Bonus en attente : le serveur contrôle le visage (liste privée Face++) puis renvoie le bonus.
 * undefined si le serveur ne répond pas (nouvel essai plus tard).
 */
async function requestWelcomeBonusCheck(): Promise<WelcomeBonus | null | undefined> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)
  try {
    const response = await fetch('/api/welcome-bonus', { method: 'POST', cache: 'no-store', signal: controller.signal })
    if (!response.ok) return undefined
    const { bonus } = (await response.json()) as { bonus?: WelcomeBonus | null }
    return bonus ?? null
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/** Compteur qui monte de 0 jusqu'au nombre de crédits (direct si l'appareil réduit les animations) */
function useCountUp(target: number, active: boolean, reduced: boolean): number {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (!active || reduced) return
    let frame = 0
    let start: number | null = null
    const step = (now: number) => {
      if (start === null) start = now
      const progress = Math.min(1, (now - start) / COUNT_DURATION_MS)
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))))
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    const timer = setTimeout(() => {
      frame = requestAnimationFrame(step)
    }, COUNT_DELAY_MS)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [target, active, reduced])
  return reduced ? target : value
}

/** Cadeau dessiné (pas d'emoji) : le couvercle se soulève, une lueur dorée apparaît derrière */
function GiftIllustration() {
  return (
    <div aria-hidden="true" className="karea-welcome-gift relative mx-auto h-[132px] w-[168px]">
      <span className="karea-welcome-rays absolute left-1/2 top-[46%] h-[210px] w-[210px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
      <span className="karea-welcome-glow absolute left-1/2 top-[50%] h-[150px] w-[150px] -translate-x-1/2 -translate-y-1/2 rounded-full" />
      <span className="absolute left-1/2 top-[52%] h-0 w-0">
        {CONFETTI.map((piece, index) => (
          <span
            key={index}
            className={`karea-welcome-confetti absolute ${piece.round ? 'h-[6px] w-[6px] rounded-full' : 'h-[9px] w-[4px] rounded-[2px]'}`}
            style={
              {
                backgroundColor: piece.color,
                '--wb-x': `${piece.x}px`,
                '--wb-y': `${piece.y}px`,
                '--wb-r': `${piece.r}deg`,
                '--wb-delay': `${piece.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
      </span>
      <svg viewBox="0 0 168 132" className="karea-welcome-box relative h-full w-full overflow-visible">
        <defs>
          <linearGradient id="karea-wb-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FF4A86" />
            <stop offset="1" stopColor="#E8335E" />
          </linearGradient>
          <linearGradient id="karea-wb-lid" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FF6A97" />
            <stop offset="1" stopColor="#FD6C5D" />
          </linearGradient>
          <linearGradient id="karea-wb-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FFE9B5" />
            <stop offset="0.5" stopColor="#F4C35E" />
            <stop offset="1" stopColor="#D99A2B" />
          </linearGradient>
          <radialGradient id="karea-wb-light" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#FFF4D6" stopOpacity="0.95" />
            <stop offset="1" stopColor="#FFD27A" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Lumière qui sort de la boîte ouverte */}
        <ellipse className="karea-welcome-opening" cx="84" cy="70" rx="50" ry="16" fill="url(#karea-wb-light)" />

        {/* Boîte */}
        <rect x="40" y="70" width="88" height="56" rx="10" fill="url(#karea-wb-body)" />
        <rect x="40" y="70" width="88" height="10" rx="5" fill="#000" opacity="0.12" />
        <rect x="76" y="70" width="16" height="56" fill="url(#karea-wb-gold)" />
        <rect x="46" y="84" width="4" height="34" rx="2" fill="#fff" opacity="0.18" />

        {/* Couvercle et nœud : se soulèvent */}
        <g className="karea-welcome-lid">
          <rect x="32" y="52" width="104" height="20" rx="8" fill="url(#karea-wb-lid)" />
          <rect x="76" y="52" width="16" height="20" fill="url(#karea-wb-gold)" />
          <rect x="38" y="55" width="40" height="3" rx="1.5" fill="#fff" opacity="0.28" />
          <path d="M84 52 C 70 30, 50 34, 58 47 C 63 54, 76 54, 84 52 Z" fill="url(#karea-wb-gold)" />
          <path d="M84 52 C 98 30, 118 34, 110 47 C 105 54, 92 54, 84 52 Z" fill="url(#karea-wb-gold)" />
          <path d="M84 52 C 74 40, 63 40, 64 46" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="84" cy="51" r="5.5" fill="#E7AE45" />
        </g>

        {/* Petites étoiles dorées */}
        <path className="karea-welcome-sparkle" style={{ '--wb-delay': '1150ms' } as CSSProperties} d="M24 40 l2.2 5.8 5.8 2.2 -5.8 2.2 -2.2 5.8 -2.2 -5.8 -5.8 -2.2 5.8 -2.2 z" fill="#F4C35E" />
        <path className="karea-welcome-sparkle" style={{ '--wb-delay': '1350ms' } as CSSProperties} d="M146 26 l1.6 4.2 4.2 1.6 -4.2 1.6 -1.6 4.2 -1.6 -4.2 -4.2 -1.6 4.2 -1.6 z" fill="#FFE2A0" />
        <path className="karea-welcome-sparkle" style={{ '--wb-delay': '1550ms' } as CSSProperties} d="M150 84 l1.3 3.4 3.4 1.3 -3.4 1.3 -1.3 3.4 -1.3 -3.4 -3.4 -1.3 3.4 -1.3 z" fill="#F4C35E" />
      </svg>
    </div>
  )
}

/**
 * Femmes : fenêtre de bienvenue, une seule fois, quand le bonus de bienvenue a été versé
 * (« Bienvenue sur Karea ! Cadeau : vous avez reçu X crédits pour votre arrivée. »).
 * Bonus en attente : demande au serveur le contrôle du visage (/api/welcome-bonus), qui le verse ou le bloque.
 * X vient de la base (get_my_welcome_bonus), jamais de dollars. « Merci ! » la ferme pour toujours
 * (mark_my_welcome_bonus_seen). Attend qu'aucune autre fenêtre ni aucun appel ne soit à l'écran.
 */
export function WelcomeBonusPrompt({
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
  const reduced = useSyncExternalStore(noopSubscribe, prefersReducedMotion, () => false)
  const [tokens, setTokens] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const thanksRef = useRef<HTMLButtonElement>(null)

  // Bonus versé et pas encore vu ? En attente : contrôle du visage par le serveur.
  // À l'ouverture de l'appli, dès que le visage est validé, et au retour sur l'appli tant qu'il est en attente.
  useEffect(() => {
    if (!ready || !userId || gender !== 'female' || wasSeenHere(userId)) return
    let cancelled = false
    let busy = false
    let again = false
    let pending = false

    const apply = (bonus: WelcomeBonus | null) => {
      if (cancelled) return
      pending = bonus?.status === 'pending'
      if (bonus?.status === 'granted' && !bonus.seen && Number(bonus.tokens) > 0) setTokens(Number(bonus.tokens))
    }

    const check = async () => {
      if (cancelled) return
      if (busy) {
        again = true
        return
      }
      busy = true
      try {
        const { data, error } = await supabase.rpc('get_my_welcome_bonus')
        if (error) {
          console.warn('[bonus de bienvenue] Lecture impossible :', error.message)
          return
        }
        apply(data)
        if (data?.status === 'pending' && !cancelled) {
          const checked = await requestWelcomeBonusCheck()
          if (checked !== undefined) apply(checked)
        }
      } finally {
        busy = false
        if (again) {
          again = false
          void check()
        }
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible' && pending) void check()
    }

    void check()
    window.addEventListener(VERIFICATION_APPROVED_EVENT, check)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.removeEventListener(VERIFICATION_APPROVED_EVENT, check)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready, userId, gender, supabase])

  // Ouverture : quand rien d'autre n'est affiché
  useEffect(() => {
    if (tokens === null || open || suspended) return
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
  }, [tokens, open, suspended])

  const thank = useCallback(() => {
    if (!userId) return
    markSeenHere(userId)
    setOpen(false)
    setTokens(null)
    supabase.rpc('mark_my_welcome_bonus_seen').then(({ error }) => {
      if (error) console.warn('[bonus de bienvenue] « Vue » non enregistrée :', error.message)
    })
  }, [supabase, userId])

  const visible = open && !suspended && tokens !== null

  useEffect(() => {
    if (!visible) return
    thanksRef.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') thank()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, thank])

  const shown = useCountUp(tokens ?? 0, visible, reduced)

  if (!visible || tokens === null) return null

  const format = (n: number) => new Intl.NumberFormat(locale).format(n)
  const finalAmount = format(tokens)

  return createPortal(
    <div
      lang={locale}
      dir={dir}
      className="karea-welcome-backdrop fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto px-5 py-[max(1.5rem,env(safe-area-inset-top))]"
      data-testid="welcome-bonus-prompt"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-bonus-title"
        aria-describedby="welcome-bonus-text"
        className="karea-welcome-card relative w-full max-w-[380px] overflow-hidden rounded-[32px] px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7 text-center"
      >
        <span aria-hidden="true" className="karea-welcome-sheen pointer-events-none absolute inset-x-0 top-0 h-48" />

        <GiftIllustration />

        <h2 id="welcome-bonus-title" className={`${titleFont.className} karea-welcome-title karea-welcome-step mt-4 text-balance text-[1.9rem] leading-[1.15]`} style={{ '--wb-delay': '380ms' } as CSSProperties}>
          {t('welcome.title')}
        </h2>

        {/* Texte lu par les lecteurs d'écran (le compteur animé est caché) */}
        <p id="welcome-bonus-text" className="sr-only">
          {t.rich('welcome.gift', { n: () => finalAmount, u: (chunk) => chunk }, { count: finalAmount })}
        </p>

        <p aria-hidden="true" className="karea-welcome-text karea-welcome-step mt-3 text-base leading-relaxed" style={{ '--wb-delay': '520ms' } as CSSProperties}>
          {t.rich(
            'welcome.gift',
            {
              n: () => (
                <span className="my-1.5 grid place-items-center" data-testid="welcome-bonus-amount" data-amount={tokens}>
                  <span className="karea-welcome-amount invisible col-start-1 row-start-1 text-[3.6rem] font-extrabold leading-none tabular-nums">{finalAmount}</span>
                  <span className="karea-welcome-amount col-start-1 row-start-1 text-[3.6rem] font-extrabold leading-none tabular-nums">{format(shown)}</span>
                </span>
              ),
              u: (chunk) => <span className="karea-welcome-unit font-semibold">{chunk}</span>,
            },
            { count: finalAmount }
          )}
        </p>

        <button
          ref={thanksRef}
          type="button"
          onClick={thank}
          className="karea-welcome-thanks karea-welcome-step mt-7 flex min-h-14 w-full items-center justify-center rounded-full px-6 text-lg font-bold text-white touch-manipulation cursor-pointer focus-visible:outline-none"
          style={{ '--wb-delay': '700ms' } as CSSProperties}
          data-testid="welcome-bonus-thanks"
        >
          {t('welcome.thanks')}
        </button>
      </div>
    </div>,
    document.body
  )
}
