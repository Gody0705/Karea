'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  AUTO_RESULT_LABELS,
  DETECTED_GENDER_LABELS,
  FEMALE_TASK_LABELS,
  LOG_ACTION_LABELS,
  REPORT_DECISION_LABELS,
  REPORT_REASON_LABELS,
  SELFIE_STATE_LABELS,
  WELCOME_BONUS_STATUS_LABELS,
  adminErrorMessage,
  countryName,
  formatDateTime,
  formatDay,
  formatNumber,
  formatPercent,
  manReferralReasonLabel,
} from '@/lib/admin/format'
import type { AdminLogRow, AdminReportAction, ReportReason } from '@/types/database'
import { Badge, CARD, EmptyState, ErrorBox, INPUT, PageHeader, Pagination } from './ui'

const PAGE_SIZE = 50
const DANGER = new Set(['ban_user', 'delete_user', 'remove_photo', 'remove_profile_photo', 'purge_messages'])
const WARNING = new Set([
  'warn_user',
  'suspend_user',
  'reject_verification',
  'verification_reset',
  'manual_verification_cancel',
  'adjust_credits',
  'auto_warning',
  'update_setting',
  'save_token_pack',
  'save_gift',
  'save_currency',
  'update_female_level',
  'update_female_task',
  'save_rating_badge',
])

/** Noms lisibles des champs modifiés dans les Réglages (packs, cadeaux, monnaies). */
const FIELD_LABELS: Record<string, string> = {
  tokens: 'tokens',
  price: 'prix',
  is_popular: 'populaire',
  display_order: 'ordre',
  sort_order: 'ordre',
  is_active: 'actif',
  name: 'nom',
  emoji: 'emoji',
  country_name: 'pays',
  currency_code: 'monnaie',
  currency_symbol: 'symbole',
  usd_rate: 'taux pour 1 $',
  rounding_step: 'arrondi',
  min_weekly_credits: 'dès (crédits / semaine)',
  max_price_per_minute: 'prix max. (tokens/min)',
  target: 'objectif',
  reward_credits: 'récompense (crédits)',
  min_call_seconds: 'durée min. d’un appel (s)',
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'oui' : 'non') : typeof v === 'object' ? JSON.stringify(v) : String(v))

/** « prix 4.99 → 5.99, actif oui → non » ou la liste des valeurs pour une création. */
function diff(before: unknown, after: unknown): string | null {
  const a = (after ?? {}) as Record<string, unknown>
  if (!before) {
    return Object.entries(a)
      .map(([k, v]) => `${FIELD_LABELS[k] ?? k} ${show(v)}`)
      .join(', ')
  }
  const b = before as Record<string, unknown>
  const parts = Object.keys(a)
    .filter((k) => show(b[k]) !== show(a[k]))
    .map((k) => `${FIELD_LABELS[k] ?? k} ${show(b[k])} → ${show(a[k])}`)
  return parts.join(', ') || null
}

/** Résumé lisible des détails techniques d'une action. */
function summary(log: AdminLogRow): string | null {
  const d = log.details as Record<string, unknown>
  switch (log.action) {
    case 'auto_warning':
    case 'take_report':
      return d.report_reason ? `signalement : ${REPORT_REASON_LABELS[d.report_reason as ReportReason] ?? String(d.report_reason)}` : null
    case 'view_report_conversation':
      return `${formatNumber(Number(d.messages ?? 0))} message(s) lus`
    case 'purge_messages':
      return `${formatNumber(Number(d.messages ?? 0))} message(s) de plus de ${d.days ?? '?'} jours supprimés (conversations signalées conservées)`
    case 'update_setting': {
      const text = `${String(d.key)} : ${show(d.before)} → ${show(d.after)}`
      return d.platform_after !== undefined ? `${text} (part plateforme ${show(d.platform_before)} → ${show(d.platform_after)})` : text
    }
    case 'save_token_pack':
    case 'save_gift':
    case 'save_currency': {
      const what = log.action === 'save_token_pack' ? 'Pack' : log.action === 'save_gift' ? 'Cadeau' : `Monnaie ${String(d.key ?? '')}`
      const change = diff(d.before, d.after)
      return `${what} ${d.created ? 'créé' : 'modifié'}${change ? ` : ${change}` : ''}`
    }
    case 'update_female_level': {
      const change = diff(d.before, d.after)
      const adjusted = Number(d.prices_adjusted ?? 0)
      return `Niveau ${String(d.level ?? '?')}${change ? ` : ${change}` : ''}${adjusted > 0 ? ` · prix baissé pour ${formatNumber(adjusted)} femme(s)` : ''}`
    }
    case 'set_female_manual_level':
    case 'remove_female_manual_level': {
      const before = d.before as { level?: number; until?: string | null } | null | undefined
      const period = (until: unknown) => (until ? `jusqu’au ${formatDay(String(until))} inclus` : 'sans date de fin')
      const head =
        log.action === 'set_female_manual_level'
          ? `Niveau ${String(d.level ?? '?')} fixé ${period(d.until)}${before ? ` (remplace le niveau ${String(before.level ?? '?')} ${period(before.until)})` : ''}`
          : `Niveau ${String(before?.level ?? '?')} retiré`
      return `${head} · niveau appliqué ${String(d.level_before ?? '?')} → ${String(d.level_after ?? '?')}`
    }
    case 'update_female_task': {
      const change = diff(d.before, d.after)
      const name = FEMALE_TASK_LABELS[String(d.task_key)] ?? String(d.task_key ?? '?')
      return `Tâche « ${name} »${change ? ` : ${change}` : ''}`
    }
    case 'save_rating_badge': {
      // Les noms dans les autres langues sont résumés en « traductions modifiées »
      const withoutLabels = (v: unknown) => {
        if (!v) return v
        const copy = { ...(v as Record<string, unknown>) }
        delete copy.labels
        return copy
      }
      const otherLabels = (v: unknown) => {
        const labels = { ...(((v as Record<string, unknown> | null)?.labels ?? {}) as Record<string, unknown>) }
        delete labels.fr
        return JSON.stringify(Object.entries(labels).sort())
      }
      const after = (d.after ?? {}) as Record<string, unknown>
      const parts = [diff(withoutLabels(d.before), withoutLabels(d.after)), d.before && otherLabels(d.before) !== otherLabels(d.after) ? 'traductions modifiées' : null]
        .filter(Boolean)
        .join(', ')
      return `Badge « ${String(after.name ?? d.key ?? '?')} » ${d.created ? 'créé' : 'modifié'}${parts ? ` : ${parts}` : ''}`
    }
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
    case 'dismiss_report': {
      if (!d.action) return null
      const decision = REPORT_DECISION_LABELS[d.action as AdminReportAction] ?? String(d.action)
      return `${decision}${d.auto_warning_cancelled ? ' · avertissement automatique annulé' : ''}`
    }
    case 'auto_verification': {
      // Le résultat est déjà dans le motif ; on le rappelle seulement s'il manque
      const parts = log.reason ? [] : [AUTO_RESULT_LABELS[String(d.outcome)] ?? String(d.outcome ?? '')]
      // Pourcentage du genre : Amazon seulement (Face++ donne le genre sans pourcentage)
      if (d.gender !== undefined || d.gender_confidence !== undefined) {
        const gender = d.gender !== undefined ? (DETECTED_GENDER_LABELS[String(d.gender)] ?? String(d.gender)) : ''
        const confidence = d.gender_confidence !== undefined ? formatPercent(Number(d.gender_confidence)) : ''
        const seuil = d.gender_threshold !== undefined ? ` (seuil ${formatPercent(Number(d.gender_threshold))})` : ''
        parts.push(`genre détecté : ${[gender, confidence].filter(Boolean).join(' ')}${seuil}`)
      }
      if (d.similarity !== undefined) {
        const seuil = d.threshold !== undefined ? ` (seuil ${formatPercent(Number(d.threshold))})` : ' (sans seuil)'
        parts.push(`ressemblance ${formatPercent(Number(d.similarity))}${seuil}`)
      }
      if (d.provider !== undefined) parts.push(`service : ${d.provider === 'facepp' ? 'Face++' : d.provider === 'rekognition' ? 'Amazon Rekognition' : String(d.provider)}`)
      if (d.attempts_24h !== undefined) parts.push(`${d.attempts_24h} tentative(s) sur 24 h`)
      if (d.error) parts.push(`erreur : ${String(d.error)}`)
      return parts.filter(Boolean).join(' · ')
    }
    case 'manual_verification':
    case 'manual_verification_cancel': {
      const parts = [
        log.action === 'manual_verification' ? 'décision manuelle (pas Face++)' : null,
        d.selfie ? SELFIE_STATE_LABELS[String(d.selfie)] ?? String(d.selfie) : null,
        d.face_list === 'not_checkable' ? 'liste privée Face++ non vérifiable' : d.face_list === 'selfie_kept' ? 'selfie gardé pour le contrôle Face++' : null,
        d.welcome_bonus
          ? `bonus de bienvenue ${WELCOME_BONUS_STATUS_LABELS[String(d.welcome_bonus)] ?? String(d.welcome_bonus)}${d.welcome_bonus_reason === 'same_device' ? ' (même appareil qu’un autre compte)' : ''}${log.action === 'manual_verification_cancel' && d.welcome_bonus === 'granted' ? ' (pas repris)' : ''}`
          : log.action === 'manual_verification'
            ? 'aucun bonus de bienvenue réservé'
            : null,
      ]
      return parts.filter(Boolean).join(' · ')
    }
    case 'referral_attach': {
      // Le compte de la marraine est un lien dans la fiche de la filleule ; ici, le code et la règle appliquée
      const parts = [
        d.code ? `code ${String(d.code)}` : null,
        d.bonus_percent !== undefined && d.bonus_days !== undefined ? `${formatNumber(Number(d.bonus_percent))} % pendant ${formatNumber(Number(d.bonus_days))} jours` : null,
        d.verified_at ? `jours comptés depuis sa vérification du ${formatDay(String(d.verified_at))}` : 'pas encore vérifiée : les jours partiront de sa vérification',
      ]
      return parts.filter(Boolean).join(' · ')
    }
    case 'man_referral_grant':
    case 'man_referral_refuse': {
      // Bonus « à revoir » du parrainage des hommes : montant (si versé) et pourquoi c'était à revoir
      const parts = [
        log.action === 'man_referral_grant' && d.tokens !== undefined ? `${formatNumber(Number(d.tokens))} tokens au parrain` : null,
        d.review_reason ? `à revoir : ${manReferralReasonLabel(String(d.review_reason))}` : null,
      ]
      return parts.filter(Boolean).join(' · ') || null
    }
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
