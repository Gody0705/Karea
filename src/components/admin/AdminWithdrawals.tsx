'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, Smartphone, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, countryName, formatDateTime, formatNumber, formatUsd, formatUsdRate } from '@/lib/admin/format'
import { WITHDRAWAL_METHODS, WITHDRAWAL_METHOD_LABELS, WITHDRAWAL_STATUS_LABELS, formatPhone, formatWithdrawalAmount, mobileMoneyCountry } from '@/lib/withdrawals'
import type { AdminWithdrawalList, AdminWithdrawalRow, WithdrawalMethod, WithdrawalStatus } from '@/types/database'
import { BTN_DANGER, BTN_PRIMARY, Badge, CARD, ConfirmDialog, EmptyState, ErrorBox, PageHeader, StatTile, Toast, UserAvatar } from './ui'

type Tab = WithdrawalStatus | 'all'
const TABS: { key: Tab; label: string }[] = [
  { key: 'pending', label: 'À payer' },
  { key: 'paid', label: 'Payées' },
  { key: 'rejected', label: 'Refusées' },
  { key: 'all', label: 'Toutes' },
]

const STATUS_TONES: Record<WithdrawalStatus, 'amber' | 'green' | 'red'> = { pending: 'amber', paid: 'green', rejected: 'red' }

/** Pseudo seul, à partir d'un libellé « Pseudo <e-mail> ». */
const shortLabel = (label: string | null | undefined) => (label ? label.replace(/\s*<[^>]*>\s*$/, '') || label : null)

function MethodLogo({ method }: { method: WithdrawalMethod }) {
  if (method === 'mobile_money') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15">
        <Smartphone className="h-4 w-4 text-emerald-300" />
      </span>
    )
  }
  const logo = WITHDRAWAL_METHODS.find((m) => m.key === method)?.logo ?? ''
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl ${method === 'binance' ? 'bg-[#181A20]' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- petit logo SVG local */}
      <img src={logo} alt="" className={method === 'binance' ? 'h-5 w-5' : 'h-8 w-8'} />
    </span>
  )
}

/** Information de paiement, avec un bouton pour la copier. */
function CopyField({ label, value, display, onCopied }: { label: string; value: string; display?: string; onCopied: (label: string) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      onCopied(label)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Presse-papiers indisponible : l'information reste lisible et sélectionnable
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2" data-testid="withdrawal-field">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">{label}</p>
        <p className="select-all break-all font-mono text-sm font-semibold text-white" data-testid="withdrawal-field-value">
          {display ?? value}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] p-2 text-white/70 hover:bg-white/[0.1] hover:text-white cursor-pointer"
        aria-label={`Copier : ${label}`}
      >
        {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  )
}

/** Retraits : la femme demande, l'équipe paie à la main puis marque la demande « payée » (ou la refuse). */
export function AdminWithdrawals() {
  const supabase = useMemo(() => createClient(), [])
  const [tab, setTab] = useState<Tab>('pending')
  const [list, setList] = useState<AdminWithdrawalList | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [action, setAction] = useState<{ row: AdminWithdrawalRow; kind: 'paid' | 'rejected' } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // Bonus de bienvenue : numéro déjà utilisé par un AUTRE compte qui a reçu le bonus (l'admin décide avant de payer)
  const [sharedPhones, setSharedPhones] = useState<Record<string, { user_id: string; label: string | null }[]>>({})

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_withdrawals', { p_status: tab, p_limit: 200 }).then(async ({ data, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setList(data)
          setError(null)
          const ids = (data?.items ?? []).filter((row) => row.method === 'mobile_money').map((row) => row.id)
          const { data: flags, error: flagsError } = ids.length
            ? await supabase.rpc('admin_welcome_bonus_withdrawal_flags', { p_withdrawal_ids: ids })
            : { data: [], error: null }
          if (flagsError) console.warn('[retraits] Contrôle du bonus de bienvenue indisponible :', flagsError.message)
          setSharedPhones(Object.fromEntries((flags ?? []).map((flag) => [flag.withdrawal_id, flag.shared_with])))
        }
        setIsLoading(false)
      }),
    [supabase, tab]
  )

  useEffect(() => {
    void load()
  }, [load])

  const flash = (message: string) => {
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3000)
  }

  const counts = list?.counts
  const rows = list?.items ?? []
  const tabCount = (key: Tab) => (counts ? (key === 'all' ? counts.pending + counts.paid + counts.rejected : counts[key]) : null)

  return (
    <div data-testid="admin-withdrawals">
      <PageHeader
        title="Retraits"
        subtitle="Payez la femme à la main avec les informations ci-dessous, puis marquez la demande comme payée. Un refus lui rend ses tokens."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="À payer" value={counts ? formatNumber(counts.pending) : '—'} accent />
        <StatTile label="Montant à payer" value={counts ? formatUsd(counts.pending_amount) : '—'} />
        <StatTile label="Payées" value={counts ? formatNumber(counts.paid) : '—'} />
        <StatTile label="Refusées" value={counts ? formatNumber(counts.rejected) : '—'} />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist" aria-label="Statut des retraits">
        {TABS.map((t) => {
          const count = tabCount(t.key)
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                if (tab === t.key) return
                setIsLoading(true)
                setTab(t.key)
              }}
              className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${tab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'}`}
              data-testid={`withdrawals-tab-${t.key}`}
            >
              {t.label}
              {count !== null && <span className="text-white/45">{` ${formatNumber(count)}`}</span>}
            </button>
          )
        })}
      </div>

      <ErrorBox message={error} />

      {isLoading && !list ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState>{tab === 'pending' ? 'Aucun retrait à payer. 🎉' : 'Aucun retrait dans cette catégorie.'}</EmptyState>
      ) : (
        <ul className={`space-y-3 ${isLoading ? 'opacity-60' : ''}`}>
          {rows.map((w) => {
            const country = mobileMoneyCountry(w.details.country)
            const local = formatWithdrawalAmount(w.local_amount, w.currency_code)
            return (
              <li key={w.id} className={`${CARD} p-4`} data-testid="admin-withdrawal" data-status={w.status}>
                <div className="flex flex-wrap items-start gap-3">
                  {w.user_id ? (
                    <Link href={`/admin/users/${w.user_id}`} className="inline-flex min-w-0 items-center gap-2.5">
                      <UserAvatar url={w.avatar_url} name={w.first_name} size={40} />
                      <span className="min-w-0">
                        <span className="block truncate font-bold hover:underline">{w.first_name || 'Sans pseudo'}</span>
                        <span className="block text-[11px] text-white/45">
                          Solde de gains actuel : {formatNumber(w.earned_tokens_now)} tokens
                        </span>
                      </span>
                    </Link>
                  ) : (
                    <span className="text-sm text-white/45">Compte supprimé</span>
                  )}
                  <div className="ms-auto flex flex-col items-end gap-1">
                    <span data-testid="admin-withdrawal-status">
                      <Badge tone={STATUS_TONES[w.status]}>{WITHDRAWAL_STATUS_LABELS[w.status]}</Badge>
                    </span>
                    <span className="text-[11px] text-white/40">Demandé le {formatDateTime(w.created_at)}</span>
                  </div>
                </div>

                {/* Montant */}
                <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3">
                  <span className="text-xl font-black tabular-nums text-emerald-300" data-testid="admin-withdrawal-amount">
                    {local ?? formatUsd(w.amount)}
                  </span>
                  {local && <span className="text-sm font-bold text-white/70">{formatUsd(w.amount)}</span>}
                  <span className="text-xs text-white/50">
                    {formatNumber(w.tokens)} tokens × {formatUsdRate(w.rate_usd)}
                  </span>
                </div>

                {/* Mode et informations de paiement */}
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2.5" data-testid="admin-withdrawal-method">
                    <MethodLogo method={w.method} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold">{WITHDRAWAL_METHOD_LABELS[w.method]}</p>
                      {w.method === 'mobile_money' && (
                        <p className="text-xs font-semibold text-white/60">
                          {[w.details.network, country?.name ?? (w.details.country ? countryName(w.details.country) : null)].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {w.method === 'mobile_money' ? (
                      <>
                        {w.details.phone && <CopyField label="Numéro" value={w.details.phone} display={formatPhone(w.details.phone)} onCopied={(l) => flash(`${l} copié`)} />}
                        {w.details.full_name && <CopyField label="Nom complet" value={w.details.full_name} onCopied={(l) => flash(`${l} copié`)} />}
                      </>
                    ) : (
                      w.details.account && (
                        <CopyField
                          label={w.method === 'binance' ? 'Binance ID ou e-mail' : 'ePay ID ou e-mail'}
                          value={w.details.account}
                          onCopied={() => flash('Identifiant copié')}
                        />
                      )
                    )}
                  </div>
                </div>

                {/* Bonus de bienvenue : même numéro qu'un autre compte qui l'a reçu */}
                {(sharedPhones[w.id]?.length ?? 0) > 0 && (
                  <div
                    className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-semibold text-amber-100"
                    data-testid="admin-withdrawal-bonus-flag"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      Numéro déjà utilisé par un autre compte qui a reçu le bonus de bienvenue :{' '}
                      {sharedPhones[w.id].map((other, index) => (
                        <React.Fragment key={other.user_id}>
                          {index > 0 && ', '}
                          <Link href={`/admin/users/${other.user_id}`} className="underline">
                            {shortLabel(other.label) || 'compte'}
                          </Link>
                        </React.Fragment>
                      ))}
                      . Peut-être la même personne : vérifiez avant de payer.
                    </p>
                  </div>
                )}

                {/* Décision */}
                {w.status !== 'pending' && (
                  <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs" data-testid="admin-withdrawal-decision">
                    <p className="flex flex-wrap items-center gap-2 font-bold text-white/85">
                      {w.status === 'paid' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> : <XCircle className="h-3.5 w-3.5 text-red-300" />}
                      {w.status === 'paid' ? 'Payée' : 'Refusée, tokens rendus'}
                      <span className="font-normal text-white/40">
                        {w.processed_by_label ? `par ${shortLabel(w.processed_by_label)} · ` : ''}
                        {formatDateTime(w.processed_at)}
                      </span>
                    </p>
                    {w.note && <p className="mt-1 whitespace-pre-line text-white/70">{w.status === 'paid' ? 'Message' : 'Motif'} : {w.note}</p>}
                  </div>
                )}

                {w.status === 'pending' && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                    <button type="button" className={BTN_PRIMARY} onClick={() => setAction({ row: w, kind: 'paid' })} data-testid="admin-withdrawal-paid">
                      <CheckCircle2 className="h-4 w-4" />
                      Marquer payée
                    </button>
                    <button type="button" className={BTN_DANGER} onClick={() => setAction({ row: w, kind: 'rejected' })} data-testid="admin-withdrawal-reject">
                      <XCircle className="h-4 w-4" />
                      Refuser
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {action && (
        <ConfirmDialog
          title={action.kind === 'paid' ? 'Marquer le retrait comme payé' : 'Refuser le retrait'}
          description={
            <>
              <span className="font-semibold text-white">{action.row.first_name || 'Cette membre'}</span> —{' '}
              {formatWithdrawalAmount(action.row.local_amount, action.row.currency_code) ?? formatUsd(action.row.amount)} ({formatNumber(action.row.tokens)} tokens) par{' '}
              {WITHDRAWAL_METHOD_LABELS[action.row.method]}.{' '}
              {action.kind === 'paid'
                ? 'Confirmez seulement après avoir envoyé l’argent. La femme verra « Payée ».'
                : `La femme verra « Refusée » avec votre motif, et ses ${formatNumber(action.row.tokens)} tokens reviendront dans son solde.`}
            </>
          }
          confirmLabel={action.kind === 'paid' ? 'Marquer payée' : 'Refuser'}
          tone={action.kind === 'paid' ? 'primary' : 'danger'}
          reason={action.kind === 'paid' ? 'optional' : 'required'}
          reasonPlaceholder={
            action.kind === 'paid'
              ? 'Message pour la femme, par exemple la référence du paiement (facultatif)'
              : 'Motif du refus (visible par la femme et dans le journal)'
          }
          onConfirm={async (note) => {
            const { error: rpcError } = await supabase.rpc('admin_process_withdrawal', {
              p_withdrawal_id: action.row.id,
              p_action: action.kind,
              p_note: note || null,
            })
            if (rpcError) throw rpcError
            setAction(null)
            flash(action.kind === 'paid' ? 'Retrait marqué comme payé.' : 'Retrait refusé : les tokens ont été rendus.')
            setIsLoading(true)
            await load()
          }}
          onClose={() => setAction(null)}
        />
      )}

      <Toast message={toast} />
    </div>
  )
}
