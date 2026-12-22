'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Info, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatNumber, formatUsd } from '@/lib/admin/format'
import type { AdminSaspayPayment, AdminSaspayPayments as AdminSaspayPaymentsData, SaspayDisplayStatus } from '@/types/database'
import { BTN_GHOST, Badge, CARD, ErrorBox, UserAvatar } from './ui'

type StatusFilter = '' | SaspayDisplayStatus
type EnvFilter = '' | 'live' | 'sandbox'

const STATUS_LABELS: Record<SaspayDisplayStatus, string> = {
  pending: 'En attente',
  succeeded: 'Réussi',
  failed: 'Échoué',
  review: 'À vérifier',
  expired: 'Expiré',
}
const STATUS_TONES: Record<SaspayDisplayStatus, 'neutral' | 'green' | 'amber' | 'red' | 'sky'> = {
  pending: 'sky',
  succeeded: 'green',
  failed: 'red',
  review: 'amber',
  expired: 'neutral',
}
const STATUS_ORDER: SaspayDisplayStatus[] = ['pending', 'succeeded', 'review', 'failed', 'expired']

const amountFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })
const money = (value: number | string | null | undefined, currency: string | null | undefined) =>
  value === null || value === undefined ? '—' : `${amountFormat.format(Number(value))} ${currency ?? ''}`.trim()

/** Raison d'un échec ou d'une vérification, en clair */
function problemLabel(p: AdminSaspayPayment): string | null {
  if (!p.problem) return null
  if (p.problem === 'currency_mismatch') return `Devise différente : payé en ${p.paid_currency ?? '?'} au lieu de ${p.currency}`
  if (p.problem === 'amount_mismatch') return `Montant différent : ${money(p.requested_amount, p.paid_currency ?? p.currency)} au lieu de ${money(p.amount, p.currency)}`
  if (p.problem === 'account_deleted') return 'Compte supprimé avant le crédit'
  if (p.problem === 'failed') return 'Échec chez SasPay'
  if (p.problem === 'cancelled') return 'Annulé chez SasPay'
  if (p.problem.startsWith('checkout_')) return `Page de paiement non créée (${p.problem.slice('checkout_'.length)})`
  return p.problem
}

/**
 * Admin › Finances « Paiements SasPay » : chaque paiement commencé dans la boutique (admin_list_saspay_payments),
 * avec son statut, le montant demandé, ce que le client a payé et ce que Karea reçoit. Test et réel séparés.
 */
export function AdminSaspayPayments() {
  const supabase = useMemo(() => createClient(), [])
  const [status, setStatus] = useState<StatusFilter>('')
  const [env, setEnv] = useState<EnvFilter>('')
  const [data, setData] = useState<AdminSaspayPaymentsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const load = useCallback(
    () =>
      supabase
        .rpc('admin_list_saspay_payments', { p_status: status || null, p_environment: env || null, p_limit: 200 })
        .then(({ data: result, error: rpcError }) => {
          if (rpcError) setError(adminErrorMessage(rpcError))
          else {
            setData(result)
            setError(null)
          }
          setIsLoading(false)
        }),
    [supabase, status, env]
  )

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const counts = data?.counts
  const payments = data?.payments ?? []
  const totals = data?.totals ?? []

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="finance-saspay">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Paiements SasPay</h2>
          <p className="text-[11px] text-white/45">
            Achats de tokens de la boutique. Les tokens ne sont crédités qu’après le message de SasPay (signature vérifiée), puis la vérification du paiement chez
            SasPay. Les paiements de test ne comptent jamais dans la marge.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/[0.08] bg-white/[0.03] p-0.5" role="group" aria-label="Mode">
            {(
              [
                ['', 'Tous'],
                ['live', 'Réel'],
                ['sandbox', 'Test'],
              ] as [EnvFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value || 'all'}
                type="button"
                aria-pressed={env === value}
                onClick={() => {
                  if (env === value) return
                  setIsLoading(true)
                  setEnv(value)
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${env === value ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white'}`}
                data-testid={`saspay-env-${value || 'all'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className={BTN_GHOST} onClick={refresh} disabled={isLoading} aria-label="Actualiser les paiements">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <ErrorBox message={error} />

      {/* Compteurs (servent aussi de filtres) */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Statut">
        <button
          type="button"
          aria-pressed={status === ''}
          onClick={() => {
            if (status === '') return
            setIsLoading(true)
            setStatus('')
          }}
          className={`rounded-full border px-3 py-1 text-xs font-bold cursor-pointer ${status === '' ? 'border-white/30 bg-white/[0.12] text-white' : 'border-white/10 text-white/55 hover:text-white'}`}
        >
          Tous
        </button>
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => {
              if (status === s) return
              setIsLoading(true)
              setStatus(s)
            }}
            className={`rounded-full border px-3 py-1 text-xs font-bold cursor-pointer ${status === s ? 'border-white/30 bg-white/[0.12] text-white' : 'border-white/10 text-white/55 hover:text-white'}`}
            data-testid={`saspay-filter-${s}`}
          >
            {STATUS_LABELS[s]} <span className="tabular-nums text-white/45">{formatNumber(counts?.[s] ?? 0)}</span>
          </button>
        ))}
      </div>

      {(counts?.review ?? 0) > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-semibold text-amber-100" data-testid="saspay-review-notice">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          {formatNumber(counts?.review ?? 0)} paiement(s) à vérifier : payés, mais la devise ou le montant ne correspondent pas au prix demandé. Rien n’a été crédité.
          Après vérification dans le tableau de bord SasPay, créditez à la main depuis la fiche du membre (ajustement des tokens, motif obligatoire).
        </p>
      )}

      {/* Totaux des paiements réussis */}
      {totals.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="saspay-totals">
          {totals.map((tot) => (
            <li key={`${tot.environment}-${tot.currency}`} className="rounded-2xl border border-white/[0.06] bg-black/20 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Badge tone={tot.environment === 'live' ? 'pink' : 'neutral'}>{tot.environment === 'live' ? 'Réel' : 'Test'}</Badge>
                <span className="font-bold">{tot.currency}</span>
                <span className="text-white/45">
                  {formatNumber(tot.payments)} paiement(s) · {formatNumber(tot.tokens)} tokens
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-3 text-white/60">
                <dt>Payé par les clients</dt>
                <dd className="text-end tabular-nums text-white/85">{money(tot.charged ?? tot.amount, tot.currency)}</dd>
                <dt>Reçu par Karea</dt>
                <dd className="text-end tabular-nums text-white/85">{money(tot.net, tot.currency)}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}

      {!data && isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        </div>
      ) : payments.length === 0 ? (
        <p className="mt-3 text-xs text-white/50" data-testid="saspay-empty">
          Aucun paiement{status ? ` « ${STATUS_LABELS[status]} »` : ''} pour l’instant.
        </p>
      ) : (
        <div className={`mt-3 overflow-x-auto ${isLoading ? 'opacity-60' : ''}`}>
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-white/40">
              <tr>
                <th className="py-1.5 pe-3 font-bold">Date</th>
                <th className="py-1.5 pe-3 font-bold">Membre</th>
                <th className="py-1.5 pe-3 text-end font-bold">Tokens</th>
                <th className="py-1.5 pe-3 text-end font-bold">Prix demandé</th>
                <th className="py-1.5 pe-3 text-end font-bold">Payé / reçu</th>
                <th className="py-1.5 pe-3 font-bold">Réseau</th>
                <th className="py-1.5 font-bold">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {payments.map((p) => {
                const problem = problemLabel(p)
                return (
                  <tr key={p.id} data-testid="saspay-row" data-status={p.status}>
                    <td className="whitespace-nowrap py-2 pe-3 align-top text-white/60">
                      {formatDateTime(p.created_at)}
                      {p.credited_at && <span className="block text-[10px] text-emerald-300/80">Crédité {formatDateTime(p.credited_at)}</span>}
                    </td>
                    <td className="py-2 pe-3 align-top">
                      {p.user_id ? (
                        <Link href={`/admin/users/${p.user_id}`} className="inline-flex min-w-0 items-center gap-2 hover:underline">
                          <UserAvatar url={p.avatar_url} name={p.first_name} size={26} />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold">{p.first_name || 'Sans prénom'}</span>
                            {p.member_label && <span className="block truncate text-[10px] text-white/40">{p.member_label}</span>}
                          </span>
                        </Link>
                      ) : (
                        <span className="text-white/40">Compte supprimé</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2 pe-3 text-end align-top font-bold tabular-nums">{formatNumber(p.tokens)}</td>
                    <td className="whitespace-nowrap py-2 pe-3 text-end align-top tabular-nums">
                      {money(p.amount, p.currency)}
                      <span className="block text-[10px] text-white/40">{formatUsd(p.price_usd)}</span>
                    </td>
                    <td className="whitespace-nowrap py-2 pe-3 text-end align-top tabular-nums text-white/75">
                      {p.charged_amount !== null || p.net_amount !== null ? (
                        <>
                          {money(p.charged_amount, p.paid_currency ?? p.currency)}
                          <span className="block text-[10px] text-white/45">reçu {money(p.net_amount, p.paid_currency ?? p.currency)}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 pe-3 align-top text-white/60">
                      {p.network ?? '—'}
                      {p.transaction_reference && <span className="block max-w-[160px] truncate text-[10px] text-white/35" title={p.transaction_reference}>{p.transaction_reference}</span>}
                    </td>
                    <td className="py-2 align-top">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
                        {p.environment === 'sandbox' && <Badge tone="neutral">Test</Badge>}
                      </div>
                      {problem && <span className="mt-1 block max-w-[220px] text-[10px] leading-snug text-white/50">{problem}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
