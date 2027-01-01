'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Info, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatNumber, formatUsd, formatUsdRate } from '@/lib/admin/format'
import type { AdminFemaleTaskStats, AdminFinanceMarginPeriod, AdminFinanceStats, AdminReferralStats } from '@/types/database'
import { AdminReferrals } from './AdminReferrals'
import { AdminSaspayPayments } from './AdminSaspayPayments'
import { AdminWelcomeBonuses } from './AdminWelcomeBonuses'
import { AdminNewMen } from './AdminNewMen'
import { CashAlert, CashTile } from './cash'
import { DailyColumnChart } from './charts'
import { BTN_GHOST, CARD, ErrorBox, PageHeader, StatTile, Toast } from './ui'

type Days = 7 | 30

/** « 120,00 $ à 340,00 $ » (fourchette de marge estimée). */
const range = (p: AdminFinanceMarginPeriod) =>
  p.min_usd === null || p.max_usd === null ? '—' : p.min_usd === p.max_usd ? formatUsd(p.min_usd) : `${formatUsd(p.min_usd)} à ${formatUsd(p.max_usd)}`

/** Une colonne de la marge : sur la période choisie ou depuis le début. */
function MarginColumn({ title, period, real, rateUsd }: { title: string; period: AdminFinanceMarginPeriod; real: boolean; rateUsd: number | null }) {
  const womenUsd = rateUsd !== null ? Number(period.earned_tokens) * rateUsd : null
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">{title}</p>
      <p className="mt-1.5 text-xl font-black tabular-nums" data-testid="margin-value">
        {real ? formatUsd(period.real_usd) : range(period)}
      </p>
      <dl className="mt-2 space-y-1 text-xs text-white/60">
        {real && (
          <div className="flex justify-between gap-3">
            <dt>Achats encaissés</dt>
            <dd className="tabular-nums text-white/80">{formatUsd(period.revenue_usd)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt>Tokens dépensés par les hommes</dt>
          <dd className="tabular-nums text-white/80">{formatNumber(period.spent_tokens)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Tokens gagnés par les femmes</dt>
          <dd className="tabular-nums text-white/80">{formatNumber(period.earned_tokens)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Valeur de leur part (à payer)</dt>
          <dd className="tabular-nums text-white/80">{formatUsd(womenUsd)}</dd>
        </div>
      </dl>
    </div>
  )
}

/** Finances : dette envers les femmes, marge, argent disponible, tokens en circulation (tout en dollars). */
export function AdminFinances() {
  const supabase = useMemo(() => createClient(), [])
  const [days, setDays] = useState<Days>(30)
  const [stats, setStats] = useState<AdminFinanceStats | null>(null)
  // Bonus tâches des femmes (taches_femmes.sql), enregistrés à part des transactions
  const [taskStats, setTaskStats] = useState<AdminFemaleTaskStats | null>(null)
  // Bonus parrainage (parrainage_femmes.sql), enregistrés à part des transactions
  const [referralStats, setReferralStats] = useState<AdminReferralStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [toast, setToast] = useState<string | null>(null)
  const [showAllCash, setShowAllCash] = useState(false)

  const load = useCallback(
    () =>
      Promise.all([
        supabase.rpc('admin_finance_stats', { p_days: days }),
        supabase.rpc('admin_female_task_stats', { p_days: days }),
        supabase.rpc('admin_referral_stats', { p_days: days }),
      ]).then(
        ([{ data, error: rpcError }, tasksResult, referralResult]) => {
          if (rpcError) setError(adminErrorMessage(rpcError))
          else {
            setStats(data)
            setError(null)
          }
          // Sans bloquer le reste de la page si les tâches ne répondent pas
          if (tasksResult.error) {
            console.error('[finances] Bonus tâches indisponibles :', tasksResult.error)
            setTaskStats(null)
          } else setTaskStats(tasksResult.data)
          if (referralResult.error) {
            console.error('[finances] Bonus parrainage indisponibles :', referralResult.error)
            setReferralStats(null)
          } else setReferralStats(referralResult.data)
          setIsLoading(false)
        }
      ),
    [supabase, days]
  )

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const flash = (message: string) => {
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
  }

  const periodLabel = `${days} derniers jours`
  const series = stats?.series ?? []
  const pick = (key: 'spent_calls' | 'spent_gifts' | 'earned' | 'admin_added') => series.map((p) => ({ day: p.day, value: Number(p[key] ?? 0) }))
  const sum = (points: { value: number }[]) => points.reduce((s, p) => s + p.value, 0)
  const charts = [
    { key: 'calls', title: 'Tokens dépensés en appels', points: pick('spent_calls') },
    { key: 'gifts', title: 'Tokens dépensés en cadeaux', points: pick('spent_gifts') },
    { key: 'earned', title: 'Tokens gagnés par les femmes', points: pick('earned') },
    { key: 'admin', title: 'Tokens ajoutés par l’admin', points: pick('admin_added') },
  ]

  const debt = stats?.debt
  const margin = stats?.margin
  const isReal = margin?.mode === 'real'
  const totals = stats?.totals
  const period = stats?.period
  const circulation = stats?.circulation
  const cashHistory = stats?.cash_history ?? []
  const visibleCash = showAllCash ? cashHistory : cashHistory.slice(0, 8)

  return (
    <div className="space-y-5" data-testid="admin-finances">
      <PageHeader
        title="Finances"
        subtitle="Tout en dollars US. Le taux de retrait vient de app_config (withdrawal_rate_usd), les prix des packs de token_packs."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-0.5" role="group" aria-label="Période">
              {([7, 30] as Days[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={days === d}
                  onClick={() => {
                    if (d === days) return
                    setIsLoading(true)
                    setDays(d)
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${days === d ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white'}`}
                  data-testid={`finance-days-${d}`}
                >
                  {d} jours
                </button>
              ))}
            </div>
            <button type="button" className={BTN_GHOST} onClick={refresh} disabled={isLoading} aria-label="Actualiser">
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
      />

      <ErrorBox message={error} />

      {!stats && isLoading && (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      )}

      {stats && (
        <div className={`space-y-5 ${isLoading ? 'opacity-60' : ''}`}>
          <CashAlert cash={stats.cash} debtUsd={debt?.amount_usd} />

          {/* Dette et argent disponible */}
          <div className="grid gap-3 md:grid-cols-2">
            <div data-testid="finance-debt">
              <StatTile
                label="Dette envers les femmes"
                value={debt?.amount_usd != null ? formatUsd(debt.amount_usd) : '—'}
                accent
                hint={
                  debt?.rate_usd != null
                    ? `${formatNumber(debt.female_tokens)} tokens gagnés × ${formatUsdRate(debt.rate_usd)} (taux de retrait)`
                    : 'withdrawal_rate_usd absent de app_config : dette non calculable.'
                }
              />
            </div>
            <CashTile cash={stats.cash} debtUsd={debt?.amount_usd ?? null} enabled onSaved={(m) => { flash(m); refresh() }} />
          </div>

          {/* Marge */}
          <section className={`${CARD} p-4 sm:p-5`} data-testid="finance-margin">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">{isReal ? 'Marge réelle' : 'Marge estimée (fourchette)'}</h2>
                <p className="text-[11px] text-white/45">
                  {isReal
                    ? 'Achats encaissés moins la part des femmes (tokens gagnés × taux de retrait).'
                    : 'Tokens dépensés par les hommes, valorisés au prix des packs, moins la part des femmes.'}
                </p>
              </div>
            </div>

            {!isReal && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-semibold text-amber-100" data-testid="margin-estimate-notice">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                Estimation : les achats réels ne sont pas encore enregistrés
              </p>
            )}

            {margin && !margin.available ? (
              <p className="mt-3 text-xs text-white/55">
                Marge non calculable : il faut un withdrawal_rate_usd dans app_config et au moins un pack actif en dollars dans token_packs.
              </p>
            ) : (
              margin && (
                <>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <MarginColumn title={`Sur les ${days} derniers jours`} period={margin.period} real={isReal} rateUsd={margin.rate_usd} />
                    <MarginColumn title="Depuis le début" period={margin.total} real={isReal} rateUsd={margin.rate_usd} />
                  </div>
                  {!isReal && (
                    <p className="mt-3 text-[11px] leading-relaxed text-white/45">
                      Minimum : tous les tokens achetés au pack le moins cher par token ({formatUsdRate(margin.price_per_token_min)} le token). Maximum : au pack le plus
                      cher par token ({formatUsdRate(margin.price_per_token_max)} le token). Les tokens offerts (ajouts de l’admin, bonus) sont comptés comme s’ils avaient
                      été achetés.
                    </p>
                  )}
                </>
              )
            )}
          </section>

          {/* Paiements SasPay (achats de tokens de la boutique) */}
          <AdminSaspayPayments />

          {/* Bonus de bienvenue des femmes (bonus_bienvenue_femmes.sql) */}
          <AdminWelcomeBonuses />

          {/* Parrainages : qui a invité qui, statut et crédits versés (parrainage_admin.sql) */}
          <AdminReferrals />

          {/* Nouveaux hommes : minute offerte et messages d'accueil (minute_offerte_hommes.sql, messages_accueil_femmes.sql) */}
          <AdminNewMen />

          {/* Historique de l'argent disponible */}
          <section className={`${CARD} p-4 sm:p-5`} data-testid="cash-history">
            <h2 className="text-sm font-bold">Historique des saisies de l’argent disponible</h2>
            {cashHistory.length === 0 ? (
              <p className="mt-2 text-xs text-white/50">Aucune saisie pour l’instant.</p>
            ) : (
              <>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-xs">
                    <thead className="text-[10px] uppercase tracking-wider text-white/40">
                      <tr>
                        <th className="py-1.5 pe-3 font-bold">Date</th>
                        <th className="py-1.5 pe-3 text-end font-bold">Montant</th>
                        <th className="py-1.5 pe-3 font-bold">Note</th>
                        <th className="py-1.5 font-bold">Saisi par</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {visibleCash.map((h) => (
                        <tr key={h.id} data-testid="cash-history-row">
                          <td className="whitespace-nowrap py-2 pe-3 text-white/60">{formatDateTime(h.created_at)}</td>
                          <td className="whitespace-nowrap py-2 pe-3 text-end font-bold tabular-nums">{formatUsd(h.amount_usd)}</td>
                          <td className="py-2 pe-3 text-white/70">{h.note || '—'}</td>
                          <td className="py-2 text-white/50">{h.created_by?.replace(/\s*<[^>]*>\s*$/, '') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {cashHistory.length > visibleCash.length && (
                  <button type="button" onClick={() => setShowAllCash(true)} className="mt-2 text-[11px] font-semibold text-white/55 hover:text-white cursor-pointer">
                    Tout afficher ({cashHistory.length} saisies)
                  </button>
                )}
              </>
            )}
          </section>

          {/* Tokens en circulation */}
          {circulation && totals && period && (
            <section data-testid="finance-circulation">
              <h2 className="mb-2 text-sm font-bold">Tokens</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatTile label="Chez les hommes" value={formatNumber(circulation.men_balance)} hint="Solde pas encore dépensé" />
                <StatTile
                  label="Chez les femmes"
                  value={formatNumber(circulation.women_earned)}
                  hint={
                    Number(circulation.women_balance) > 0
                      ? `Gagnés, pas encore retirés (+ ${formatNumber(circulation.women_balance)} en solde d’achat)`
                      : 'Gagnés, pas encore retirés'
                  }
                />
                <StatTile label="Dépensés en appels" value={formatNumber(totals.spent_calls)} hint={`Depuis le début · ${formatNumber(period.spent_calls)} sur ${days} j`} />
                <StatTile label="Dépensés en cadeaux" value={formatNumber(totals.spent_gifts)} hint={`Depuis le début · ${formatNumber(period.spent_gifts)} sur ${days} j`} />
                <StatTile
                  label="Ajoutés à la main par l’admin"
                  value={formatNumber(totals.admin_added)}
                  hint={`${formatNumber(period.admin_added)} sur ${days} j${Number(totals.admin_removed) !== 0 ? ` · ${formatNumber(Math.abs(Number(totals.admin_removed)))} retirés` : ''}`}
                />
                {Number(totals.spent_unlocks) > 0 && (
                  <StatTile label="Dépensés en déblocages" value={formatNumber(totals.spent_unlocks)} hint={`Depuis le début · ${formatNumber(period.spent_unlocks)} sur ${days} j`} />
                )}
                {Number(totals.bonus) > 0 && <StatTile label="Bonus quotidiens" value={formatNumber(totals.bonus)} hint={`${formatNumber(period.bonus)} sur ${days} j`} />}
                {taskStats && (
                  <div data-testid="finance-task-bonus">
                    <StatTile
                      label="Bonus tâches"
                      value={formatNumber(taskStats.total_credits)}
                      hint={`${formatNumber(taskStats.period_credits)} sur ${days} j · ${formatNumber(taskStats.period_claims)} réclamation(s) · ${formatNumber(taskStats.period_women)} femme(s). Ajoutés à leurs crédits retirables, à part des gains d’appels.`}
                    />
                  </div>
                )}
                {referralStats && (
                  <div data-testid="finance-referral-bonus">
                    <StatTile
                      label="Bonus parrainage"
                      value={formatNumber(referralStats.total_credits)}
                      hint={`${formatNumber(referralStats.period_credits)} sur ${days} j · ${formatNumber(referralStats.period_women)} marraine(s) · ${formatNumber(referralStats.referrals_verified)} filleule(s) vérifiée(s), dont ${formatNumber(referralStats.referrals_active)} encore en cours${referralStats.referrals_pending > 0 ? ` · ${formatNumber(referralStats.referrals_pending)} en attente de vérification` : ''}. Payés par Karea (${formatNumber(referralStats.percent)} % pendant ${formatNumber(referralStats.bonus_days)} jours), ajoutés aux crédits retirables, à part des gains d’appels.`}
                    />
                  </div>
                )}
                {Number(circulation.other_balance) > 0 && (
                  <StatTile label="Comptes sans genre" value={formatNumber(circulation.other_balance)} hint="Solde de comptes sans genre renseigné" />
                )}
              </div>
            </section>
          )}

          {/* Évolution par jour */}
          <section data-testid="finance-charts">
            <h2 className="mb-2 text-sm font-bold">Par jour · {periodLabel}</h2>
            <div className="grid gap-3 lg:grid-cols-2">
              {charts.map((c) => (
                <DailyColumnChart
                  key={`${c.key}-${days}`}
                  title={c.title}
                  total={`${formatNumber(sum(c.points))} au total`}
                  points={c.points}
                  periodLabel={periodLabel}
                  testId={`finance-chart-${c.key}`}
                />
              ))}
            </div>
          </section>

          <p className="text-[11px] text-white/35">Calculé le {formatDateTime(stats.generated_at)}.</p>
        </div>
      )}

      <Toast message={toast} />
    </div>
  )
}
