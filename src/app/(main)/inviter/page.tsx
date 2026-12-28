'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, BadgeCheck, Coins, Copy, Gift, Loader2, Share2, UserPlus, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { inviteErrorKey, inviteLink } from '@/lib/referral'
import type { MessageKey, Translator } from '@/lib/i18n/translate'
import type { MyInvite, MyManInvite } from '@/types/database'

/**
 * Page Inviter.
 * - Femmes : son code et son lien, ses filleules vérifiées et ses bonus de parrainage (get_my_invite).
 * - Hommes : son code et son lien, les personnes invitées et les tokens reçus (get_my_man_invite).
 * Tout vient du serveur : pourcentage, durée, bonus et achat minimum sont des réglages de l'admin, rien n'est calculé ici.
 */
export default function InvitePage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [invite, setInvite] = useState<MyInvite | null>(null)
  const [manInvite, setManInvite] = useState<MyManInvite | null>(null)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [toast, setToast] = useState<string | null>(null)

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
        if (p.gender !== 'female' && p.gender !== 'male') {
          router.push('/profile')
          return
        }
        if (p.gender === 'male') {
          const { data, error } = await supabase.rpc('get_my_man_invite')
          if (!isMounted) return
          if (error || !data) {
            console.error('[inviter] Chargement impossible :', error)
            setErrorKey(inviteErrorKey(error))
            return
          }
          setManInvite(data)
          setErrorKey(null)
          return
        }
        const { data, error } = await supabase.rpc('get_my_invite')
        if (!isMounted) return
        if (error || !data) {
          console.error('[inviter] Chargement impossible :', error)
          setErrorKey(inviteErrorKey(error))
          return
        }
        setInvite(data)
        setErrorKey(null)
      } catch (err) {
        console.error('[inviter] Chargement impossible :', err)
        if (isMounted) setErrorKey('invite.errorGeneric')
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    void load()

    // Retour sur la page (application rouverte) : invitations et bonus à jour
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
  const formatPercent = (n: number) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(n / 100)

  const header = (
    <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => router.push('/profile')}
        aria-label={t('me.back')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
        data-testid="invite-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('invite.title')}</h1>
    </header>
  )

  const shell = 'min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]'

  const toastBox = toast && (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-sm rounded-2xl bg-emerald-600 px-4 py-3 text-center text-base font-semibold text-white shadow-lg [overflow-wrap:anywhere]"
      data-testid="invite-toast"
    >
      {toast}
    </div>
  )

  if (isLoading && !invite && !manInvite) {
    return (
      <div lang={locale} dir={dir} role="status" className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  if (manInvite) {
    return (
      <main lang={locale} dir={dir} className={shell} data-testid="invite-man">
        {header}
        <ManInvite invite={manInvite} t={t} formatNumber={formatNumber} onToast={setToast} />
        {toastBox}
      </main>
    )
  }

  if (!invite) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="invite-error">
          <p className="text-base font-semibold">{t('invite.loadError')}</p>
          <p className="mt-1 text-sm text-[var(--app-text-muted)]">{t(errorKey ?? 'invite.errorGeneric')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="invite-retry"
          >
            {t('invite.retry')}
          </button>
        </div>
      </main>
    )
  }

  // Comment ça marche : pourcentage et durée viennent des réglages (serveur)
  const howItWorks = (
    <HowItWorks
      steps={[t('invite.step1'), t('invite.step2'), t('invite.step3', { days: formatNumber(invite.days), percent: formatPercent(invite.percent) })]}
      t={t}
      formatNumber={formatNumber}
    >
      <p className="mt-3 px-1 text-sm text-[var(--app-text-secondary)]" data-testid="invite-paid-by-karea">
        {t('invite.paidByKarea')}
      </p>
      <p className="mt-1 px-1 text-sm text-[var(--app-text-muted)]">{t('invite.signupOnly')}</p>
    </HowItWorks>
  )

  // Pas encore vérifiée : pas de code
  if (!invite.verified) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <section className="px-4 pt-2">
          <div className="rounded-3xl bg-[var(--app-surface-subtle)] p-6 text-center" data-testid="invite-not-verified">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
              <UserPlus aria-hidden="true" className="h-7 w-7" />
            </span>
            <p className="mt-3 text-xl font-bold">{t('invite.notVerifiedTitle')}</p>
            <p className="mt-2 text-base text-[var(--app-text-secondary)]">{t('invite.notVerifiedText')}</p>
          </div>
        </section>
        {howItWorks}
      </main>
    )
  }

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      <InviteCodeCard code={invite.code} t={t} onToast={setToast} />

      {/* Filleules et bonus */}
      <section className="mt-6 px-4" aria-labelledby="invite-stats-title" data-testid="invite-stats">
        <h2 id="invite-stats-title" className="sr-only">
          {t('invite.statsTitle')}
        </h2>
        <div className="flex items-center gap-3 rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="invite-verified">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
            <Users aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{t('invite.verifiedCount')}</p>
            {invite.pending_count > 0 && (
              <p className="text-sm text-[var(--app-text-muted)]" data-testid="invite-pending">
                {t('invite.pendingCount', { count: formatNumber(invite.pending_count) })}
              </p>
            )}
          </div>
          <span className="shrink-0 text-3xl font-black tabular-nums" data-testid="invite-verified-count">
            {formatNumber(invite.verified_count)}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              { id: 'week', label: t('invite.weekBonus'), value: invite.week_bonus, icon: Gift },
              { id: 'total', label: t('invite.totalBonus'), value: invite.total_bonus, icon: BadgeCheck },
            ] as const
          ).map(({ id, label, value, icon: Icon }) => (
            <div key={id} className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid={`invite-${id}-bonus`}>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--app-text-secondary)]">
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="min-w-0">{label}</span>
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums" data-testid={`invite-${id}-bonus-value`}>
                {formatNumber(value)}
              </p>
              <p className="text-sm text-[var(--app-text-muted)]">{t('invite.creditsUnit')}</p>
            </div>
          ))}
        </div>
      </section>

      {howItWorks}

      {toastBox}
    </main>
  )
}

/** Code et lien à partager (femmes et hommes) */
function InviteCodeCard({ code, t, onToast }: { code: string; t: Translator; onToast: (message: string) => void }) {
  const link = inviteLink(window.location.origin, code)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      onToast(t('invite.copied'))
    } catch {
      // Copie refusée par le navigateur : on montre le lien pour qu'il soit recopié
      onToast(link)
    }
  }

  const share = async () => {
    const text = t('invite.shareText', { code })
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Karea', text, url: link })
        return
      } catch (err) {
        // Partage annulé par la personne : rien à faire
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    // Pas de partage du système (ordinateur) : WhatsApp
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <section className="px-4 pt-2">
      <div className="rounded-3xl bg-[var(--app-surface-subtle)] p-6 text-center" data-testid="invite-card">
        <p className="text-base font-semibold text-[var(--app-text-secondary)]">{t('invite.codeLabel')}</p>
        <p dir="ltr" className="mt-2 font-mono text-4xl font-black tracking-[0.18em] tabular-nums [overflow-wrap:anywhere]" data-testid="invite-code">
          {code}
        </p>
        <p dir="ltr" className="mt-3 truncate text-sm text-[var(--app-text-muted)]" title={link} data-testid="invite-link">
          {link}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 text-base font-bold cursor-pointer touch-manipulation active:scale-[0.98]"
            data-testid="invite-copy"
          >
            <Copy aria-hidden="true" className="h-5 w-5" />
            {t('invite.copy')}
          </button>
          <button
            type="button"
            onClick={() => void share()}
            className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl ${BRAND_GRADIENT} px-4 text-base font-bold text-white shadow-md cursor-pointer touch-manipulation active:scale-[0.98]`}
            data-testid="invite-share"
          >
            <Share2 aria-hidden="true" className="h-5 w-5" />
            {t('invite.share')}
          </button>
        </div>
      </div>
    </section>
  )
}

/** « Comment ça marche » : étapes numérotées, puis les remarques */
function HowItWorks({ steps, t, formatNumber, children }: { steps: string[]; t: Translator; formatNumber: (n: number) => string; children?: ReactNode }) {
  return (
    <section className="mt-6 px-4" aria-labelledby="invite-how-title" data-testid="invite-how">
      <h2 id="invite-how-title" className="mb-3 px-1 text-lg font-bold">
        {t('invite.howTitle')}
      </h2>
      <ol className="space-y-3 rounded-2xl bg-[var(--app-surface-subtle)] p-4">
        {steps.map((text, i) => (
          <li key={i} className="flex items-start gap-3" data-testid={`invite-step-${i + 1}`}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-sm font-bold text-emerald-700">
              {formatNumber(i + 1)}
            </span>
            <span className="pt-0.5 text-base leading-snug">{text}</span>
          </li>
        ))}
      </ol>
      {children}
    </section>
  )
}

/** Page Inviter des hommes : bonus et achat minimum lus dans les réglages (serveur) */
function ManInvite({ invite, t, formatNumber, onToast }: { invite: MyManInvite; t: Translator; formatNumber: (n: number) => string; onToast: (message: string) => void }) {
  const bonus = formatNumber(invite.bonus_tokens)
  const isPaused = invite.bonus_tokens <= 0
  const waitingLine = [
    invite.waiting_count > 0 ? t('invite.manWaitingCount', { count: formatNumber(invite.waiting_count) }) : null,
    invite.no_bonus_count > 0 ? t('invite.manNoBonusCount', { count: formatNumber(invite.no_bonus_count) }) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <InviteCodeCard code={invite.code} t={t} onToast={onToast} />

      {/* Personnes invitées et tokens reçus */}
      <section className="mt-6 px-4" aria-labelledby="invite-stats-title" data-testid="invite-stats">
        <h2 id="invite-stats-title" className="sr-only">
          {t('invite.manStatsTitle')}
        </h2>
        <div className="flex items-center gap-3 rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="invite-man-invited">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500/10 text-sky-600">
            <Users aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{t('invite.manInvitedCount')}</p>
            {waitingLine && (
              <p className="text-sm text-[var(--app-text-muted)]" data-testid="invite-man-waiting">
                {waitingLine}
              </p>
            )}
          </div>
          <span className="shrink-0 text-3xl font-black tabular-nums" data-testid="invite-man-invited-count">
            {formatNumber(invite.invited_count)}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="invite-man-rewarded">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--app-text-secondary)]">
              <BadgeCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0">{t('invite.manRewardedLabel')}</span>
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums" data-testid="invite-man-rewarded-value">
              {formatNumber(invite.rewarded_count)}
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4" data-testid="invite-man-total">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--app-text-secondary)]">
              <Coins aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="min-w-0">{t('invite.manTotalLabel')}</span>
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums" data-testid="invite-man-total-value">
              {formatNumber(invite.total_tokens)}
            </p>
            <p className="text-sm text-[var(--app-text-muted)]">{t('invite.tokensUnit')}</p>
          </div>
        </div>
      </section>

      <HowItWorks
        steps={[
          t('invite.manStep1'),
          invite.min_purchase_tokens > 0
            ? t('invite.manStep2', { min: formatNumber(invite.min_purchase_tokens), bonus })
            : t('invite.manStep2Any', { bonus }),
          t('invite.manStep3', { bonus }),
        ]}
        t={t}
        formatNumber={formatNumber}
      >
        {isPaused && (
          <p className="mt-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-700" role="status" data-testid="invite-man-paused">
            {t('invite.manPaused')}
          </p>
        )}
        <p className="mt-3 px-1 text-sm text-[var(--app-text-secondary)]" data-testid="invite-man-once">
          {t('invite.manOnce')}
        </p>
        <p className="mt-1 px-1 text-sm text-[var(--app-text-muted)]">{t('invite.signupOnly')}</p>
      </HowItWorks>
    </>
  )
}
