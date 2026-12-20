'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, BadgeCheck, CalendarDays, Check, Clock3, Gift, Loader2, MessageCircle, ShieldAlert, Sparkles, TrendingUp, Video, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { formatWeekRange } from '@/lib/femaleLevels'
import { FEMALE_TASK_HINTS, femaleTaskErrorKey, femaleTaskTitle } from '@/lib/femaleTasks'
import type { MessageKey } from '@/lib/i18n/translate'
import type { FemaleTaskKey, FemaleTaskProgress, FemaleTasksState } from '@/types/database'

const TASK_ICONS: Record<FemaleTaskKey, { icon: LucideIcon; tint: string }> = {
  daily_online: { icon: Clock3, tint: 'bg-emerald-500/10 text-emerald-600' },
  daily_calls: { icon: Video, tint: 'bg-sky-500/10 text-sky-600' },
  daily_replies: { icon: MessageCircle, tint: 'bg-violet-500/10 text-violet-600' },
  weekly_credits: { icon: TrendingUp, tint: 'bg-amber-500/10 text-amber-600' },
}

/**
 * Page Tâches (femmes) : tâches du jour et de la semaine, progression, « Réclamer » et « Tout réclamer ».
 * Le serveur calcule la progression, vérifie chaque réclamation et verse les crédits :
 * la page ne fait qu'afficher (get_my_female_tasks) et envoyer les réclamations.
 */
export default function TasksPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [state, setState] = useState<FemaleTasksState | null>(null)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  // Réclamation en cours : clé de la tâche, ou « all » pour « Tout réclamer »
  const [claiming, setClaiming] = useState<FemaleTaskKey | 'all' | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)

  // Nouvel essai (ou nouvelle lecture après une réclamation refusée)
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
        // Les tâches sont réservées aux femmes
        if (p.gender !== 'female') {
          router.push('/profile')
          return
        }
        const { data, error } = await supabase.rpc('get_my_female_tasks')
        if (!isMounted) return
        if (error || !data) {
          console.error('[tâches] Chargement impossible :', error)
          setErrorKey(femaleTaskErrorKey(error))
          return
        }
        setState(data)
        setErrorKey(null)
      } catch (err) {
        console.error('[tâches] Chargement impossible :', err)
        if (isMounted) setErrorKey('tasks.errorGeneric')
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    void load()

    // Retour sur la page (application rouverte) : progression à jour
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      isMounted = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [router, supabase, attempt])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const retry = () => {
    setIsLoading(true)
    setErrorKey(null)
    setAttempt((n) => n + 1)
  }

  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)

  const claim = async (key: FemaleTaskKey | 'all') => {
    if (claiming) return
    setClaiming(key)
    try {
      const { data, error } =
        key === 'all' ? await supabase.rpc('claim_all_my_female_tasks') : await supabase.rpc('claim_my_female_task', { p_task_key: key })
      if (error || !data) {
        console.error('[tâches] Réclamation refusée :', error)
        setToast({ message: t(femaleTaskErrorKey(error)), tone: 'error' })
        // L'état a pu changer (déjà réclamée, tâche retirée) : nouvelle lecture
        setAttempt((n) => n + 1)
        return
      }
      setState(data)
      if (data.credited > 0) setToast({ message: t('tasks.claimedToast', { count: formatNumber(data.credited) }), tone: 'success' })
    } catch (err) {
      console.error('[tâches] Réclamation impossible :', err)
      setToast({ message: t('tasks.errorGeneric'), tone: 'error' })
    } finally {
      setClaiming(null)
    }
  }

  const header = (
    <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => router.push('/profile')}
        aria-label={t('me.back')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
        data-testid="tasks-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('tasks.title')}</h1>
    </header>
  )

  const shell = 'min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]'

  if (isLoading && !state) {
    return (
      <div lang={locale} dir={dir} role="status" className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  if (!state) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="tasks-error">
          <p className="text-base font-semibold">{t('tasks.loadError')}</p>
          <p className="mt-1 text-sm text-[var(--app-text-muted)]">{t(errorKey ?? 'tasks.errorGeneric')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="tasks-retry"
          >
            {t('tasks.retry')}
          </button>
        </div>
      </main>
    )
  }

  const daily = state.tasks.filter((task) => task.period === 'day')
  const weekly = state.tasks.filter((task) => task.period === 'week')
  const canClaimAll = state.verified && state.claimable_count > 0

  const renderTask = (task: FemaleTaskProgress) => {
    const { icon: Icon, tint } = TASK_ICONS[task.task_key]
    const percent = task.target > 0 ? Math.min(100, Math.round((task.progress / task.target) * 100)) : 0
    const progressText = t(task.task_key === 'daily_online' ? 'tasks.progressMinutes' : 'tasks.progress', {
      progress: formatNumber(task.progress),
      target: formatNumber(task.target),
    })
    const isBusy = claiming === task.task_key || claiming === 'all'
    return (
      <li key={task.task_key} className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid={`task-${task.task_key}`} data-status={task.status}>
        <div className="flex items-start gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${tint}`}>
            <Icon aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold leading-snug" data-testid={`task-${task.task_key}-title`}>
              {femaleTaskTitle(task, t, formatNumber)}
            </p>
            <p className="mt-0.5 text-sm text-[var(--app-text-muted)]">{t(FEMALE_TASK_HINTS[task.task_key])}</p>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <div
            className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--app-border-subtle)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={task.target}
            aria-valuenow={task.progress}
            aria-label={t('tasks.progressLabel', { progress: formatNumber(task.progress), target: formatNumber(task.target) })}
            data-testid={`task-${task.task_key}-bar`}
          >
            <div
              className={`h-full rounded-full ${task.status === 'in_progress' ? BRAND_GRADIENT : 'bg-emerald-500'}`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <span className="shrink-0 text-sm font-bold tabular-nums" data-testid={`task-${task.task_key}-progress`}>
            {progressText}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-sm font-bold text-amber-700" data-testid={`task-${task.task_key}-reward`}>
            <Gift aria-hidden="true" className="h-4 w-4" />
            {t('tasks.reward', { count: formatNumber(task.reward_credits) })}
          </span>

          {task.status === 'claimed' ? (
            <span
              className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl bg-emerald-500/10 px-4 text-base font-bold text-emerald-700"
              data-testid={`task-${task.task_key}-claimed`}
            >
              <Check aria-hidden="true" className="h-5 w-5" />
              {t('tasks.claimed')}
            </span>
          ) : task.status === 'completed' ? (
            <button
              type="button"
              onClick={() => claim(task.task_key)}
              disabled={!state.verified || claiming !== null}
              className={`inline-flex min-h-12 items-center gap-1.5 rounded-2xl ${BRAND_GRADIENT} px-5 text-base font-bold text-white shadow-md shadow-[#FE2B72]/25 cursor-pointer touch-manipulation transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50`}
              data-testid={`task-${task.task_key}-claim`}
            >
              {isBusy ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Sparkles aria-hidden="true" className="h-5 w-5" />}
              {t('tasks.claim')}
            </button>
          ) : (
            <span className="inline-flex min-h-12 items-center px-1 text-sm font-semibold text-[var(--app-text-muted)]" data-testid={`task-${task.task_key}-in-progress`}>
              {t('tasks.inProgress')}
            </span>
          )}
        </div>
      </li>
    )
  }

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      {/* Crédits et « Tout réclamer » */}
      <section className="px-4 pt-2">
        <div className={`rounded-3xl ${BRAND_GRADIENT} p-5 text-white shadow-lg shadow-[#FE2B72]/25`} data-testid="tasks-card">
          <p className="text-base font-semibold text-white/90">{t('tasks.myCredits')}</p>
          <p className="mt-1 text-5xl font-black tracking-tight tabular-nums" data-testid="tasks-credits">
            {formatNumber(state.earned_tokens)}
          </p>
          <p className="mt-2 text-sm font-medium text-white/85">{t('tasks.intro')}</p>
          <button
            type="button"
            onClick={() => claim('all')}
            disabled={!canClaimAll || claiming !== null}
            className="mt-4 flex min-h-14 w-full flex-col items-center justify-center rounded-2xl bg-white px-4 py-2 text-[#E11D5C] shadow-md cursor-pointer touch-manipulation transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-white/25 disabled:text-white disabled:shadow-none"
            data-testid="tasks-claim-all"
          >
            <span className="flex items-center gap-2 text-lg font-black">
              {claiming === 'all' ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Sparkles aria-hidden="true" className="h-5 w-5" />}
              {t('tasks.claimAll')}
            </span>
            <span className="text-sm font-semibold opacity-90" data-testid="tasks-claim-all-hint">
              {canClaimAll ? t('tasks.claimAllHint', { count: formatNumber(state.claimable_credits) }) : t('tasks.nothingToClaim')}
            </span>
          </button>
        </div>
      </section>

      {/* Femme pas encore vérifiée : elle voit ses tâches mais ne peut pas réclamer */}
      {!state.verified && (
        <section className="mt-4 px-4">
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4" role="note" data-testid="tasks-unverified">
            <p className="flex items-center gap-2 text-base font-bold">
              <ShieldAlert aria-hidden="true" className="h-5 w-5 shrink-0 text-amber-600" />
              {t('tasks.unverifiedTitle')}
            </p>
            <p className="mt-1 text-sm text-[var(--app-text-secondary)]">{t('tasks.unverifiedText')}</p>
            <button
              type="button"
              onClick={() => router.push('/verification')}
              className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[var(--app-text-primary)] px-5 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
              data-testid="tasks-verify"
            >
              <BadgeCheck aria-hidden="true" className="h-5 w-5" />
              {t('tasks.verifyNow')}
            </button>
          </div>
        </section>
      )}

      {state.tasks.length === 0 && (
        <p className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center text-base text-[var(--app-text-muted)]" data-testid="tasks-empty">
          {t('tasks.empty')}
        </p>
      )}

      {/* Tâches du jour */}
      {daily.length > 0 && (
        <section className="mt-6 px-4" aria-labelledby="tasks-daily-title" data-testid="tasks-daily">
          <h2 id="tasks-daily-title" className="px-1 text-lg font-bold">
            {t('tasks.dailyTitle')}
          </h2>
          <p className="mb-3 flex items-center gap-1.5 px-1 text-sm text-[var(--app-text-muted)]">
            <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />
            {t('tasks.dailyReset')}
          </p>
          <ul className="space-y-3">{daily.map(renderTask)}</ul>
        </section>
      )}

      {/* Tâche de la semaine */}
      {weekly.length > 0 && (
        <section className="mt-6 px-4" aria-labelledby="tasks-weekly-title" data-testid="tasks-weekly">
          <h2 id="tasks-weekly-title" className="px-1 text-lg font-bold">
            {t('tasks.weeklyTitle')}
          </h2>
          <p className="mb-3 flex items-center gap-1.5 px-1 text-sm text-[var(--app-text-muted)]" data-testid="tasks-week-range">
            <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
            {t('tasks.weeklyReset', { range: formatWeekRange(state.week_start, state.week_end, locale) })}
          </p>
          <ul className="space-y-3">{weekly.map(renderTask)}</ul>
        </section>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm rounded-2xl px-4 py-3 text-center text-base font-semibold text-white shadow-lg ${
            toast.tone === 'success' ? 'bg-emerald-600' : 'bg-[#1f1f1f]'
          }`}
          data-testid="tasks-toast"
          data-tone={toast.tone}
        >
          {toast.message}
        </div>
      )}
    </main>
  )
}
