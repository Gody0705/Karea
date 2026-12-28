'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatDays, formatNumber, manReferralReasonLabel } from '@/lib/admin/format'
import type { AdminReferralKind, AdminReferralList, AdminReferralListRow, AdminReferralListStatus } from '@/types/database'
import { ReferralStatusBadge } from './AdminUserReferral'
import { GenderTag, ManReferralDecision, ManReferralStatusBadge, manReferralRule } from './AdminManReferral'
import { BTN_GHOST, CARD, ErrorBox, INPUT, Pagination } from './ui'

const PAGE_SIZE = 50
const SEARCH_DELAY_MS = 300

type StatusFilter = 'all' | AdminReferralListStatus
type KindFilter = 'all' | AdminReferralKind

const KINDS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'woman', label: 'Marraines' },
  { value: 'man', label: 'Parrains' },
]

/** Statuts proposés selon le type : ceux des marraines, ceux des parrains, ou tous */
const FILTERS: Record<KindFilter, { value: StatusFilter; label: string }[]> = {
  woman: [
    { value: 'all', label: 'Tous' },
    { value: 'pending', label: 'En attente de vérification' },
    { value: 'active', label: 'Actifs' },
    { value: 'ended', label: 'Terminés' },
  ],
  man: [
    { value: 'all', label: 'Tous' },
    { value: 'pending', label: 'En attente' },
    { value: 'review', label: 'À revoir' },
    { value: 'rewarded', label: 'Bonus versés' },
    { value: 'no_bonus', label: 'Pas de bonus' },
  ],
  all: [
    { value: 'all', label: 'Tous' },
    { value: 'pending', label: 'En attente' },
    { value: 'active', label: 'Actifs' },
    { value: 'ended', label: 'Terminés' },
    { value: 'review', label: 'À revoir' },
    { value: 'rewarded', label: 'Bonus versés' },
    { value: 'no_bonus', label: 'Pas de bonus' },
  ],
}

const nameOf = (name: string | null | undefined) => name || 'Sans prénom'

/** « Marraine » ou « Parrain » ; « Filleule » ou « Filleul » */
const referrerTitle = (row: AdminReferralListRow) => (row.kind === 'man' ? 'Parrain' : 'Marraine')
const refereeTitle = (row: AdminReferralListRow) => (row.referee_gender === 'male' ? 'Filleul' : 'Filleule')

/** Parrain ou marraine : lien vers sa fiche, et avertissement si le serveur ne lui verse plus rien */
function Referrer({ row }: { row: AdminReferralListRow }) {
  return (
    <span className="block min-w-0">
      <Link href={`/admin/users/${row.referrer_id}`} className="block truncate font-semibold hover:underline" data-testid="referral-referrer">
        {nameOf(row.referrer_name)}
      </Link>
      {row.kind === 'woman' && row.referrer_suspended && row.status !== 'ended' && (
        <span className="mt-0.5 flex items-start gap-1 text-[10px] font-semibold leading-snug text-amber-300" data-testid="referral-suspended">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
          Bonus suspendu (bannie ou plus vérifiée)
        </span>
      )}
      {row.kind === 'man' && row.referrer_suspended && (
        <span className="mt-0.5 flex items-start gap-1 text-[10px] font-semibold leading-snug text-red-300" data-testid="referral-suspended">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
          Parrain banni
        </span>
      )}
    </span>
  )
}

/** Personne invitée : lien vers sa fiche, son sexe (parrainage des hommes) et mention si le code a été rattaché par l'équipe */
function Referee({ row }: { row: AdminReferralListRow }) {
  return (
    <span className="block min-w-0">
      <span className="flex min-w-0 items-center gap-1.5">
        <Link href={`/admin/users/${row.referee_id}`} className="block truncate font-semibold hover:underline" data-testid="referral-referee">
          {nameOf(row.referee_name)}
        </Link>
        {row.kind === 'man' && <GenderTag gender={row.referee_gender} />}
      </span>
      {row.attached_by_admin && (
        <span className="mt-0.5 flex items-start gap-1 text-[10px] font-semibold leading-snug text-sky-200/90">
          <ShieldCheck className="mt-px h-3 w-3 shrink-0" />
          Code rattaché par l’équipe
        </span>
      )}
    </span>
  )
}

/** Statut calculé par le serveur, et pour un parrain la raison (pas de bonus, à revoir) */
function RowStatus({ row }: { row: AdminReferralListRow }) {
  if (row.kind === 'woman') {
    return (
      <>
        <ReferralStatusBadge state={row} />
        {row.status === 'active' && row.ends_at && <span className="mt-1 block text-[10px] text-white/40">jusqu’au {formatDate(row.ends_at)}</span>}
      </>
    )
  }
  return (
    <>
      <ManReferralStatusBadge status={row.status} waitingFor={row.waiting_for} />
      {row.reason && (
        <span className="mt-1 block max-w-[260px] text-[10px] leading-snug text-white/50" data-testid="referral-reason">
          {/* « Versé » avec une raison : passé par « À revoir », puis versé par l'équipe (seul chemin possible) */}
          {row.status === 'rewarded' ? `versé par l’équipe après examen (${manReferralReasonLabel(row.reason)})` : manReferralReasonLabel(row.reason)}
        </span>
      )}
    </>
  )
}

/** Date où le parrainage a compté : vérification (marraine, filleule d'un parrain) ou achat (filleul d'un parrain) */
function qualifiedLine(row: AdminReferralListRow): string {
  if (row.kind === 'woman' || row.referee_gender === 'female') return row.verified_at ? `Vérifiée le ${formatDate(row.verified_at)}` : 'Pas encore vérifiée'
  return row.verified_at ? `Achat le ${formatDate(row.verified_at)}` : 'Pas encore d’achat qui compte'
}

/**
 * Admin › Finances « Parrainages » (admin_list_referrals : parrainage_admin.sql puis parrainage_hommes.sql) : qui a invité
 * qui. Marraines : statut (en attente de vérification, actif, terminé) et crédits versés. Parrains : statut (en attente,
 * à revoir, bonus versé, pas de bonus) et tokens versés, avec Verser / Refuser pour « À revoir ». Tout est décidé par le
 * serveur. Recherche par prénom (parrain, marraine ou personne invitée) ou par code.
 */
export function AdminReferrals() {
  const supabase = useMemo(() => createClient(), [])
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<AdminReferralList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  // Seule la dernière demande compte (on tape vite dans la recherche)
  const requestRef = useRef(0)

  // Recherche lancée quand on arrête de taper
  useEffect(() => {
    const value = query.trim()
    if (value === search) return
    const timer = setTimeout(() => {
      setIsLoading(true)
      setPage(0)
      setSearch(value)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query, search])

  const load = useCallback(() => {
    const request = ++requestRef.current
    return supabase
      .rpc('admin_list_referrals', { p_search: search || null, p_status: status, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE, p_kind: kind })
      .then(({ data: result, error: rpcError }) => {
        if (request !== requestRef.current) return
        if (rpcError || !result) setError(adminErrorMessage(rpcError))
        else {
          setData(result)
          setError(null)
        }
        setIsLoading(false)
      })
  }, [supabase, search, status, page, kind])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(timer)
  }, [notice])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const chooseKind = (next: KindFilter) => {
    if (kind === next) return
    setIsLoading(true)
    setPage(0)
    setKind(next)
    // Un statut qui n'existe pas pour ce type revient à « Tous »
    if (!FILTERS[next].some((f) => f.value === status)) setStatus('all')
  }

  const decided = async (message: string) => {
    setNotice(message)
    setIsLoading(true)
    await load()
  }

  const rows = data?.rows ?? []
  const counts = data?.counts
  const amountUnit = (row: AdminReferralListRow) => (row.unit === 'tokens' ? 'tokens' : 'crédits')

  const decision = (row: AdminReferralListRow) =>
    row.kind === 'man' && row.status === 'review' && data ? (
      <div className="mt-2">
        <ManReferralDecision
          refereeId={row.referee_id}
          refereeName={row.referee_name}
          referrerName={row.referrer_name}
          reason={row.reason}
          bonusTokens={data.man_bonus_tokens}
          onDone={decided}
        />
      </div>
    ) : null

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="finance-referrals">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">Parrainages</h2>
          <p className="text-[11px] text-white/45">Qui a invité qui.</p>
          {data && (
            <ul className="mt-1 space-y-0.5 text-[11px] leading-snug text-white/45" data-testid="referral-rules">
              <li>
                <span className="font-semibold text-white/60">Marraines :</span> {formatNumber(data.percent)} % des gains de la filleule pendant{' '}
                {formatDays(data.bonus_days)} après sa vérification, en crédits, payés par Karea.
              </li>
              <li>
                <span className="font-semibold text-white/60">Parrains :</span> {manReferralRule(data.man_bonus_tokens, data.man_min_purchase_tokens)}
              </li>
            </ul>
          )}
        </div>
        <button type="button" className={`${BTN_GHOST} shrink-0`} onClick={refresh} disabled={isLoading} aria-label="Actualiser les parrainages">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Recherche : prénom (parrain, marraine ou personne invitée) ou code */}
      <label className="relative mt-3 block">
        <span className="sr-only">Rechercher un parrainage</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value.slice(0, 100))}
          placeholder="Prénom (parrain, marraine ou invité) ou code"
          className={`${INPUT} ps-9 pe-10`}
          autoComplete="off"
          spellCheck={false}
          data-testid="referral-search"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-white/45 hover:text-white cursor-pointer"
            aria-label="Effacer la recherche"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </label>

      {/* Type : marraines (parrainage des femmes) ou parrains (parrainage des hommes) */}
      <div className="mt-3 inline-flex rounded-full border border-white/10 bg-black/20 p-0.5" role="group" aria-label="Type de parrainage">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            aria-pressed={kind === k.value}
            onClick={() => chooseKind(k.value)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold cursor-pointer ${kind === k.value ? 'bg-white/[0.14] text-white' : 'text-white/55 hover:text-white'}`}
            data-testid={`referral-kind-${k.value}`}
          >
            {k.label}
            {data && k.value !== 'all' && <span className="ms-1 tabular-nums text-white/45">{formatNumber(data.kind_counts[k.value])}</span>}
          </button>
        ))}
      </div>

      {/* Compteurs (servent aussi de filtres) */}
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Statut">
        {FILTERS[kind].map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={status === f.value}
            onClick={() => {
              if (status === f.value) return
              setIsLoading(true)
              setPage(0)
              setStatus(f.value)
            }}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold cursor-pointer ${
              status === f.value
                ? 'border-white/30 bg-white/[0.12] text-white'
                : f.value === 'review' && (counts?.review ?? 0) > 0
                  ? 'border-amber-500/40 text-amber-300 hover:text-amber-200'
                  : 'border-white/10 text-white/55 hover:text-white'
            }`}
            data-testid={`referral-filter-${f.value}`}
          >
            {f.label} <span className="tabular-nums text-white/45">{formatNumber(counts?.[f.value] ?? 0)}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2">
        <ErrorBox message={error} />
        {notice && (
          <p className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] px-3 py-2 text-xs text-emerald-100" role="status" data-testid="referral-notice">
            <CheckCircle2 className="mt-px h-4 w-4 shrink-0" />
            {notice}
          </p>
        )}
      </div>

      {!data && isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-xs text-white/50" data-testid="referral-empty">
          {search ? `Aucun parrainage ne correspond à « ${search} ».` : status !== 'all' ? 'Aucun parrainage avec ce statut.' : 'Aucun parrainage pour l’instant.'}
        </p>
      ) : (
        <div className={isLoading ? 'opacity-60' : ''}>
          {/* Téléphone : une carte par parrainage */}
          <ul className="mt-3 space-y-2 sm:hidden" data-testid="referral-cards">
            {rows.map((r) => (
              <li key={r.referee_id} className="rounded-2xl border border-white/[0.06] bg-black/20 p-3 text-xs" data-testid="referral-card" data-status={r.status} data-kind={r.kind}>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">{referrerTitle(r)}</p>
                      <Referrer row={r} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">{refereeTitle(r)}</p>
                      <Referee row={r} />
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-sm font-extrabold tabular-nums">{formatNumber(r.bonus_credited)}</p>
                    <p className="text-[10px] text-white/40">{amountUnit(r)} versés</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/50">
                  <RowStatus row={r} />
                  <span>
                    {formatDate(r.created_at)} · <span className="font-mono">{r.code}</span>
                  </span>
                </div>
                {decision(r)}
              </li>
            ))}
          </ul>

          {/* Ordinateur : tableau */}
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[760px] text-left text-xs" data-testid="referral-table">
              <thead className="text-[10px] uppercase tracking-wider text-white/40">
                <tr>
                  <th className="py-1.5 pe-3 font-bold">Date</th>
                  <th className="py-1.5 pe-3 font-bold">Parrain ou marraine</th>
                  <th className="py-1.5 pe-3 font-bold">Personne invitée</th>
                  <th className="py-1.5 pe-3 font-bold">Code</th>
                  <th className="py-1.5 pe-3 font-bold">Statut</th>
                  <th className="py-1.5 text-end font-bold">Versé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {rows.map((r) => (
                  <tr key={r.referee_id} data-testid="referral-row" data-status={r.status} data-kind={r.kind}>
                    <td className="whitespace-nowrap py-2 pe-3 align-top text-white/60">
                      {formatDate(r.created_at)}
                      <span className="block text-[10px] text-white/40">{qualifiedLine(r)}</span>
                    </td>
                    <td className="max-w-[200px] py-2 pe-3 align-top">
                      <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-white/35">{referrerTitle(r)}</span>
                      <Referrer row={r} />
                    </td>
                    <td className="max-w-[200px] py-2 pe-3 align-top">
                      <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-white/35">{refereeTitle(r)}</span>
                      <Referee row={r} />
                    </td>
                    <td className="whitespace-nowrap py-2 pe-3 align-top font-mono text-white/70">{r.code}</td>
                    <td className="py-2 pe-3 align-top">
                      <RowStatus row={r} />
                      {decision(r)}
                    </td>
                    <td className="whitespace-nowrap py-2 text-end align-top" data-testid="referral-credits">
                      <span className="text-sm font-bold tabular-nums">{formatNumber(r.bonus_credited)}</span>
                      <span className="block text-[10px] text-white/40">{amountUnit(r)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data && data.total > PAGE_SIZE && (
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={data.total}
              onChange={(next) => {
                setIsLoading(true)
                setPage(next)
              }}
            />
          )}
          {data && data.total <= PAGE_SIZE && (
            <p className="mt-3 text-[11px] text-white/40" data-testid="referral-total">
              {formatNumber(data.total)} parrainage{data.total > 1 ? 's' : ''}
              {search ? ` pour « ${search} »` : ''}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
