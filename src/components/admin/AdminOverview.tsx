'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDuration, formatNumber, formatTime, formatUsd, formatUsdRate } from '@/lib/admin/format'
import type { AdminDashboardStats } from '@/types/database'
import { BTN_GHOST, CARD, ComingSoonTile, ErrorBox, PageHeader, StatTile, Toast } from './ui'
import { CashAlert, CashTile } from './cash'
import { CountryBars, DailyColumnChart } from './charts'
import { AdminInstallStats } from './AdminInstallStats'

/** Actualisation automatique de la vue d'ensemble (onglet visible uniquement). */
const REFRESH_MS = 10_000

type Period = [number | undefined, number | undefined, number | undefined]

function Section({ title, link, children }: { title: string; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-white/50">{title}</h2>
        {link && (
          <Link href={link.href} className="inline-flex items-center gap-1 text-xs font-semibold text-[#FD9A86] hover:underline">
            {link.label}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** Un indicateur sur trois périodes : aujourd'hui, 7 derniers jours, 30 derniers jours. */
function PeriodTile({ label, values, hint, testId }: { label: string; values: Period; hint?: React.ReactNode; testId?: string }) {
  const columns = ['Aujourd’hui', '7 jours', '30 jours']
  return (
    <div className={`${CARD} p-4`} data-testid={testId}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <div className="mt-2 grid grid-cols-3 divide-x divide-white/[0.08]">
        {columns.map((column, i) => (
          <div key={column} className={i === 0 ? 'pe-2' : 'px-2'}>
            <p className="text-[10px] font-semibold text-white/45">{column}</p>
            <p className="mt-0.5 text-xl font-black tabular-nums">{values[i] === undefined ? '—' : formatNumber(values[i])}</p>
          </div>
        ))}
      </div>
      {hint && <p className="mt-2 text-[11px] text-white/45">{hint}</p>}
    </div>
  )
}

/** Fourchette en dollars (un seul montant si les deux bornes sont égales). */
function usdRange(min: number | null | undefined, max: number | null | undefined) {
  if (min === null || min === undefined || max === null || max === undefined) return '—'
  return min === max ? formatUsd(min) : `${formatUsd(min)} à ${formatUsd(max)}`
}

/** Vue d'ensemble : inscrits, activité, tokens, dette, marge, argent disponible, éléments à traiter. */
export function AdminOverview() {
  const supabase = useMemo(() => createClient(), [])
  const [stats, setStats] = useState<AdminDashboardStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const inFlight = useRef(false)

  // Une seule requête à la fois (l'actualisation automatique ne s'empile pas)
  const load = useCallback(() => {
    if (inFlight.current) return Promise.resolve()
    inFlight.current = true
    return supabase.rpc('admin_dashboard_stats').then(({ data, error: rpcError }) => {
      inFlight.current = false
      if (rpcError) setError(adminErrorMessage(rpcError))
      else {
        setStats(data)
        setError(null)
      }
      setIsRefreshing(false)
    })
  }, [supabase])

  // Mise à jour en continu : toutes les 10 s quand l'onglet est visible, et dès qu'on y revient
  useEffect(() => {
    void load()
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [load])

  const showToast = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 3000)
  }

  const signups = stats?.series.map((p) => ({ day: p.day, value: p.signups })) ?? []
  const calls = stats?.series.map((p) => ({ day: p.day, value: p.calls ?? 0 })) ?? []
  const isStep1Installed = Boolean(stats?.debt)
  const debt = stats?.debt
  const margin = stats?.margin
  const cash = stats?.cash ?? null
  const marginTone = (value: number | null | undefined) => (value != null && value < 0 ? 'text-red-300' : 'text-white')

  return (
    <div className="space-y-8" data-testid="admin-overview">
      <PageHeader
        title="Vue d’ensemble"
        subtitle={
          stats ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              Mis à jour à {formatTime(stats.generated_at)} · actualisation automatique toutes les 10 s
            </span>
          ) : (
            'Chargement…'
          )
        }
        actions={
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => {
              setIsRefreshing(true)
              void load()
            }}
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        }
      />

      <ErrorBox message={error} />

      {!stats && isRefreshing && (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-white/40" />
        </div>
      )}

      {stats && (
        <>
          <CashAlert cash={cash} debtUsd={debt?.amount_usd} />

          {!isStep1Installed && (
            <div className={`${CARD} flex items-start gap-3 border-amber-500/30 bg-amber-500/[0.06] p-4 text-sm`} data-testid="step1-missing">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <p className="font-bold text-amber-200">Le SQL de l’étape 1 n’est pas encore exécuté dans Supabase</p>
                <p className="mt-0.5 text-xs text-white/60">
                  Exécutez supabase/sql/admin_etape1_vue_ensemble.sql : la dette, la marge, les minutes d’appel et l’argent disponible
                  s’afficheront ensuite.
                </p>
              </div>
            </div>
          )}

          <Section title="En ce moment">
            <div className="grid grid-cols-3 gap-3">
              <StatTile label="En ligne" value={formatNumber(stats.users.online)} hint="membres connectés" accent={stats.users.online > 0} />
              <StatTile
                label="Appels en cours"
                value={stats.calls.available ? formatNumber(stats.calls.in_progress) : '—'}
                accent={(stats.calls.in_progress ?? 0) > 0}
              />
              <StatTile label="Inscrits" value={formatNumber(stats.users.total)} hint={`${formatNumber(stats.users.male)} hommes · ${formatNumber(stats.users.female)} femmes`} />
            </div>
          </Section>

          <Section title="Activité" link={{ href: '/admin/users', label: 'Voir les membres' }}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <PeriodTile
                label="Nouveaux inscrits"
                values={[stats.users.today, stats.users.d7, stats.users.d30]}
                hint={`${formatNumber(stats.users.suspended)} suspendus · ${formatNumber(stats.users.banned)} bannis`}
                testId="tile-signups"
              />
              <PeriodTile
                label="Appels"
                values={stats.calls.available ? [stats.calls.today, stats.calls.d7, stats.calls.d30] : [undefined, undefined, undefined]}
                hint={stats.calls.available ? `${formatNumber(stats.calls.attempts_today)} tentatives aujourd’hui` : undefined}
                testId="tile-calls"
              />
              <PeriodTile
                label="Minutes d’appel"
                values={[stats.calls.minutes_today, stats.calls.minutes_d7, stats.calls.minutes_d30]}
                hint={stats.calls.available ? `Durée moyenne : ${formatDuration(stats.calls.avg_duration_seconds)} (30 jours)` : undefined}
                testId="tile-minutes"
              />
            </div>
          </Section>

          <Section title="Installations de Karea">
            <AdminInstallStats refreshKey={stats.generated_at} />
          </Section>

          <Section title="Tokens">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stats.purchases.available ? (
                <StatTile label="Tokens achetés par les hommes" value={formatNumber(stats.purchases.tokens_month)} hint={`${formatNumber(stats.purchases.count_month)} achats ce mois`} />
              ) : (
                <ComingSoonTile label="Tokens achetés par les hommes" table="token_purchases" note="Paiement pas encore branché : aucun achat n’est enregistré." />
              )}
              <PeriodTile
                label="Tokens gagnés par les femmes"
                values={[stats.tokens?.earned_today, stats.tokens?.earned_d7, stats.tokens?.earned_d30]}
                testId="tile-earned"
              />
              <PeriodTile
                label="Cadeaux envoyés"
                values={[stats.tokens?.gifts_today, stats.tokens?.gifts_d7, stats.tokens?.gifts_d30]}
                hint={stats.tokens?.available ? `${formatNumber(stats.tokens.gift_tokens_d30)} tokens de cadeaux sur 30 jours` : undefined}
                testId="tile-gifts"
              />
            </div>
          </Section>

          <Section title="Argent (en dollars US)">
            <div className="grid gap-3 lg:grid-cols-3">
              <div className={`${CARD} p-4`} data-testid="debt-tile">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">La dette envers les femmes</p>
                {debt && debt.amount_usd !== null ? (
                  <>
                    <p className="mt-1.5 text-3xl font-black tabular-nums text-[#FF7AA8]">{formatUsd(debt.amount_usd)}</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {formatNumber(debt.female_tokens)} tokens détenus par les femmes × {formatUsdRate(debt.rate_usd)} par token (taux de retrait)
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1.5 text-lg font-black text-white/60">{debt ? 'Taux de retrait non défini' : '—'}</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {debt ? `${formatNumber(debt.female_tokens)} tokens détenus par les femmes · ajoutez withdrawal_rate_usd dans app_config` : 'SQL de l’étape 1 à exécuter'}
                    </p>
                  </>
                )}
              </div>

              <div className={`${CARD} p-4`} data-testid="margin-tile">
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">Marge estimée · 30 jours</p>
                {margin?.available ? (
                  <>
                    <p className={`mt-1.5 text-xl font-black tabular-nums ${marginTone(margin.d30.min_usd)}`}>{usdRange(margin.d30.min_usd, margin.d30.max_usd)}</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      Depuis le début : <span className={marginTone(margin.total.min_usd)}>{usdRange(margin.total.min_usd, margin.total.max_usd)}</span>
                    </p>
                    <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                      {formatNumber(margin.d30.spent_tokens)} tokens dépensés par les hommes × {formatUsdRate(margin.price_per_token_min)} à {formatUsdRate(margin.price_per_token_max)} (prix d’un token selon les packs),
                      moins {formatNumber(margin.d30.earned_tokens)} tokens gagnés par les femmes × {formatUsdRate(margin.rate_usd)}.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1.5 text-lg font-black text-white/60">Non calculable</p>
                    <p className="mt-0.5 text-[11px] text-white/45">
                      {!margin
                        ? 'SQL de l’étape 1 à exécuter'
                        : margin.rate_usd === null
                          ? 'Taux de retrait manquant dans app_config'
                          : 'Aucun pack actif en dollars dans token_packs'}
                    </p>
                  </>
                )}
              </div>

              <CashTile
                cash={cash}
                debtUsd={debt?.amount_usd ?? null}
                enabled={Boolean(stats.debt)}
                onSaved={(message) => {
                  showToast(message)
                  void load()
                }}
              />
            </div>
          </Section>

          <Section title="À traiter">
            <div className="grid grid-cols-3 gap-3">
              <Link href="/admin/verifications" className="block rounded-3xl focus-visible:outline-2 focus-visible:outline-[#FD6C5D]">
                <StatTile label="Selfies à vérifier" value={formatNumber(stats.verifications.pending)} hint={`${formatNumber(stats.verifications.verified)} validés`} accent={stats.verifications.pending > 0} />
              </Link>
              <Link href="/admin/reports" className="block rounded-3xl focus-visible:outline-2 focus-visible:outline-[#FD6C5D]">
                <StatTile
                  label="Signalements"
                  value={formatNumber(stats.reports.open)}
                  hint={stats.reports.open_minor > 0 ? `dont ${formatNumber(stats.reports.open_minor)} « mineur »` : 'à traiter'}
                  accent={stats.reports.open > 0}
                />
              </Link>
              {stats.withdrawals.available ? (
                <StatTile label="Retraits en attente" value={formatNumber(stats.withdrawals.pending_count)} />
              ) : (
                <ComingSoonTile label="Retraits en attente" table="withdrawals" note="Retraits pas encore branchés." />
              )}
            </div>
          </Section>

          <Section title="Évolution sur 30 jours">
            <div className="grid gap-3 lg:grid-cols-2">
              <DailyColumnChart title="Inscriptions" total={`${formatNumber(signups.reduce((s, p) => s + p.value, 0))} au total`} points={signups} />
              {stats.calls.available ? (
                <DailyColumnChart title="Appels" total={`${formatNumber(calls.reduce((s, p) => s + p.value, 0))} au total`} points={calls} />
              ) : (
                <ComingSoonTile label="Appels sur 30 jours" table="call_sessions" />
              )}
            </div>
          </Section>

          <CountryBars rows={stats.users.by_country} />
        </>
      )}

      <Toast message={toast} />
    </div>
  )
}
