'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Crown, Info, Loader2, Lock, MessageCircleMore, TrendingUp } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { femaleLevelErrorKey, formatWeekRange, shiftIsoDate } from '@/lib/femaleLevels'
import type { MessageKey } from '@/lib/i18n/translate'
import type { FemaleLevelInfo } from '@/types/database'

/**
 * Page Niveau (femmes) : niveau actuel, progression vers le niveau suivant, gains de cette semaine
 * et de la semaine dernière, liste des niveaux et prix qu'ils débloquent.
 * Tout est calculé par le serveur (get_my_female_level) : la page ne fait qu'afficher.
 */
export default function LevelPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [info, setInfo] = useState<FemaleLevelInfo | null>(null)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // Nouvel essai après une erreur : relance le chargement
  const [attempt, setAttempt] = useState(0)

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
        // Les niveaux sont réservés aux femmes
        if (p.gender !== 'female') {
          router.push('/profile')
          return
        }
        const { data, error } = await supabase.rpc('get_my_female_level')
        if (!isMounted) return
        if (error || !data) {
          console.error('[niveau] Chargement impossible :', error)
          setErrorKey(femaleLevelErrorKey(error))
          return
        }
        setInfo(data)
        setErrorKey(null)
      } catch (err) {
        console.error('[niveau] Chargement impossible :', err)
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

  const retry = () => {
    setIsLoading(true)
    setErrorKey(null)
    setAttempt((n) => n + 1)
  }

  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)

  const header = (
    <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => router.push('/profile')}
        aria-label={t('me.back')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
        data-testid="level-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('level.title')}</h1>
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
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="level-error">
          <p className="text-base font-semibold">{t('level.loadError')}</p>
          <p className="mt-1 text-sm text-[var(--app-text-muted)]">{t(errorKey ?? 'level.errorGeneric')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="level-retry"
          >
            {t('level.retry')}
          </button>
        </div>
      </main>
    )
  }

  const hasNext = info.next_level !== null && info.next_level_credits !== null
  const progress = Math.max(0, Math.min(100, Number(info.progress_percent ?? 0)))
  const thisWeekRange = formatWeekRange(info.week_start, info.week_end, locale)
  const lastWeekRange = formatWeekRange(shiftIsoDate(info.week_start, -7), shiftIsoDate(info.week_end, -7), locale)

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      {/* Niveau actuel et prix maximum débloqué */}
      <section className="px-4 pt-2">
        <div className={`rounded-3xl ${BRAND_GRADIENT} p-5 text-white shadow-lg shadow-[#FE2B72]/25`} data-testid="level-card">
          <p className="flex items-center gap-2 text-base font-semibold text-white/90">
            <Crown aria-hidden="true" className="h-5 w-5" />
            {t('level.current')}
          </p>
          <p className="mt-1 text-5xl font-black tracking-tight" data-testid="level-current" data-level={info.level}>
            {t('level.levelN', { level: info.level })}
          </p>
          <p className="mt-2 text-base font-semibold text-white/90" data-testid="level-max-price">
            {t('level.maxPrice', { price: formatNumber(info.max_price_per_minute) })}
          </p>
        </div>
      </section>

      {/* Progression vers le niveau suivant */}
      <section className="mt-4 px-4" data-testid="level-progress">
        <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4">
          {hasNext ? (
            <>
              <p className="flex items-center gap-2 text-lg font-bold" data-testid="level-to-next">
                <TrendingUp aria-hidden="true" className="h-5 w-5 shrink-0 text-[#FE2B72]" />
                {t('level.toNext', { count: formatNumber(Number(info.credits_to_next ?? 0)) })}
              </p>
              <div
                className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[var(--app-border-subtle)]"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                aria-label={t('level.progress', { credits: formatNumber(info.this_week_credits), target: formatNumber(Number(info.next_level_credits)) })}
                data-testid="level-progress-bar"
              >
                <div className={`h-full rounded-full ${BRAND_GRADIENT}`} style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-2 text-sm text-[var(--app-text-secondary)]" data-testid="level-progress-label">
                {t('level.progress', { credits: formatNumber(info.this_week_credits), target: formatNumber(Number(info.next_level_credits)) })}
              </p>
              <p className="mt-1 text-sm text-[var(--app-text-muted)]" data-testid="level-next-unlocks">
                {t('level.nextUnlocks', { level: Number(info.next_level), price: formatNumber(Number(info.next_level_max_price)) })}
              </p>
            </>
          ) : (
            <p className="flex items-center gap-2 text-lg font-bold" data-testid="level-top">
              <Crown aria-hidden="true" className="h-5 w-5 shrink-0 text-[#FE2B72]" />
              {t('level.top')}
            </p>
          )}
        </div>
      </section>

      {/* Gains de cette semaine et de la semaine dernière */}
      <section className="mt-4 grid grid-cols-2 gap-3 px-4">
        <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="level-this-week">
          <p className="text-sm font-semibold text-[var(--app-text-secondary)]">{t('level.thisWeek')}</p>
          <p className="mt-1 text-xl font-black tabular-nums" data-testid="level-this-week-credits">
            {t('level.credits', { count: formatNumber(info.this_week_credits) })}
          </p>
          <p className="mt-1 text-xs text-[var(--app-text-muted)]">{thisWeekRange}</p>
        </div>
        <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="level-last-week">
          <p className="text-sm font-semibold text-[var(--app-text-secondary)]">{t('level.lastWeek')}</p>
          <p className="mt-1 text-xl font-black tabular-nums" data-testid="level-last-week-credits">
            {t('level.credits', { count: formatNumber(info.last_week_credits) })}
          </p>
          <p className="mt-1 text-xs text-[var(--app-text-muted)]">{lastWeekRange}</p>
        </div>
      </section>

      {/* Comment ça marche */}
      <section className="mt-6 px-4" aria-labelledby="level-how-title" data-testid="level-how">
        <h2 id="level-how-title" className="mb-2 flex items-center gap-2 px-1 text-base font-bold">
          <Info aria-hidden="true" className="h-5 w-5 text-[var(--app-text-muted)]" />
          {t('level.howTitle')}
        </h2>
        <ul className="space-y-2 rounded-2xl bg-[var(--app-surface-subtle)] p-4 text-base text-[var(--app-text-secondary)]">
          <li className="flex gap-2">
            <span aria-hidden="true">•</span>
            {t('level.howBest')}
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true">•</span>
            {t('level.howWeek')}
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true">•</span>
            {t('level.howDrop')}
          </li>
          {info.floor_level > 0 && (
            <li className="flex gap-2 font-semibold text-[var(--app-text-primary)]" data-testid="level-floor">
              <span aria-hidden="true">•</span>
              {t('level.floorNote', { level: info.floor_level })}
            </li>
          )}
        </ul>
      </section>

      {/* Liste des niveaux et ce que chacun débloque */}
      <section className="mt-6 px-4" aria-labelledby="level-list-title">
        <h2 id="level-list-title" className="mb-2 px-1 text-base font-bold">
          {t('level.listTitle')}
        </h2>
        <ul className="divide-y divide-[var(--app-border-subtle)] overflow-hidden rounded-2xl bg-[var(--app-surface-subtle)]" data-testid="level-list">
          {info.levels.map((lvl) => {
            const state = lvl.level === info.level ? 'current' : lvl.level < info.level ? 'reached' : 'locked'
            return (
              <li
                key={lvl.level}
                className={`flex items-center gap-3 px-4 py-3 ${state === 'current' ? 'bg-[#FE2B72]/10' : ''}`}
                data-testid={`level-row-${lvl.level}`}
                data-state={state}
                aria-current={state === 'current' ? 'true' : undefined}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    state === 'current'
                      ? `${BRAND_GRADIENT} text-white`
                      : state === 'reached'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : 'bg-[var(--app-border-subtle)] text-[var(--app-text-muted)]'
                  }`}
                >
                  {state === 'current' ? (
                    <Crown aria-hidden="true" className="h-5 w-5" />
                  ) : state === 'reached' ? (
                    <Check aria-hidden="true" className="h-5 w-5" />
                  ) : (
                    <Lock aria-hidden="true" className="h-4 w-4" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold">{t('level.levelN', { level: lvl.level })}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        state === 'current'
                          ? 'bg-[#FE2B72] text-white'
                          : state === 'reached'
                            ? 'bg-emerald-500/15 text-emerald-700'
                            : 'bg-[var(--app-border-subtle)] text-[var(--app-text-muted)]'
                      }`}
                    >
                      {t(state === 'current' ? 'level.tagCurrent' : state === 'reached' ? 'level.tagReached' : 'level.tagLocked')}
                    </span>
                  </span>
                  <span className="text-sm text-[var(--app-text-muted)]">{t('level.from', { count: formatNumber(lvl.min_weekly_credits) })}</span>
                  <span className="text-sm font-bold text-[var(--app-text-primary)]" data-testid={`level-row-${lvl.level}-price`}>
                    {t('level.unlocks', { price: formatNumber(lvl.max_price_per_minute) })}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Vers les paramètres du chat : choisir son prix */}
      <div className="mt-6 px-4">
        <button
          type="button"
          onClick={() => router.push('/parametres-chat')}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--app-text-primary)] px-6 text-lg font-bold text-[var(--app-surface)] shadow-md cursor-pointer touch-manipulation transition-transform active:scale-[0.98]"
          data-testid="level-choose-price"
        >
          <MessageCircleMore aria-hidden="true" className="h-5 w-5" />
          {t('level.choosePrice')}
        </button>
      </div>
    </main>
  )
}
