'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Coins, Crown, Loader2, Lock, Video, VideoOff, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { femaleLevelErrorKey } from '@/lib/femaleLevels'
import type { MessageKey } from '@/lib/i18n/translate'
import type { FemaleLevelInfo } from '@/types/database'

/**
 * Paramètres du chat (femmes) : prix par minute choisi parmi les prix des niveaux atteints,
 * interrupteur des appels vidéo et tableau des prix par niveau.
 * Le serveur vérifie chaque choix (set_my_call_price, set_my_video_calls) : la page n'invente aucun prix.
 */
export default function ChatSettingsPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [info, setInfo] = useState<FemaleLevelInfo | null>(null)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  // Enregistrement en cours : un prix (sa valeur) ou l'interrupteur
  const [savingPrice, setSavingPrice] = useState<number | null>(null)
  const [savingVideo, setSavingVideo] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) {
          router.push('/login')
          return
        }
        const { data: p } = await supabase.from('profiles').select('id, gender').eq('id', user.id).maybeSingle<{ id: string; gender: string | null }>()
        if (!p?.gender) {
          router.push('/onboarding')
          return
        }
        // Le prix et les appels vidéo se règlent seulement côté femmes
        if (p.gender !== 'female') {
          router.push('/profile')
          return
        }
        const { data, error } = await supabase.rpc('get_my_female_level')
        if (!isMounted) return
        if (error || !data) {
          console.error('[paramètres du chat] Chargement impossible :', error)
          setErrorKey(femaleLevelErrorKey(error))
          return
        }
        setInfo(data)
        setErrorKey(null)
      } catch (err) {
        console.error('[paramètres du chat] Chargement impossible :', err)
        if (isMounted) setErrorKey('level.errorGeneric')
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase, attempt])

  useEffect(() => {
    if (!toastMessage) return
    const timer = setTimeout(() => setToastMessage(null), 4000)
    return () => clearTimeout(timer)
  }, [toastMessage])

  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)

  const retry = () => {
    setIsLoading(true)
    setErrorKey(null)
    setAttempt((n) => n + 1)
  }

  const choosePrice = async (price: number) => {
    if (!info || savingPrice !== null || price === info.price_per_minute) return
    setSavingPrice(price)
    try {
      const { data, error } = await supabase.rpc('set_my_call_price', { p_price: price })
      if (error || !data) {
        console.error('[paramètres du chat] Prix refusé :', error)
        setToastMessage(t(femaleLevelErrorKey(error)))
        return
      }
      setInfo(data)
      setToastMessage(t('level.priceSaved', { price: formatNumber(data.price_per_minute) }))
    } catch (err) {
      console.error('[paramètres du chat] Prix non enregistré :', err)
      setToastMessage(t('level.errorGeneric'))
    } finally {
      setSavingPrice(null)
    }
  }

  const toggleVideo = async () => {
    if (!info || savingVideo) return
    const enabled = !info.accepts_video_calls
    setSavingVideo(true)
    try {
      const { data, error } = await supabase.rpc('set_my_video_calls', { p_enabled: enabled })
      if (error || !data) {
        console.error('[paramètres du chat] Interrupteur refusé :', error)
        setToastMessage(t(femaleLevelErrorKey(error)))
        return
      }
      setInfo(data)
      setToastMessage(t(data.accepts_video_calls ? 'level.videoSavedOn' : 'level.videoSavedOff'))
    } catch (err) {
      console.error('[paramètres du chat] Interrupteur non enregistré :', err)
      setToastMessage(t('level.errorGeneric'))
    } finally {
      setSavingVideo(false)
    }
  }

  const header = (
    <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => router.push('/profile')}
        aria-label={t('me.back')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
        data-testid="chat-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('level.chatTitle')}</h1>
    </header>
  )

  const shell = 'min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]'

  if (isLoading && !info) {
    return (
      <div lang={locale} dir={dir} role="status" className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  if (!info) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="chat-error">
          <p className="text-base font-semibold">{t('level.loadError')}</p>
          <p className="mt-1 text-sm text-[var(--app-text-muted)]">{t(errorKey ?? 'level.errorGeneric')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="chat-retry"
          >
            {t('level.retry')}
          </button>
        </div>
      </main>
    )
  }

  // Niveau qui débloque chaque prix (pour l'étiquette sous chaque choix)
  const levelOfPrice = new Map(info.levels.map((l) => [l.max_price_per_minute, l.level]))
  const videoOn = info.accepts_video_calls

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      {/* Prix par minute */}
      <section className="px-4 pt-2" aria-labelledby="chat-price-title" data-testid="chat-price">
        <div className={`rounded-3xl ${BRAND_GRADIENT} p-5 text-white shadow-lg shadow-[#FE2B72]/25`}>
          <h2 id="chat-price-title" className="flex items-center gap-2 text-base font-semibold text-white/90">
            <Coins aria-hidden="true" className="h-5 w-5" />
            {t('level.priceTitle')}
          </h2>
          <p className="mt-1 text-4xl font-black tracking-tight" data-testid="chat-price-current" data-price={info.price_per_minute}>
            {t('level.priceValue', { price: formatNumber(info.price_per_minute) })}
          </p>
          <p className="mt-2 text-sm font-medium text-white/90" data-testid="chat-price-max">
            {t('level.priceMax', { level: info.level, price: formatNumber(info.max_price_per_minute) })}
          </p>
        </div>

        <p className="mt-4 px-1 text-base text-[var(--app-text-secondary)]">{t('level.priceHint')}</p>

        <div role="radiogroup" aria-labelledby="chat-price-title" className="mt-3 grid grid-cols-2 gap-3" data-testid="chat-price-options">
          {info.allowed_prices.map((price) => {
            const selected = price === info.price_per_minute
            const isSaving = savingPrice === price
            const unlockLevel = levelOfPrice.get(price)
            return (
              <button
                key={price}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={savingPrice !== null}
                onClick={() => void choosePrice(price)}
                className={`relative flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 px-3 py-2 text-center cursor-pointer touch-manipulation transition-colors disabled:cursor-wait ${
                  selected
                    ? 'border-[#FE2B72] bg-[#FE2B72]/10 text-[var(--app-text-primary)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-[var(--app-text-primary)] active:bg-[var(--app-surface-hover)]'
                }`}
                data-testid={`chat-price-option-${price}`}
              >
                {selected && (
                  <span className="absolute -end-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#FE2B72] text-white shadow ring-2 ring-[var(--app-surface)]">
                    <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                )}
                <span className="flex items-center gap-1.5 text-lg font-bold">
                  {isSaving && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                  {t('level.priceValue', { price: formatNumber(price) })}
                </span>
                {unlockLevel !== undefined && <span className="text-xs text-[var(--app-text-muted)]">{t('level.levelN', { level: unlockLevel })}</span>}
              </button>
            )
          })}
        </div>

        <p className="mt-3 px-1 text-sm text-[var(--app-text-muted)]">{t('level.priceDirect')}</p>
      </section>

      {/* Interrupteur des appels vidéo */}
      <section className="mt-6 px-4" aria-labelledby="chat-video-title" data-testid="chat-video">
        <h2 id="chat-video-title" className="mb-2 px-1 text-base font-bold">
          {t('level.videoTitle')}
        </h2>
        <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4">
          <div className="flex items-center gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${videoOn ? 'bg-emerald-500/15 text-emerald-600' : 'bg-[var(--app-border-subtle)] text-[var(--app-text-muted)]'}`}>
              {videoOn ? <Video aria-hidden="true" className="h-5 w-5" /> : <VideoOff aria-hidden="true" className="h-5 w-5" />}
            </span>
            <span id="chat-video-label" className="min-w-0 flex-1 text-lg font-medium">
              {t('level.videoSwitch')}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={videoOn}
              aria-labelledby="chat-video-label"
              disabled={savingVideo}
              onClick={() => void toggleVideo()}
              className="flex h-12 w-16 shrink-0 items-center justify-center rounded-full cursor-pointer touch-manipulation disabled:cursor-wait disabled:opacity-70"
              data-testid="chat-video-switch"
            >
              {/* Zone de toucher de 48 px ; le rail visible fait 32 px */}
              <span aria-hidden="true" className={`flex h-8 w-14 items-center rounded-full p-1 transition-colors ${videoOn ? 'bg-emerald-500' : 'bg-[var(--app-border)]'}`}>
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-transform ${videoOn ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'}`}
                >
                  {savingVideo && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-text-muted)]" />}
                </span>
              </span>
            </button>
          </div>
          <p className={`mt-2 text-sm ${videoOn ? 'text-[var(--app-text-muted)]' : 'font-semibold text-amber-600'}`} data-testid="chat-video-status">
            {t(videoOn ? 'level.videoOn' : 'level.videoOff')}
          </p>
        </div>
      </section>

      {/* Tableau des prix par niveau */}
      <section className="mt-6 px-4" aria-labelledby="chat-table-title" data-testid="chat-table">
        <h2 id="chat-table-title" className="mb-2 px-1 text-base font-bold">
          {t('level.tableTitle')}
        </h2>
        <div className="overflow-hidden rounded-2xl bg-[var(--app-surface-subtle)]">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="text-xs text-[var(--app-text-muted)]">
                <th scope="col" className="px-4 py-2.5 text-start font-semibold">{t('level.tableLevel')}</th>
                <th scope="col" className="px-2 py-2.5 text-end font-semibold">{t('level.tableCredits')}</th>
                <th scope="col" className="px-4 py-2.5 text-end font-semibold">{t('level.tablePrice')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--app-border-subtle)]">
              {info.levels.map((lvl) => {
                const state = lvl.level === info.level ? 'current' : lvl.level < info.level ? 'reached' : 'locked'
                return (
                  <tr
                    key={lvl.level}
                    className={state === 'current' ? 'bg-[#FE2B72]/10 font-bold' : state === 'locked' ? 'text-[var(--app-text-muted)]' : ''}
                    data-testid={`chat-table-row-${lvl.level}`}
                    data-state={state}
                    aria-current={state === 'current' ? 'true' : undefined}
                  >
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2">
                        {state === 'current' ? (
                          <Crown aria-hidden="true" className="h-4 w-4 text-[#FE2B72]" />
                        ) : state === 'reached' ? (
                          <Check aria-hidden="true" className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Lock aria-hidden="true" className="h-4 w-4" />
                        )}
                        {t('level.levelN', { level: lvl.level })}
                        <span className="sr-only">
                          {' '}
                          ({t(state === 'current' ? 'level.tagCurrent' : state === 'reached' ? 'level.tagReached' : 'level.tagLocked')})
                        </span>
                      </span>
                    </td>
                    <td className="px-2 py-3 text-end tabular-nums">{formatNumber(lvl.min_weekly_credits)}</td>
                    <td className="px-4 py-3 text-end tabular-nums">{t('level.priceValue', { price: formatNumber(lvl.max_price_per_minute) })}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-6 px-4">
        <button
          type="button"
          onClick={() => router.push('/niveau')}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--app-border)] px-4 text-base font-semibold text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
          data-testid="chat-see-level"
        >
          <Crown aria-hidden="true" className="h-5 w-5 text-[#FE2B72]" />
          {t('level.seeLevel')}
        </button>
      </div>

      {toastMessage && (
        <div className="fixed inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="chat-toast">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 ps-4 text-base text-[var(--app-text-primary)] shadow-2xl">
            <span className="font-medium [overflow-wrap:anywhere]">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t('me.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
