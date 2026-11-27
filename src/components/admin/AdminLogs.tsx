'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { LOG_ACTION_LABELS, adminErrorMessage, countryName, formatDateTime, formatNumber } from '@/lib/admin/format'
import type { AdminLogRow } from '@/types/database'
import { Badge, CARD, EmptyState, ErrorBox, INPUT, PageHeader, Pagination } from './ui'

const PAGE_SIZE = 50
const DANGER = new Set(['ban_user', 'delete_user', 'remove_photo', 'remove_profile_photo'])
const WARNING = new Set(['warn_user', 'suspend_user', 'reject_verification', 'adjust_credits'])

/** Résumé lisible des détails techniques d'une action. */
function summary(log: AdminLogRow): string | null {
  const d = log.details as Record<string, unknown>
  switch (log.action) {
    case 'suspend_user':
      return d.days ? `${d.days === 1 ? '24 heures' : `${d.days} jours`}` : null
    case 'adjust_credits': {
      const amount = Number(d.amount ?? 0)
      return `${amount > 0 ? '+' : ''}${formatNumber(amount)} ${d.wallet === 'earnings' ? 'gains' : 'tokens'} (${formatNumber(Number(d.before ?? 0))} → ${formatNumber(Number(d.after ?? 0))})`
    }
    case 'update_profile': {
      const before = (d.before ?? {}) as Record<string, string | null>
      const after = (d.after ?? {}) as Record<string, string | null>
      const parts = []
      if (before.first_name !== after.first_name) parts.push(`pseudo « ${before.first_name ?? '—'} » → « ${after.first_name ?? '—'} »`)
      if (before.country !== after.country) parts.push(`pays ${countryName(before.country)} → ${countryName(after.country)}`)
      return parts.join(', ') || null
    }
    case 'resolve_report':
    case 'dismiss_report':
      return d.action ? `action : ${String(d.action)}` : null
    case 'delete_user':
      return `${d.photos ?? 0} photo(s), ${d.avatars ?? 0} photo(s) importée(s), ${d.selfies ?? 0} selfie(s) supprimés`
    default:
      return null
  }
}

/** Journal de toutes les actions d'administration. */
export function AdminLogs() {
  const supabase = useMemo(() => createClient(), [])
  const [action, setAction] = useState('')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<AdminLogRow[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase
      .rpc('admin_list_logs', { p_action: action || null, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE })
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
  }, [supabase, action, page])

  return (
    <div data-testid="admin-logs">
      <PageHeader
        title="Journal"
        subtitle="Chaque action d’administration : qui, quoi, sur quel compte, pourquoi et quand."
        actions={
          <select
            value={action}
            onChange={(e) => {
              setIsLoading(true)
              setPage(0)
              setAction(e.target.value)
            }}
            className={`${INPUT} w-auto py-2 text-xs`}
            aria-label="Filtrer par action"
          >
            <option value="" className="bg-[#120E1D]">Toutes les actions</option>
            {Object.entries(LOG_ACTION_LABELS).map(([key, label]) => (
              <option key={key} value={key} className="bg-[#120E1D]">
                {label}
              </option>
            ))}
          </select>
        }
      />

      <ErrorBox message={error} />

      {isLoading && rows.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState>Aucune action enregistrée.</EmptyState>
      ) : (
        <ul className={`${CARD} divide-y divide-white/[0.05] ${isLoading ? 'opacity-60' : ''}`}>
          {rows.map((log) => {
            const detail = summary(log)
            return (
              <li key={log.id} className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-start sm:gap-4" data-testid="admin-log">
                <div className="w-40 shrink-0 text-xs text-white/45">{formatDateTime(log.created_at)}</div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={DANGER.has(log.action) ? 'red' : WARNING.has(log.action) ? 'amber' : 'green'}>
                      {LOG_ACTION_LABELS[log.action] ?? log.action}
                    </Badge>
                    {log.target_user_id && log.action !== 'delete_user' ? (
                      <Link href={`/admin/users/${log.target_user_id}`} className="truncate text-sm font-semibold hover:underline">
                        {log.target_label ?? log.target_user_id}
                      </Link>
                    ) : (
                      <span className="truncate text-sm font-semibold">{log.target_label ?? '—'}</span>
                    )}
                  </div>
                  {log.reason && <p className="whitespace-pre-line text-sm text-white/75">« {log.reason} »</p>}
                  {detail && <p className="text-xs text-white/50">{detail}</p>}
                  <p className="text-[11px] text-white/35">par {log.admin_label ?? 'un administrateur'}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={(p) => { setIsLoading(true); setPage(p) }} />
    </div>
  )
}
