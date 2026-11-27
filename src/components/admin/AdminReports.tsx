'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertOctagon, Ban, CheckCheck, Flag, Loader2, PhoneCall, ShieldAlert, Timer, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { REPORT_ACTION_LABELS, REPORT_REASON_LABELS, SUSPENSION_DURATIONS, adminErrorMessage, formatDateTime } from '@/lib/admin/format'
import type { AdminReportAction, AdminReportRow } from '@/types/database'
import { AccountStatusBadge, Badge, BTN_DANGER, BTN_GHOST, BTN_WARNING, CARD, ConfirmDialog, EmptyState, ErrorBox, PageHeader, Pagination, Toast, UserAvatar } from './ui'

const PAGE_SIZE = 30
const TABS = [
  { key: 'open', label: 'Ouverts' },
  { key: 'resolved', label: 'Traités' },
  { key: 'dismissed', label: 'Rejetés' },
  { key: 'all', label: 'Tous' },
] as const
type Tab = (typeof TABS)[number]['key']

const ACTIONS: Record<AdminReportAction, { title: string; label: string; tone: 'primary' | 'danger' | 'warning'; reason: 'required' | 'optional'; message: string }> = {
  dismiss: { title: 'Rejeter le signalement', label: 'Rejeter', tone: 'primary', reason: 'optional', message: 'Signalement rejeté.' },
  resolve: { title: 'Classer sans sanction', label: 'Classer', tone: 'primary', reason: 'optional', message: 'Signalement classé.' },
  warn: { title: 'Avertir la personne signalée', label: 'Avertir', tone: 'warning', reason: 'required', message: 'Avertissement envoyé, signalement traité.' },
  suspend: { title: 'Suspendre la personne signalée', label: 'Suspendre', tone: 'warning', reason: 'required', message: 'Compte suspendu, signalement traité.' },
  ban: { title: 'Bannir la personne signalée', label: 'Bannir', tone: 'danger', reason: 'required', message: 'Compte banni, signalement traité.' },
}

/** Signalements : « mineur » ouverts en premier, puis les plus récents ; actions rapides. */
export function AdminReports() {
  const supabase = useMemo(() => createClient(), [])
  const [tab, setTab] = useState<Tab>('open')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<AdminReportRow[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ report: AdminReportRow; action: AdminReportAction } | null>(null)
  const [days, setDays] = useState(7)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_reports', { p_status: tab, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE }).then(({ data, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setRows(data ?? [])
          setTotal(Number(data?.[0]?.total_count ?? 0))
          setError(null)
        }
        setIsLoading(false)
      }),
    [supabase, tab, page]
  )

  useEffect(() => {
    void load()
  }, [load])

  const flash = (message: string) => {
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
  }

  const quick = (report: AdminReportRow, action: AdminReportAction) => {
    setDays(7)
    setPending({ report, action })
  }

  const config = pending ? ACTIONS[pending.action] : null

  return (
    <div data-testid="admin-reports">
      <PageHeader title="Signalements" subtitle="Les signalements « Mineur » ouverts sont toujours en tête de liste." />

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setIsLoading(true)
              setPage(0)
              setTab(t.key)
            }}
            className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${tab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorBox message={error} />

      {isLoading && rows.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState>{tab === 'open' ? 'Aucun signalement ouvert. 🎉' : 'Aucun signalement dans cette catégorie.'}</EmptyState>
      ) : (
        <ul className={`space-y-3 ${isLoading ? 'opacity-60' : ''}`}>
          {rows.map((r) => {
            const isMinor = r.reason === 'minor'
            const flagged = Number(r.reported_open_reports) >= 3
            return (
              <li
                key={r.id}
                className={`${CARD} p-4 ${isMinor && r.status === 'open' ? 'border-red-500/50 bg-red-500/[0.05]' : flagged && r.status === 'open' ? 'border-amber-500/40' : ''}`}
                data-testid="admin-report"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <Link href={`/admin/users/${r.reported_id}`} className="flex min-w-0 items-center gap-3">
                    <UserAvatar url={r.reported_avatar} name={r.reported_name} size={44} />
                    <div className="min-w-0">
                      <p className="truncate font-bold hover:underline">{r.reported_name || 'Sans pseudo'}</p>
                      <p className="text-[11px] text-white/45">{r.reported_gender === 'female' ? 'Femme' : 'Homme'} · fiche du membre</p>
                    </div>
                  </Link>
                  <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5">
                    <AccountStatusBadge status={r.reported_account_status} />
                    {flagged && (
                      <span data-testid="flagged-profile">
                        <Badge tone="red" className="ring-1 ring-red-500/40">
                          <AlertOctagon className="h-3 w-3" />
                          {r.reported_open_reports} signalements ouverts
                        </Badge>
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={isMinor ? 'red' : 'pink'}>
                    {isMinor ? <AlertOctagon className="h-3 w-3" /> : <Flag className="h-3 w-3" />}
                    {REPORT_REASON_LABELS[r.reason]}
                  </Badge>
                  {r.call_session_id && (
                    <Badge>
                      <PhoneCall className="h-3 w-3" />
                      Pendant un appel
                    </Badge>
                  )}
                  {r.status !== 'open' && (
                    <Badge tone={r.status === 'dismissed' ? 'neutral' : 'green'}>
                      {r.resolution ? REPORT_ACTION_LABELS[r.resolution as AdminReportAction] ?? 'Traité' : r.status === 'dismissed' ? 'Rejeté' : 'Traité'}
                      {r.handled_at ? ` · ${formatDateTime(r.handled_at)}` : ''}
                    </Badge>
                  )}
                  <span className="ms-auto text-white/40">{formatDateTime(r.created_at)}</span>
                </div>

                {r.details && <p className="mt-2 whitespace-pre-line rounded-xl bg-black/25 p-3 text-sm text-white/80">{r.details}</p>}
                <p className="mt-2 text-[11px] text-white/40">
                  Signalé par{' '}
                  {r.reporter_id ? (
                    <Link href={`/admin/users/${r.reporter_id}`} className="text-white/65 hover:underline">{r.reporter_name || 'un membre'}</Link>
                  ) : (
                    'un compte supprimé'
                  )}
                </p>

                {r.status === 'open' && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                    <button type="button" className={BTN_GHOST} onClick={() => quick(r, 'dismiss')} data-testid="report-dismiss">
                      <X className="h-4 w-4" />
                      Rejeter
                    </button>
                    <button type="button" className={BTN_GHOST} onClick={() => quick(r, 'resolve')}>
                      <CheckCheck className="h-4 w-4" />
                      Classer
                    </button>
                    <button type="button" className={BTN_WARNING} onClick={() => quick(r, 'warn')} data-testid="report-warn">
                      <ShieldAlert className="h-4 w-4" />
                      Avertir
                    </button>
                    <button type="button" className={BTN_WARNING} onClick={() => quick(r, 'suspend')} data-testid="report-suspend">
                      <Timer className="h-4 w-4" />
                      Suspendre
                    </button>
                    <button type="button" className={BTN_DANGER} onClick={() => quick(r, 'ban')} data-testid="report-ban">
                      <Ban className="h-4 w-4" />
                      Bannir
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={(p) => { setIsLoading(true); setPage(p) }} />

      {pending && config && (
        <ConfirmDialog
          title={config.title}
          description={
            <>
              <span className="font-semibold text-white">{pending.report.reported_name || 'Ce membre'}</span> — {REPORT_REASON_LABELS[pending.report.reason]}.{' '}
              {pending.action === 'dismiss' || pending.action === 'resolve'
                ? 'Le signalement sera marqué comme traité, sans sanction.'
                : 'La sanction est appliquée et le signalement marqué comme traité.'}
            </>
          }
          confirmLabel={config.label}
          tone={config.tone}
          reason={config.reason}
          reasonPlaceholder={pending.action === 'warn' || pending.action === 'suspend' || pending.action === 'ban' ? 'Motif (visible par le membre)' : 'Motif (visible dans le journal)'}
          onConfirm={async (reason) => {
            const { error: rpcError } = await supabase.rpc('admin_handle_report', {
              p_report_id: pending.report.id,
              p_action: pending.action,
              p_reason: reason || null,
              p_days: pending.action === 'suspend' ? days : null,
            })
            if (rpcError) throw rpcError
            setPending(null)
            flash(config.message)
            setIsLoading(true)
            await load()
          }}
          onClose={() => setPending(null)}
        >
          {pending.action === 'suspend' && (
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Durée">
              {SUSPENSION_DURATIONS.map((d) => (
                <button
                  key={d.days}
                  type="button"
                  role="radio"
                  aria-checked={days === d.days}
                  onClick={() => setDays(d.days)}
                  className={`rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${days === d.days ? 'border-amber-400 bg-amber-500/15 text-amber-200' : 'border-white/10 bg-white/[0.04] text-white/70'}`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          )}
        </ConfirmDialog>
      )}

      <Toast message={toast} />
    </div>
  )
}
