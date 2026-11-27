'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRight, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatDuration, formatNumber } from '@/lib/admin/format'
import type { AdminDashboardStats } from '@/types/database'
import { BTN_GHOST, CARD, ComingSoonTile, ErrorBox, PageHeader, StatTile } from './ui'
import { CountryBars, DailyColumnChart } from './charts'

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

/** Vue d'ensemble : utilisateurs, appels, argent, vérifications, signalements, évolution sur 30 jours. */
export function AdminOverview() {
  const supabase = useMemo(() => createClient(), [])
  const [stats, setStats] = useState<AdminDashboardStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const load = useCallback(
    () =>
      supabase.rpc('admin_dashboard_stats').then(({ data, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setStats(data)
          setError(null)
        }
        setIsLoading(false)
      }),
    [supabase]
  )

  useEffect(() => {
    void load()
  }, [load])

  const signups = stats?.series.map((p) => ({ day: p.day, value: p.signups })) ?? []
  const calls = stats?.series.map((p) => ({ day: p.day, value: p.calls ?? 0 })) ?? []

  return (
    <div className="space-y-8" data-testid="admin-overview">
      <PageHeader
        title="Vue d’ensemble"
        subtitle={stats ? `Mis à jour le ${formatDateTime(stats.generated_at)}` : 'Chargement…'}
        actions={
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => {
              setIsLoading(true)
              void load()
            }}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        }
      />

      <ErrorBox message={error} />

      {!stats && isLoading && (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-white/40" />
        </div>
      )}

      {stats && (
        <>
          {stats.missing_tables.length > 0 && (
            <div className={`${CARD} flex items-start gap-3 border-amber-500/30 bg-amber-500/[0.06] p-4 text-sm`} data-testid="missing-tables">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <p className="font-bold text-amber-200">Certaines données ne sont pas encore disponibles</p>
                <p className="mt-0.5 text-xs text-white/60">Tables manquantes dans Supabase : {stats.missing_tables.join(', ')}.</p>
              </div>
            </div>
          )}

          <Section title="Utilisateurs" link={{ href: '/admin/users', label: 'Voir tous' }}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Total" value={formatNumber(stats.users.total)} hint={`${formatNumber(stats.users.male)} hommes · ${formatNumber(stats.users.female)} femmes`} accent />
              <StatTile label="En ligne maintenant" value={formatNumber(stats.users.online)} />
              <StatTile label="Inscrits aujourd’hui" value={formatNumber(stats.users.today)} hint={`${formatNumber(stats.users.week)} cette semaine`} />
              <StatTile label="Inscrits ce mois" value={formatNumber(stats.users.month)} hint={`${formatNumber(stats.users.suspended)} suspendus · ${formatNumber(stats.users.banned)} bannis`} />
            </div>
          </Section>

          <Section title="Appels">
            {stats.calls.available ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatTile label="Aujourd’hui" value={formatNumber(stats.calls.today)} hint={`${formatNumber(stats.calls.attempts_today)} tentatives`} />
                <StatTile label="Cette semaine" value={formatNumber(stats.calls.week)} hint={`${formatNumber(stats.calls.month)} ce mois`} />
                <StatTile label="Durée moyenne" value={formatDuration(stats.calls.avg_duration_seconds)} hint="sur 30 jours" />
                <StatTile label="En cours" value={formatNumber(stats.calls.in_progress)} accent={(stats.calls.in_progress ?? 0) > 0} />
              </div>
            ) : (
              <ComingSoonTile label="Appels" table="call_sessions" />
            )}
          </Section>

          <Section title="Argent">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {stats.money.available ? (
                <>
                  <StatTile label="Revenus du mois" value={`${formatNumber(stats.money.revenue_month)} t`} hint={`${formatNumber(stats.money.revenue_total)} tokens au total (commission)`} accent />
                  <StatTile label="Crédits dépensés" value={`${formatNumber(stats.money.spent_month)} t`} hint={`ce mois · ${formatNumber(stats.money.earnings_month)} t reversés aux femmes`} />
                </>
              ) : (
                <ComingSoonTile label="Revenus" table="transactions" />
              )}
              {stats.purchases.available ? (
                <StatTile label="Crédits achetés" value={`${formatNumber(stats.purchases.tokens_month)} t`} hint={`${formatNumber(stats.purchases.count_month)} achats ce mois`} />
              ) : (
                <ComingSoonTile label="Crédits achetés" table="token_purchases" />
              )}
              {stats.withdrawals.available ? (
                <StatTile label="Retraits en attente" value={formatNumber(stats.withdrawals.pending_count)} hint={`${formatNumber(stats.withdrawals.pending_amount)} à payer`} />
              ) : (
                <ComingSoonTile label="Retraits en attente" table="withdrawals" />
              )}
            </div>
          </Section>

          <div className="grid gap-8 md:grid-cols-2">
            <Section title="Vérifications (femmes)" link={{ href: '/admin/verifications', label: 'Examiner' }}>
              <div className="grid grid-cols-3 gap-3">
                <StatTile label="En attente" value={formatNumber(stats.verifications.pending)} accent={stats.verifications.pending > 0} />
                <StatTile label="Validées" value={formatNumber(stats.verifications.verified)} />
                <StatTile label="Refusées" value={formatNumber(stats.verifications.rejected)} />
              </div>
            </Section>
            <Section title="Signalements" link={{ href: '/admin/reports', label: 'Traiter' }}>
              <div className="grid grid-cols-3 gap-3">
                <StatTile label="Ouverts" value={formatNumber(stats.reports.open)} accent={stats.reports.open > 0} />
                <StatTile label="« Mineur »" value={formatNumber(stats.reports.open_minor)} hint="ouverts" />
                <StatTile label="Profils à 3+" value={formatNumber(stats.reports.flagged_profiles)} hint="signalements ouverts" />
              </div>
            </Section>
          </div>

          <Section title="Évolution">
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
    </div>
  )
}
