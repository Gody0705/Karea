'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, EyeOff, Loader2, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { StarsDisplay } from '@/components/rating/Stars'
import { RATING_CRITERIA, badgeLabel, formatAverage, ratingErrorKey } from '@/lib/ratings'
import type { MessageKey } from '@/lib/i18n/translate'
import type { MyRating } from '@/types/database'

/**
 * Page Notation (femmes) : note moyenne globale, moyenne de chacun des cinq points et badges reçus.
 * Tout est calculé par le serveur (get_my_rating), qui ne renvoie rien avant le nombre minimal de notes
 * et ne dit jamais qui a mis quelle note.
 */
export default function RatingPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [rating, setRating] = useState<MyRating | null>(null)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isLoading, setIsLoading] = useState(true)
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
        // La page Notation est réservée aux femmes
        if (p.gender !== 'female') {
          router.push('/profile')
          return
        }
        const { data, error } = await supabase.rpc('get_my_rating')
        if (!isMounted) return
        if (error || !data) {
          console.error('[notation] Chargement impossible :', error)
          setErrorKey(ratingErrorKey(error))
          return
        }
        setRating(data)
        setErrorKey(null)
      } catch (err) {
        console.error('[notation] Chargement impossible :', err)
        if (isMounted) setErrorKey('rating.errorGeneric')
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    void load()

    // Retour sur la page (application rouverte) : notes à jour
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      isMounted = false
      document.removeEventListener('visibilitychange', onVisible)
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
        data-testid="rating-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('rating.title')}</h1>
    </header>
  )

  const privacy = (
    <p className="mx-4 mt-6 flex items-start gap-2 rounded-2xl bg-[var(--app-surface-subtle)] p-4 text-sm text-[var(--app-text-secondary)]" data-testid="rating-privacy">
      <EyeOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      {t('rating.privacy')}
    </p>
  )

  const shell = 'min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]'

  if (isLoading && !rating) {
    return (
      <div lang={locale} dir={dir} role="status" className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  if (!rating) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="rating-error">
          <p className="text-base font-semibold">{t('rating.loadError')}</p>
          <p className="mt-1 text-sm text-[var(--app-text-muted)]">{t(errorKey ?? 'rating.errorGeneric')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="rating-retry"
          >
            {t('rating.retry')}
          </button>
        </div>
      </main>
    )
  }

  // Pas encore assez de notes : rien n'est affiché (ni moyenne, ni badges, ni nombre de notes)
  if (!rating.enough) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <section className="px-4 pt-2">
          <div className="rounded-3xl bg-[var(--app-surface-subtle)] p-6 text-center" data-testid="rating-not-enough">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-orange-500/10 text-orange-500">
              <Star aria-hidden="true" className="h-7 w-7" fill="currentColor" strokeWidth={0} />
            </span>
            <p className="mt-3 text-xl font-bold">{t('rating.notEnoughTitle')}</p>
            <p className="mt-2 text-base text-[var(--app-text-secondary)]" data-testid="rating-not-enough-text">
              {t('rating.notEnoughText', { count: formatNumber(rating.min_count) })}
            </p>
            <p className="mt-3 text-sm text-[var(--app-text-muted)]">{t('rating.howItWorks')}</p>
          </div>
        </section>
        {privacy}
      </main>
    )
  }

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      {/* Note moyenne globale */}
      <section className="px-4 pt-2">
        <div className="rounded-3xl bg-[var(--app-surface-subtle)] p-6 text-center" data-testid="rating-card">
          <p className="text-base font-semibold text-[var(--app-text-secondary)]">{t('rating.overall')}</p>
          <p className="mt-1 flex items-baseline justify-center gap-1.5">
            <span className="text-6xl font-black tracking-tight tabular-nums" data-testid="rating-average">
              {formatAverage(rating.average, locale)}
            </span>
            <span className="text-xl font-bold text-[var(--app-text-muted)]">{t('rating.outOf5')}</span>
          </p>
          <div className="mt-2 flex justify-center">
            <StarsDisplay
              value={rating.average ?? 0}
              size="h-7 w-7"
              label={t('rating.averageLabel', { average: formatAverage(rating.average, locale) })}
              testId="rating-stars"
            />
          </div>
          <p className="mt-3 text-sm font-medium text-[var(--app-text-muted)]" data-testid="rating-count">
            {t('rating.count', { count: formatNumber(rating.count) })}
          </p>
        </div>
      </section>

      {/* Moyenne de chacun des cinq points */}
      <section className="mt-6 px-4" aria-labelledby="rating-criteria-title" data-testid="rating-criteria">
        <h2 id="rating-criteria-title" className="mb-3 px-1 text-lg font-bold">
          {t('rating.criteriaTitle')}
        </h2>
        <ul className="divide-y divide-[var(--app-border-subtle)] rounded-2xl bg-[var(--app-surface-subtle)]">
          {RATING_CRITERIA.map(({ key, label }) => {
            const value = rating.criteria[key]
            return (
              <li key={key} className="flex items-center gap-3 px-4 py-3" data-testid={`rating-criterion-${key}`}>
                <span className="min-w-0 flex-1 text-base font-semibold">{t(label)}</span>
                <StarsDisplay value={value ?? 0} size="h-4 w-4" label={t('rating.averageLabel', { average: formatAverage(value, locale) })} />
                <span className="w-9 shrink-0 text-end text-base font-bold tabular-nums" data-testid={`rating-criterion-${key}-value`}>
                  {formatAverage(value, locale)}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {/* Badges les plus reçus */}
      <section className="mt-6 px-4" aria-labelledby="rating-badges-title" data-testid="rating-badges">
        <h2 id="rating-badges-title" className="mb-3 px-1 text-lg font-bold">
          {t('rating.badgesReceived')}
        </h2>
        {rating.badges.length === 0 ? (
          <p className="rounded-2xl bg-[var(--app-surface-subtle)] p-4 text-base text-[var(--app-text-muted)]" data-testid="rating-badges-empty">
            {t('rating.noBadges')}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {rating.badges.map((badge) => (
              <li
                key={badge.badge_key}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-[var(--app-surface-subtle)] px-3.5 text-sm font-semibold"
                data-testid={`rating-badge-${badge.badge_key}`}
              >
                {badge.emoji && <span aria-hidden="true">{badge.emoji}</span>}
                {t('rating.badgeTimes', { name: badgeLabel(badge.labels, locale), count: formatNumber(badge.count) })}
              </li>
            ))}
          </ul>
        )}
      </section>

      {privacy}
    </main>
  )
}
