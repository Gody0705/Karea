'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Flag, Loader2, Search, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, countryName, formatDate, formatNumber } from '@/lib/admin/format'
import type { AdminUserRow } from '@/types/database'
import { AccountStatusBadge, Badge, CARD, EmptyState, ErrorBox, INPUT, PageHeader, Pagination, PresenceBadge, UserAvatar, VerificationBadge } from './ui'

const PAGE_SIZE = 25

interface Filters {
  search: string
  gender: string
  country: string
  verification: string
  account: string
  sort: string
}

const EMPTY: Filters = { search: '', gender: '', country: '', verification: '', account: '', sort: 'newest' }

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="min-w-0">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} py-2 text-xs`} aria-label={label}>
        {options.map(([v, l]) => (
          <option key={v} value={v} className="bg-[#120E1D]">
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}

function Balance({ user }: { user: AdminUserRow }) {
  return user.gender === 'female' ? (
    <span className="tabular-nums">{formatNumber(user.earned_tokens)} <span className="text-white/40">gagnés</span></span>
  ) : (
    <span className="tabular-nums">{formatNumber(user.token_balance)} <span className="text-white/40">tokens</span></span>
  )
}

/** Liste paginée des profils, avec recherche (pseudo, e-mail), filtres et tri. */
export function AdminUsers() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<AdminUserRow[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Recherche appliquée après une courte pause de saisie
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(0)
      setFilters((f) => (f.search === search ? f : { ...f, search }))
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let cancelled = false
    supabase
      .rpc('admin_list_users', {
        p_search: filters.search || null,
        p_gender: filters.gender || null,
        p_country: filters.country || null,
        p_verification: filters.verification || null,
        p_account_status: filters.account || null,
        p_sort: filters.sort,
        p_limit: PAGE_SIZE,
        p_offset: page * PAGE_SIZE,
      })
      .then(({ data, error: rpcError }) => {
        if (cancelled) return
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setRows(data ?? [])
          setTotal(Number(data?.[0]?.total_count ?? 0))
          setError(null)
        }
        setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [supabase, filters, page])

  const update = (patch: Partial<Filters>) => {
    setPage(0)
    setIsLoading(true)
    setFilters((f) => ({ ...f, ...patch }))
  }

  return (
    <div data-testid="admin-users">
      <PageHeader title="Utilisateurs" subtitle={isLoading ? 'Chargement…' : `${formatNumber(total)} profil${total > 1 ? 's' : ''}`} />

      <div className={`${CARD} mb-4 space-y-3 p-3 sm:p-4`}>
        <label className="relative block">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setIsLoading(true)
              setSearch(e.target.value)
            }}
            placeholder="Rechercher par pseudo ou e-mail…"
            className={`${INPUT} ps-9`}
            data-testid="admin-users-search"
          />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Select label="Genre" value={filters.gender} onChange={(v) => update({ gender: v })} options={[['', 'Tous les genres'], ['female', 'Femmes'], ['male', 'Hommes']]} />
          <label className="min-w-0">
            <span className="sr-only">Pays</span>
            <input
              value={filters.country}
              onChange={(e) => update({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) })}
              placeholder="Pays (ex. CI)"
              className={`${INPUT} py-2 text-xs`}
              aria-label="Pays (code à 2 lettres)"
            />
          </label>
          <Select
            label="Vérification"
            value={filters.verification}
            onChange={(v) => update({ verification: v })}
            options={[['', 'Toutes vérifications'], ['verified', 'Vérifiées'], ['pending', 'En attente'], ['rejected', 'Refusées'], ['not_submitted', 'Non soumises']]}
          />
          <Select
            label="Statut du compte"
            value={filters.account}
            onChange={(v) => update({ account: v })}
            options={[['', 'Tous les comptes'], ['active', 'Actifs'], ['suspended', 'Suspendus'], ['banned', 'Bannis']]}
          />
          <Select
            label="Tri"
            value={filters.sort}
            onChange={(v) => update({ sort: v })}
            options={[['newest', 'Plus récents'], ['oldest', 'Plus anciens'], ['reports', 'Plus signalés']]}
          />
        </div>
      </div>

      <ErrorBox message={error} />

      {isLoading && rows.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState>Aucun profil ne correspond à ces critères.</EmptyState>
      ) : (
        <>
          {/* Tableau (ordinateur) */}
          <div className={`${CARD} hidden overflow-x-auto lg:block ${isLoading ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm">
              <thead className="text-start text-[11px] uppercase tracking-wider text-white/40">
                <tr className="border-b border-white/[0.06]">
                  <th className="px-4 py-3 text-start font-bold">Membre</th>
                  <th className="px-3 py-3 text-start font-bold">Genre</th>
                  <th className="px-3 py-3 text-start font-bold">Pays</th>
                  <th className="px-3 py-3 text-start font-bold">Inscription</th>
                  <th className="px-3 py-3 text-start font-bold">Présence</th>
                  <th className="px-3 py-3 text-start font-bold">Vérification</th>
                  <th className="px-3 py-3 text-start font-bold">Compte</th>
                  <th className="px-3 py-3 text-end font-bold">Crédits</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr
                    key={u.id}
                    onClick={() => router.push(`/admin/users/${u.id}`)}
                    className="cursor-pointer border-b border-white/[0.04] last:border-0 hover:bg-white/[0.03]"
                    data-testid="admin-user-row"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <UserAvatar url={u.avatar_url} name={u.first_name} size={36} />
                        <div className="min-w-0">
                          <Link href={`/admin/users/${u.id}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 font-semibold hover:underline">
                            <span className="truncate">{u.first_name || 'Sans pseudo'}</span>
                            {u.is_admin && <ShieldCheck className="h-3.5 w-3.5 text-sky-300" aria-label="Administrateur" />}
                          </Link>
                          <p className="truncate text-xs text-white/45">{u.email}</p>
                        </div>
                        {Number(u.open_reports) > 0 && (
                          <Badge tone={Number(u.open_reports) >= 3 ? 'red' : 'amber'} className="ms-auto">
                            <Flag className="h-3 w-3" />
                            {u.open_reports}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-white/70">{u.gender === 'female' ? 'Femme' : 'Homme'}</td>
                    <td className="px-3 py-3 text-xs text-white/70">{countryName(u.country)}</td>
                    <td className="px-3 py-3 text-xs text-white/70">{formatDate(u.created_at)}</td>
                    <td className="px-3 py-3"><PresenceBadge profile={{ ...u, last_seen_at: u.last_seen_at ?? '' }} /></td>
                    <td className="px-3 py-3"><VerificationBadge status={u.verification_status} /></td>
                    <td className="px-3 py-3"><AccountStatusBadge status={u.account_status} until={u.suspended_until} /></td>
                    <td className="px-3 py-3 text-end text-xs"><Balance user={u} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cartes (mobile) */}
          <ul className={`space-y-2 lg:hidden ${isLoading ? 'opacity-60' : ''}`}>
            {rows.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/users/${u.id}`} className={`${CARD} flex gap-3 p-3`} data-testid="admin-user-card">
                  <UserAvatar url={u.avatar_url} name={u.first_name} size={44} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold">{u.first_name || 'Sans pseudo'}</p>
                      {u.is_admin && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
                      {Number(u.open_reports) > 0 && (
                        <Badge tone={Number(u.open_reports) >= 3 ? 'red' : 'amber'}>
                          <Flag className="h-3 w-3" />
                          {u.open_reports}
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-xs text-white/45">{u.email}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AccountStatusBadge status={u.account_status} until={u.suspended_until} />
                      {u.gender === 'female' && <VerificationBadge status={u.verification_status} />}
                      <PresenceBadge profile={{ ...u, last_seen_at: u.last_seen_at ?? '' }} />
                    </div>
                    <p className="text-[11px] text-white/45">
                      {u.gender === 'female' ? 'Femme' : 'Homme'} · {countryName(u.country)} · inscrit le {formatDate(u.created_at)} · <Balance user={u} />
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={(p) => { setIsLoading(true); setPage(p) }} />
        </>
      )}
    </div>
  )
}
