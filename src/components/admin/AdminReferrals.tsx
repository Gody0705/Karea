'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Loader2, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatDays, formatNumber } from '@/lib/admin/format'
import type { AdminReferralList, AdminReferralRow, AdminReferralStatus } from '@/types/database'
import { ReferralStatusBadge } from './AdminUserReferral'
import { BTN_GHOST, CARD, ErrorBox, INPUT, Pagination } from './ui'

const PAGE_SIZE = 50
const SEARCH_DELAY_MS = 300

type StatusFilter = 'all' | AdminReferralStatus

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'pending', label: 'En attente de vérification' },
  { value: 'active', label: 'Actifs' },
  { value: 'ended', label: 'Terminés' },
]

const nameOf = (name: string | null | undefined) => name || 'Sans prénom'

/** Marraine : lien vers sa fiche, et avertissement si le serveur ne lui verse plus rien */
function Referrer({ row }: { row: AdminReferralRow }) {
  return (
    <span className="block min-w-0">
      <Link href={`/admin/users/${row.referrer_id}`} className="block truncate font-semibold hover:underline" data-testid="referral-referrer">
        {nameOf(row.referrer_name)}
      </Link>
      {row.referrer_suspended && row.status !== 'ended' && (
        <span className="mt-0.5 flex items-start gap-1 text-[10px] font-semibold leading-snug text-amber-300" data-testid="referral-suspended">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
          Bonus suspendu (bannie ou plus vérifiée)
        </span>
      )}
    </span>
  )
}

/** Filleule : lien vers sa fiche, et mention si le code a été rattaché par l'équipe */
function Referee({ row }: { row: AdminReferralRow }) {
  return (
    <span className="block min-w-0">
      <Link href={`/admin/users/${row.referee_id}`} className="block truncate font-semibold hover:underline" data-testid="referral-referee">
        {nameOf(row.referee_name)}
      </Link>
      {row.attached_by_admin && (
        <span className="mt-0.5 flex items-start gap-1 text-[10px] font-semibold leading-snug text-sky-200/90">
          <ShieldCheck className="mt-px h-3 w-3 shrink-0" />
          Code rattaché par l’équipe
        </span>
      )}
    </span>
  )
}

/**
 * Admin › Finances « Parrainages » (admin_list_referrals, parrainage_admin.sql) : qui a invité qui, statut calculé par
 * le serveur (en attente de vérification, actif, terminé) et crédits versés à la marraine. Recherche par prénom de la
 * marraine ou de la filleule, ou par code.
 */
export function AdminReferrals() {
  const supabase = useMemo(() => createClient(), [])
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<AdminReferralList | null>(null)
  const [error, setError] = useState<string | null>(null)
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
      .rpc('admin_list_referrals', { p_search: search || null, p_status: status, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE })
      .then(({ data: result, error: rpcError }) => {
        if (request !== requestRef.current) return
        if (rpcError || !result) setError(adminErrorMessage(rpcError))
        else {
          setData(result)
          setError(null)
        }
        setIsLoading(false)
      })
  }, [supabase, search, status, page])

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const rows = data?.rows ?? []
  const counts = data?.counts

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="finance-referrals">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold">Parrainages</h2>
          <p className="text-[11px] text-white/45">
            Qui a invité qui.
            {data && (
              <>
                {' '}
                La marraine reçoit {formatNumber(data.percent)} % des gains de sa filleule pendant {formatDays(data.bonus_days)} après la vérification de la
                filleule, payés par Karea. « Crédits versés » = bonus déjà reçus par la marraine pour cette filleule.
              </>
            )}
          </p>
        </div>
        <button type="button" className={`${BTN_GHOST} shrink-0`} onClick={refresh} disabled={isLoading} aria-label="Actualiser les parrainages">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Recherche : prénom (marraine ou filleule) ou code */}
      <label className="relative mt-3 block">
        <span className="sr-only">Rechercher un parrainage</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value.slice(0, 100))}
          placeholder="Prénom (marraine ou filleule) ou code"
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

      {/* Compteurs (servent aussi de filtres) */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Statut">
        {FILTERS.map((f) => (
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
              status === f.value ? 'border-white/30 bg-white/[0.12] text-white' : 'border-white/10 text-white/55 hover:text-white'
            }`}
            data-testid={`referral-filter-${f.value}`}
          >
            {f.label} <span className="tabular-nums text-white/45">{formatNumber(counts?.[f.value] ?? 0)}</span>
          </button>
        ))}
      </div>

      <div className="mt-3">
        <ErrorBox message={error} />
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
              <li key={r.referee_id} className="rounded-2xl border border-white/[0.06] bg-black/20 p-3 text-xs" data-testid="referral-card" data-status={r.status}>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">Marraine</p>
                      <Referrer row={r} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">Filleule</p>
                      <Referee row={r} />
                    </div>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-sm font-extrabold tabular-nums">{formatNumber(r.bonus_credited)}</p>
                    <p className="text-[10px] text-white/40">crédits versés</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/50">
                  <ReferralStatusBadge state={r} />
                  <span>
                    {formatDate(r.created_at)} · <span className="font-mono">{r.code}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {/* Ordinateur : tableau */}
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[720px] text-left text-xs" data-testid="referral-table">
              <thead className="text-[10px] uppercase tracking-wider text-white/40">
                <tr>
                  <th className="py-1.5 pe-3 font-bold">Date</th>
                  <th className="py-1.5 pe-3 font-bold">Marraine</th>
                  <th className="py-1.5 pe-3 font-bold">Filleule</th>
                  <th className="py-1.5 pe-3 font-bold">Code</th>
                  <th className="py-1.5 pe-3 font-bold">Statut</th>
                  <th className="py-1.5 text-end font-bold">Crédits versés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {rows.map((r) => (
                  <tr key={r.referee_id} data-testid="referral-row" data-status={r.status}>
                    <td className="whitespace-nowrap py-2 pe-3 align-top text-white/60">
                      {formatDate(r.created_at)}
                      <span className="block text-[10px] text-white/40">{r.verified_at ? `Vérifiée le ${formatDate(r.verified_at)}` : 'Pas encore vérifiée'}</span>
                    </td>
                    <td className="max-w-[200px] py-2 pe-3 align-top">
                      <Referrer row={r} />
                    </td>
                    <td className="max-w-[200px] py-2 pe-3 align-top">
                      <Referee row={r} />
                    </td>
                    <td className="whitespace-nowrap py-2 pe-3 align-top font-mono text-white/70">{r.code}</td>
                    <td className="py-2 pe-3 align-top">
                      <ReferralStatusBadge state={r} />
                      {r.status === 'active' && r.ends_at && <span className="mt-1 block text-[10px] text-white/40">jusqu’au {formatDate(r.ends_at)}</span>}
                    </td>
                    <td className="whitespace-nowrap py-2 text-end align-top text-sm font-bold tabular-nums" data-testid="referral-credits">
                      {formatNumber(r.bonus_credited)}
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
