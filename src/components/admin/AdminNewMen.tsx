'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatNumber, formatUsd } from '@/lib/admin/format'
import type { AdminFreeCallStats, AdminWelcomeMessageStats } from '@/types/database'
import { BTN_GHOST, Badge, CARD, ErrorBox, StatTile } from './ui'

const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n > 1 ? many : one}`
const percent = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)} %` : '—')

/** Fonction introuvable (PostgREST) : le SQL n'est pas encore exécuté */
function loadError(error: { code?: string; message?: string }, file: string): string {
  return error.code === 'PGRST202' ? `Le SQL ${file} n’est pas encore exécuté dans Supabase.` : adminErrorMessage(error)
}

/**
 * Admin › Finances « Nouveaux hommes » : minute d'appel offerte (admin_free_call_stats : combien, ce que Karea a payé
 * aux femmes, achats qui ont suivi) et messages d'accueil des femmes (admin_welcome_message_stats : envoyés, appels et
 * réponses qui ont suivi, femmes sans bio ou sans message, rappels). Tous les chiffres viennent du serveur.
 */
export function AdminNewMen() {
  const supabase = useMemo(() => createClient(), [])
  const [free, setFree] = useState<AdminFreeCallStats | null>(null)
  const [welcome, setWelcome] = useState<AdminWelcomeMessageStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const load = useCallback(
    () =>
      Promise.all([supabase.rpc('admin_free_call_stats'), supabase.rpc('admin_welcome_message_stats')]).then(([freeRes, welcomeRes]) => {
        const errors: string[] = []
        if (freeRes.error) errors.push(loadError(freeRes.error, 'minute_offerte_hommes.sql'))
        else setFree(freeRes.data)
        if (welcomeRes.error) errors.push(loadError(welcomeRes.error, 'messages_accueil_femmes.sql'))
        else setWelcome(welcomeRes.data)
        setError(errors.length ? errors.join(' ') : null)
        setIsLoading(false)
      }),
    [supabase],
  )

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  return (
    <section className={`${CARD} space-y-5 p-4 sm:p-5`} data-testid="finance-new-men">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold">Nouveaux hommes</h2>
          <p className="mt-0.5 text-[11px] text-white/45">
            Minute d’appel offerte et messages d’accueil des femmes, pour les hommes inscrits
            {free?.settings.since ? ` depuis le ${formatDateTime(free.settings.since)}` : ' après la mise en ligne'}. Réglages dans Réglages ›
            « Nouveaux hommes ».
          </p>
        </div>
        <button type="button" onClick={refresh} className={BTN_GHOST} disabled={isLoading} data-testid="new-men-refresh">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Actualiser
        </button>
      </div>

      <ErrorBox message={error} />

      {/* Minute offerte */}
      {free && (
        <div className="space-y-3" data-testid="new-men-free-call">
          <h3 className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/60">
            Minute offerte
            <Badge tone={free.settings.minutes > 0 ? 'green' : 'neutral'}>
              {free.settings.minutes > 0
                ? `${plural(free.settings.minutes, 'minute', 'minutes')} · ${formatNumber(free.settings.max_per_woman_per_day)} au plus par femme et par jour`
                : 'coupée'}
            </Badge>
          </h3>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div data-testid="new-men-granted">
              <StatTile
                label="Hommes qui l’ont reçue"
                value={formatNumber(free.granted)}
                hint={`aujourd’hui ${formatNumber(free.granted_today)} · 7 jours ${formatNumber(free.granted_d7)}`}
                accent={free.granted > 0}
              />
            </div>
            <div data-testid="new-men-free-cost">
              <StatTile
                label="Payé par Karea aux femmes"
                value={free.women_usd === null ? plural(free.women_credits, 'crédit', 'crédits') : formatUsd(free.women_usd)}
                hint={`${plural(free.women_credits, 'crédit', 'crédits')} pour ${plural(free.free_minutes, 'minute', 'minutes')}`}
              />
            </div>
            <div data-testid="new-men-free-tokens">
              <StatTile label="Tokens non débités" value={formatNumber(free.free_tokens)} hint="prix habituel des minutes offertes" />
            </div>
            <div data-testid="new-men-buyers">
              <StatTile
                label="Ont acheté ensuite"
                value={formatNumber(free.buyers)}
                hint={`${percent(free.buyers, free.granted)} · ${plural(free.buyers_tokens, 'token acheté', 'tokens achetés')}`}
                accent={free.buyers > 0}
              />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-white/45">
            Les minutes offertes sont aussi des lignes « call_minute » dans les transactions (même prix, mêmes parts) : la Vue d’ensemble les compte
            dans les tokens dépensés, alors que l’homme n’a rien payé.
          </p>
          {free.recent.length > 0 && (
            <ul className="divide-y divide-white/[0.05] text-xs" data-testid="new-men-free-recent">
              {free.recent.map((r) => (
                <li key={`${r.man_id}-${r.created_at}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="w-32 shrink-0 text-white/45">{formatDateTime(r.created_at)}</span>
                  <Link href={`/admin/users/${r.man_id}`} className="font-semibold hover:underline">
                    {r.man_name}
                  </Link>
                  <span className="text-white/40">→</span>
                  {r.woman_id ? (
                    <Link href={`/admin/users/${r.woman_id}`} className="font-semibold hover:underline">
                      {r.woman_name}
                    </Link>
                  ) : (
                    <span className="text-white/60">{r.woman_name}</span>
                  )}
                  <span className="text-white/50">
                    {plural(r.minutes, 'min', 'min')} · {plural(r.credits, 'crédit', 'crédits')}
                  </span>
                  {r.bought_after && <Badge tone="green">a acheté ensuite</Badge>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Messages d'accueil */}
      {welcome && (
        <div className="space-y-3" data-testid="new-men-welcome">
          <h3 className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/60">
            Messages d’accueil
            <Badge tone={welcome.settings.enabled ? 'green' : 'neutral'}>
              {welcome.settings.enabled
                ? `${formatNumber(welcome.settings.max_per_man)} au plus par homme · ${formatNumber(welcome.settings.new_man_days)} jours`
                : 'coupés'}
            </Badge>
            <Badge tone={welcome.settings.reminder_enabled ? 'green' : 'amber'}>
              {welcome.settings.reminder_enabled
                ? `rappel tous les ${formatNumber(welcome.settings.reminder_interval_days)} jours au plus`
                : 'rappel coupé'}
            </Badge>
          </h3>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div data-testid="new-men-women-with-message">
              <StatTile
                label="Femmes vérifiées avec un message"
                value={`${formatNumber(welcome.verified_women_with_message)} / ${formatNumber(welcome.verified_women)}`}
                hint={`${plural(welcome.verified_women_without_bio, 'femme vérifiée', 'femmes vérifiées')} sans bio`}
              />
            </div>
            <div data-testid="new-men-deliveries">
              <StatTile
                label="Messages d’accueil envoyés"
                value={formatNumber(welcome.deliveries)}
                hint={`7 jours ${formatNumber(welcome.deliveries_d7)} · ${plural(welcome.men_reached, 'homme', 'hommes')}`}
                accent={welcome.deliveries > 0}
              />
            </div>
            <div data-testid="new-men-followups">
              <StatTile
                label="Suivis d’un appel"
                value={formatNumber(welcome.called)}
                hint={`${percent(welcome.called, welcome.deliveries)} · ${formatNumber(welcome.answered)} décroché(s) · ${formatNumber(welcome.replied)} réponse(s)`}
              />
            </div>
            <div data-testid="new-men-reminders">
              <StatTile label="Rappels envoyés" value={formatNumber(welcome.reminders_sent)} hint={`7 jours ${formatNumber(welcome.reminders_d7)}`} />
            </div>
          </div>
          {welcome.recent.length > 0 && (
            <ul className="divide-y divide-white/[0.05] text-xs" data-testid="new-men-welcome-recent">
              {welcome.recent.map((r) => (
                <li key={`${r.man_id}-${r.woman_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="w-32 shrink-0 text-white/45">{formatDateTime(r.created_at)}</span>
                  <Link href={`/admin/users/${r.woman_id}`} className="font-semibold hover:underline">
                    {r.woman_name}
                  </Link>
                  <span className="text-white/40">→</span>
                  <Link href={`/admin/users/${r.man_id}`} className="font-semibold hover:underline">
                    {r.man_name}
                  </Link>
                  {r.replied && <Badge tone="sky">a répondu</Badge>}
                  {r.answered ? <Badge tone="green">appel décroché</Badge> : r.called ? <Badge tone="amber">a appelé</Badge> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
