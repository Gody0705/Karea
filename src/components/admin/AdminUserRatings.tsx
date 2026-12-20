'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Loader2, Star } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { RATING_CRITERIA_LABELS, adminErrorMessage, formatDateTime, formatDuration, formatNumber } from '@/lib/admin/format'
import { formatAverage } from '@/lib/ratings'
import type { AdminUserRatings as Ratings, RatingCriterion } from '@/types/database'
import { CARD, ErrorBox, UserAvatar } from './ui'

const CRITERIA: RatingCriterion[] = ['video', 'messages', 'behavior', 'charm', 'profile']
const average = (value: number | null | undefined) => formatAverage(value, 'fr')

/**
 * Admin › fiche d'une femme : note moyenne, badges reçus et notes récentes (avec l'homme qui a noté).
 * Tout vient de admin_get_user_ratings (notation_femmes.sql).
 */
export function AdminUserRatings({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [ratings, setRatings] = useState<Ratings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { data, error: rpcError } = await supabase.rpc('admin_get_user_ratings', { p_user_id: userId, p_limit: 20 })
      if (cancelled) return
      if (rpcError || !data) {
        setError(adminErrorMessage(rpcError))
        return
      }
      setRatings(data)
      setError(null)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [supabase, userId])

  // Noms des badges (français) pour la liste des notes récentes
  const badgeNames = useMemo(() => new Map((ratings?.badges ?? []).map((b) => [b.badge_key, `${b.emoji ? `${b.emoji} ` : ''}${b.labels.fr}`])), [ratings])

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-ratings">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <Star className="h-4 w-4 text-[#FD6C5D]" />
        Notation
        {ratings && <span className="text-xs font-semibold text-white/40">({formatNumber(ratings.count)})</span>}
      </h2>

      <ErrorBox message={error} />

      {!ratings && !error && <Loader2 className="h-5 w-5 animate-spin text-white/40" />}

      {ratings && ratings.count === 0 && <p className="text-xs text-white/40" data-testid="admin-ratings-empty">Aucune note reçue.</p>}

      {ratings && ratings.count > 0 && (
        <div className="space-y-4">
          {/* Moyenne globale et par point */}
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Note moyenne</p>
              <p className="mt-0.5 text-2xl font-black tabular-nums" data-testid="admin-ratings-average">
                {average(ratings.average)} <span className="text-sm font-bold text-white/40">/ 5</span>
              </p>
            </div>
            <dl className="grid flex-1 grid-cols-3 gap-2 sm:grid-cols-5" data-testid="admin-ratings-criteria">
              {CRITERIA.map((key) => (
                <div key={key} className="rounded-xl border border-white/[0.06] bg-black/20 px-2.5 py-2">
                  <dt className="truncate text-[10px] font-bold uppercase tracking-wider text-white/45">{RATING_CRITERIA_LABELS[key]}</dt>
                  <dd className="text-sm font-extrabold tabular-nums">{average(ratings.criteria[key])}</dd>
                </div>
              ))}
            </dl>
          </div>
          {!ratings.enough && (
            <p className="text-xs text-amber-300" data-testid="admin-ratings-hidden">
              Moins de {formatNumber(ratings.min_count)} notes : la note et les badges ne sont encore visibles ni par elle ni sur son profil public.
            </p>
          )}

          {/* Badges reçus */}
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-white/45">Badges reçus</p>
            {ratings.badges.length === 0 ? (
              <p className="text-xs text-white/40">Aucun badge.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5" data-testid="admin-ratings-badges">
                {ratings.badges.map((b) => (
                  <li key={b.badge_key} className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white/80">
                    {b.emoji && <span aria-hidden="true">{b.emoji} </span>}
                    {b.labels.fr} × {formatNumber(b.count)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Notes récentes */}
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-white/45">Notes récentes</p>
            <ul className="max-h-96 divide-y divide-white/[0.05] overflow-y-auto text-xs" data-testid="admin-ratings-recent">
              {ratings.recent.map((r) => (
                <li key={r.id} className="flex items-start gap-3 py-2.5" data-testid="admin-rating-row">
                  <UserAvatar url={r.rater_avatar_url} name={r.rater_name} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <Link href={`/admin/users/${r.rater_id}`} className="font-semibold hover:underline">
                        {r.rater_name || 'compte supprimé'}
                      </Link>
                      <span className="text-white/40">
                        {' · '}
                        {r.call_type === 'random' ? 'Hasard' : 'Direct'}
                        {r.duration_seconds ? ` · ${formatDuration(r.duration_seconds)}` : ''}
                        {' · '}
                        {formatDateTime(r.created_at)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-white/60">
                      {CRITERIA.map((key) => `${RATING_CRITERIA_LABELS[key]} ${r[key]}`).join(' · ')}
                    </p>
                    {r.badges.length > 0 && <p className="mt-0.5 text-white/50">{r.badges.map((key) => badgeNames.get(key) ?? key).join(' · ')}</p>}
                  </div>
                  <p className="inline-flex shrink-0 items-center gap-1 font-bold tabular-nums">
                    <Star className="h-3.5 w-3.5 text-amber-400" fill="currentColor" strokeWidth={0} />
                    {average(r.average)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
