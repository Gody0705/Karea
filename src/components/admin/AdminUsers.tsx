'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Flag, Loader2, Search, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatNumber } from '@/lib/admin/format'
import type { AdminUserRow } from '@/types/database'
import {
  AccountStatusBadge,
  Badge,
  CARD,
  CountryLabel,
  EmptyState,
  ErrorBox,
  GenderBadge,
  INPUT,
  PageHeader,
  Pagination,
  PresenceBadge,
  UserAvatar,
  VerificationBadge,
} from './ui'

const PAGE_SIZE = 25

interface Filters {
  search: string
  gender: string
  country: string
  verification: string
  account: string
  reported: string
  sort: string
}

const EMPTY: Filters = { search: '', gender: '', country: '', verification: '', account: '', reported: '', sort: 'newest' }

/** Onglets de genre (dans l'ordre demandé : Femmes, Hommes, Tous) */
const GENDER_TABS = [
  { key: 'female', label: 'Femmes' },
  { key: 'male', label: 'Hommes' },
  { key: '', label: 'Tous' },
] as const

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

/** Petits repères d'une ligne : signalements, avertissements, appareil bloqué. */
function Flags({ user }: { user: AdminUserRow }) {
  return (
    <>
      {Number(user.open_reports) > 0 && (
        <Badge tone={Number(user.open_reports) >= 3 ? 'red' : 'amber'}>
          <Flag className="h-3 w-3" />
          {user.open_reports}
        </Badge>
      )}
      {Number(user.warnings) > 0 && (
        <Badge tone="amber">
          <ShieldAlert className="h-3 w-3" />
          {user.warnings} avert.
        </Badge>
      )}
      {user.uses_banned_device && (
        <Badge tone="red">
          <Smartphone className="h-3 w-3" />
          Appareil bloqué
        </Badge>
      )}
    </>
  )
}

/** Liste paginée des profils : onglets Femmes / Hommes / Tous, recherche (pseudo, ID, e-mail, téléphone), filtres et tri. */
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
        // Envoyé seulement s'il est utilisé (compatible avec l'ancienne fonction tant que l'étape 2 n'est pas exécutée)
        ...(filters.reported ? { p_reported: filters.reported as 'open' | 'any' } : {}),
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

      <div className="mb-3 flex gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist" aria-label="Genre">
        {GENDER_TABS.map((tab) => {
          const selected = filters.gender === tab.key
          const tone = tab.key === 'female' ? 'bg-[#EC4899] text-white' : tab.key === 'male' ? 'bg-[#2563EB] text-white' : 'bg-white/[0.12] text-white'
          return (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => update({ gender: tab.key, ...(tab.key === 'male' ? { verification: '' } : {}) })}
              className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold cursor-pointer transition-colors ${selected ? tone : 'text-white/55 hover:text-white'}`}
              data-testid={`admin-users-tab-${tab.key || 'all'}`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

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
            placeholder="Rechercher par pseudo, ID, e-mail ou téléphone…"
            className={`${INPUT} ps-9`}
            data-testid="admin-users-search"
          />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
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
          {filters.gender !== 'male' && (
            <Select
              label="Vérification (femmes)"
              value={filters.verification}
              onChange={(v) => update({ verification: v })}
              options={[['', 'Toutes vérifications'], ['verified', 'Vérifiées'], ['pending', 'Vérification en cours'], ['rejected', 'Refusées'], ['not_submitted', 'Non soumises']]}
            />
          )}
          <Select
            label="Signalements"
            value={filters.reported}
            onChange={(v) => update({ reported: v })}
            options={[['', 'Signalés ou non'], ['open', 'Signalement à traiter'], ['any', 'Déjà signalés']]}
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
                        <div className="ms-auto flex flex-wrap justify-end gap-1">
                          <Flags user={u} />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3"><GenderBadge gender={u.gender} /></td>
                    <td className="max-w-[160px] px-3 py-3 text-xs text-white/70"><CountryLabel code={u.country} /></td>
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <GenderBadge gender={u.gender} />
                      <p className="min-w-0 truncate font-semibold">{u.first_name || 'Sans pseudo'}</p>
                      {u.is_admin && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
                      <Flags user={u} />
                    </div>
                    <p className="truncate text-xs text-white/45">{u.email}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AccountStatusBadge status={u.account_status} until={u.suspended_until} />
                      {u.gender === 'female' && <VerificationBadge status={u.verification_status} />}
                      <PresenceBadge profile={{ ...u, last_seen_at: u.last_seen_at ?? '' }} />
                    </div>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-white/45">
                      <CountryLabel code={u.country} /> · inscrit le {formatDate(u.created_at)} · <Balance user={u} />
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
