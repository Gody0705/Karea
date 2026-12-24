'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ChevronRight, Clock, Headset, Info, Loader2, ShieldCheck, Wallet, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { loadWithdrawalRateUsd } from '@/lib/currency'
import { fetchSupportWhatsapp, whatsappHref } from '@/lib/support'
import { WITHDRAWAL_METHOD_LABELS, formatPhone, loadWithdrawalMinimum, type WithdrawalMinimumValue } from '@/lib/withdrawals'
import type { Profile, Withdrawal } from '@/types/database'

/** Nombre de crédits de la ligne d'exemple « 100 crédits = … $ » (le montant vient du taux d'app_config). */
const RATE_EXAMPLE_CREDITS = 100

/** Arrondi au cent inférieur, sans les erreurs de virgule flottante (3,8 × 100 = 379,999…). */
const floorCents = (usd: number) => Math.floor(Number((usd * 100).toFixed(6))) / 100

/** Compte de retrait utilisé la dernière fois : « M-Pesa · +243 812 345 678 », « Binance · 123456789 »… */
function accountSummary(w: Pick<Withdrawal, 'method' | 'details'>): string {
  if (w.method === 'mobile_money') {
    const phone = w.details.phone ? formatPhone(w.details.phone) : ''
    return [w.details.network || WITHDRAWAL_METHOD_LABELS.mobile_money, phone].filter(Boolean).join(' · ')
  }
  return [WITHDRAWAL_METHOD_LABELS[w.method], w.details.account].filter(Boolean).join(' · ')
}

/**
 * Page Crédits (femmes) : solde de crédits (gains) et sa valeur en dollars, taux de retrait,
 * bouton « Retirer » (→ page de retrait existante), compte et historique des retraits, instructions.
 */
export default function CreditsPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [rateUsd, setRateUsd] = useState<number | null>(null)
  // Minimum de retrait en dollars et en crédits, calculé par la base (null = illisible)
  const [minimum, setMinimum] = useState<WithdrawalMinimumValue | null>(null)
  const [lastWithdrawal, setLastWithdrawal] = useState<Pick<Withdrawal, 'method' | 'details'> | null>(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [supportNumber, setSupportNumber] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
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

        const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle<Profile>()
        if (!p?.gender) {
          router.push('/onboarding')
          return
        }
        // Les crédits et les retraits sont réservés aux femmes
        if (p.gender !== 'female') {
          router.push('/profile')
          return
        }

        const [rate, min, last, pending, support] = await Promise.all([
          loadWithdrawalRateUsd(supabase),
          loadWithdrawalMinimum(supabase),
          supabase
            .from('withdrawals')
            .select('method, details')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle<Pick<Withdrawal, 'method' | 'details'>>(),
          supabase.from('withdrawals').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('status', 'pending'),
          fetchSupportWhatsapp(supabase),
        ])
        if (!isMounted) return
        if (last.error) console.error('[crédits] Dernier retrait indisponible :', last.error)
        setProfile(p)
        setRateUsd(rate)
        setMinimum(min)
        setLastWithdrawal(last.data ?? null)
        setPendingCount(pending.count ?? 0)
        setSupportNumber(support)
      } catch (err) {
        console.error('[crédits] Chargement impossible :', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // Solde à jour en direct (fin d'appel, retrait payé ou refusé…)
  const profileId = profile?.id
  useEffect(() => {
    if (!profileId) return
    const channel = supabase
      .channel(`karea_credits_${profileId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profileId}` }, (payload) => {
        if (payload.new) setProfile((prev) => (prev ? { ...prev, ...(payload.new as Profile) } : prev))
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, profileId])

  useEffect(() => {
    if (!toastMessage) return
    const timer = setTimeout(() => setToastMessage(null), 4000)
    return () => clearTimeout(timer)
  }, [toastMessage])

  if (isLoading || !profile) {
    return (
      <div
        lang={locale}
        dir={dir}
        role="status"
        className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3"
      >
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)
  // Dollars : « 3,80 $ » pour un solde, « 0,38 $ » ou « 1 $ » pour la ligne du taux
  const formatUsd = (usd: number, minimumFractionDigits: number) =>
    `${new Intl.NumberFormat(locale, { minimumFractionDigits, maximumFractionDigits: 2 }).format(floorCents(usd))} $`
  const credits = Math.floor(Number(profile.earned_tokens ?? 0))
  const creditsUsd = rateUsd !== null ? formatUsd(credits * rateUsd, 2) : null
  const rateLine = rateUsd !== null ? t('me.creditsRate', { credits: formatNumber(RATE_EXAMPLE_CREDITS), amount: formatUsd(RATE_EXAMPLE_CREDITS * rateUsd, 0) }) : null

  const historySubtitle =
    pendingCount > 0
      ? t('me.withdrawHistoryPending', { count: formatNumber(pendingCount) })
      : lastWithdrawal
        ? t('me.withdrawHistorySeeAll')
        : t('me.withdrawHistoryNone')

  const ROW = 'flex min-h-16 w-full items-center gap-4 px-4 py-3 text-start cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)] transition-colors'
  const ICON = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full'
  const chevron = <ChevronRight aria-hidden="true" className="ms-auto h-5 w-5 shrink-0 text-[var(--app-text-muted)] rtl:rotate-180" />

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]"
    >
      {/* En-tête : retour au profil */}
      <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => router.push('/profile')}
          aria-label={t('me.back')}
          className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
          data-testid="credits-back"
        >
          <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
        </button>
        <h1 className="text-xl font-bold">{t('me.creditsTitle')}</h1>
      </header>

      {/* Solde de crédits et sa valeur en dollars */}
      <section className="px-4 pt-2">
        <div className={`rounded-3xl ${BRAND_GRADIENT} p-5 text-white shadow-lg shadow-[#FE2B72]/25`} data-testid="credits-card">
          <p className="flex items-center gap-2 text-base font-semibold text-white/90">
            <Wallet aria-hidden="true" className="h-5 w-5" />
            {t('me.creditsBalance')}
          </p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-5xl font-black tracking-tight" data-testid="credits-balance">
              {formatNumber(credits)}
            </span>
            {creditsUsd && (
              <span className="rounded-full bg-white/20 px-3 py-1 text-lg font-bold" data-testid="credits-usd">
                ≈ {creditsUsd}
              </span>
            )}
          </p>
          {rateLine && (
            <p className="mt-3 text-sm font-medium text-white/85" data-testid="credits-rate">
              {rateLine}
            </p>
          )}
        </div>

        {/* Gros bouton « Retirer » : ouvre la page de retrait existante */}
        <button
          type="button"
          onClick={() => router.push('/retrait')}
          className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--app-text-primary)] px-6 text-lg font-bold text-[var(--app-surface)] shadow-md cursor-pointer touch-manipulation transition-transform active:scale-[0.98]"
          data-testid="credits-withdraw"
        >
          {t('me.withdraw')}
        </button>
      </section>

      {/* Compte de retrait et historique */}
      <nav aria-label={t('me.creditsTitle')} className="mt-6 px-4">
        <ul className="divide-y divide-[var(--app-border-subtle)] overflow-hidden rounded-2xl bg-[var(--app-surface-subtle)]">
          <li>
            <button type="button" onClick={() => router.push('/retrait#compte')} className={ROW} data-testid="credits-account">
              <span className={`${ICON} bg-emerald-500/10 text-emerald-600`}>
                <ShieldCheck aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-lg font-medium">{t('me.withdrawAccount')}</span>
                <span className="truncate text-sm text-[var(--app-text-muted)]" data-testid="credits-account-detail">
                  {lastWithdrawal ? accountSummary(lastWithdrawal) : t('me.withdrawAccountNone')}
                </span>
              </span>
              {chevron}
            </button>
          </li>
          <li>
            <button type="button" onClick={() => router.push('/retrait#historique')} className={ROW} data-testid="credits-history">
              <span className={`${ICON} bg-sky-500/10 text-sky-600`}>
                <Clock aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-lg font-medium">{t('me.withdrawHistory')}</span>
                <span
                  className={`truncate text-sm ${pendingCount > 0 ? 'font-semibold text-amber-600' : 'text-[var(--app-text-muted)]'}`}
                  data-testid="credits-history-detail"
                >
                  {historySubtitle}
                </span>
              </span>
              {chevron}
            </button>
          </li>
        </ul>
      </nav>

      {/* Instructions : minimum, délai, service client */}
      <section className="mt-6 px-4" aria-labelledby="credits-instructions-title" data-testid="credits-instructions">
        <h2 id="credits-instructions-title" className="mb-2 flex items-center gap-2 px-1 text-base font-bold">
          <Info aria-hidden="true" className="h-5 w-5 text-[var(--app-text-muted)]" />
          {t('me.instructions')}
        </h2>
        <ul className="space-y-2 rounded-2xl bg-[var(--app-surface-subtle)] p-4 text-base text-[var(--app-text-secondary)]">
          {/* Minimum illisible (panne) : la ligne n'est pas affichée plutôt que « aucun minimum » */}
          {minimum && (
            <li className="flex gap-2" data-testid="credits-instruction-min">
              <span aria-hidden="true">•</span>
              {minimum.minUsd > 0
                ? t('me.instructionMin', {
                    amount: formatUsd(minimum.minUsd, Number.isInteger(minimum.minUsd) ? 0 : 2),
                    count: formatNumber(minimum.minTokens),
                  })
                : t('me.instructionNoMin')}
            </li>
          )}
          <li className="flex gap-2" data-testid="credits-instruction-delay">
            <span aria-hidden="true">•</span>
            {t('me.instructionDelay')}
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true">•</span>
            {t('me.instructionSupport')}
          </li>
        </ul>
        {supportNumber ? (
          <a
            href={whatsappHref(supportNumber)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--app-border)] px-4 text-base font-semibold text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
            data-testid="credits-support"
          >
            <Headset aria-hidden="true" className="h-5 w-5 text-emerald-600" />
            {t('me.instructionSupportLink')}
          </a>
        ) : (
          <button
            type="button"
            onClick={() => setToastMessage(t('me.supportSoon'))}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--app-border)] px-4 text-base font-semibold text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
            data-testid="credits-support"
          >
            <Headset aria-hidden="true" className="h-5 w-5 text-emerald-600" />
            {t('me.instructionSupportLink')}
          </button>
        )}
      </section>

      {toastMessage && (
        <div className="fixed inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="credits-toast">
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
