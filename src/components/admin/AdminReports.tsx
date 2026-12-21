'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertOctagon,
  Ban,
  CheckCheck,
  Flag,
  Gift,
  Hand,
  Loader2,
  MessageSquare,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Timer,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { MEDIA_URL_TTL_SECONDS, MESSAGE_MEDIA_BUCKET } from '@/lib/messaging/media'
import {
  REPORT_DECISION_LABELS,
  REPORT_REASON_LABELS,
  REPORT_STAGE_LABELS,
  adminErrorMessage,
  formatDateTime,
  formatDuration,
  formatNumber,
} from '@/lib/admin/format'
import type { AdminReportAction, AdminReportConversation, AdminReportFilter, AdminReportRow, ReportStage } from '@/types/database'
import {
  AccountStatusBadge,
  Badge,
  BTN_DANGER,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_WARNING,
  CARD,
  ConfirmDialog,
  DurationPicker,
  EmptyState,
  ErrorBox,
  GenderBadge,
  PageHeader,
  Pagination,
  Toast,
  UserAvatar,
  isValidSuspensionDays,
} from './ui'

const PAGE_SIZE = 30
const TABS: { key: AdminReportFilter; label: string }[] = [
  { key: 'open', label: 'À traiter' },
  { key: 'new', label: 'Nouveaux' },
  { key: 'in_progress', label: 'En cours' },
  { key: 'resolved', label: 'Traités' },
  { key: 'dismissed', label: 'Rejetés' },
  { key: 'all', label: 'Tous' },
]

const ACTIONS: Record<AdminReportAction, { title: string; label: string; tone: 'primary' | 'danger' | 'warning'; message: string }> = {
  dismiss: { title: 'Rejeter le signalement', label: 'Rejeter', tone: 'primary', message: 'Signalement rejeté : l’avertissement automatique est annulé.' },
  resolve: { title: 'Classer sans sanction', label: 'Classer', tone: 'primary', message: 'Signalement traité, sans sanction.' },
  warn: { title: 'Avertir la personne signalée', label: 'Avertir', tone: 'warning', message: 'Avertissement envoyé, signalement traité.' },
  suspend: { title: 'Suspendre la personne signalée', label: 'Suspendre', tone: 'warning', message: 'Compte suspendu, signalement traité.' },
  ban: { title: 'Bannir la personne signalée', label: 'Bannir', tone: 'danger', message: 'Compte banni, signalement traité.' },
}

const STAGE_TONES: Record<ReportStage, 'sky' | 'amber' | 'green' | 'neutral'> = {
  new: 'sky',
  in_progress: 'amber',
  resolved: 'green',
  dismissed: 'neutral',
}

/** Statut affiché (déduit du statut en base si le SQL de l'étape 3 n'est pas encore exécuté). */
const stageOf = (r: AdminReportRow): ReportStage => r.stage ?? (r.status === 'open' ? 'new' : r.status)

/** Pseudo seul, à partir d'un libellé « Pseudo <e-mail> » du journal. */
const shortLabel = (label: string | null | undefined) => (label ? label.replace(/\s*<[^>]*>\s*$/, '') || label : null)

function Person({
  id,
  name,
  avatar,
  gender,
  size = 44,
  testId,
}: {
  id: string | null
  name: string | null
  avatar?: string | null
  gender?: 'male' | 'female' | null
  size?: number
  testId?: string
}) {
  if (!id) return <span className="text-white/45">un compte supprimé</span>
  return (
    <Link href={`/admin/users/${id}`} className="inline-flex min-w-0 items-center gap-2.5" data-testid={testId}>
      <UserAvatar url={avatar} name={name} size={size} />
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="truncate font-bold hover:underline">{name || 'Sans pseudo'}</span>
        <GenderBadge gender={gender} />
      </span>
    </Link>
  )
}

/** Conversation concernée par un signalement (la consultation est notée au journal). */
function ConversationDialog({ report, onClose }: { report: AdminReportRow; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [data, setData] = useState<AdminReportConversation | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Photos et vidéos de la conversation : lien signé par message (équipe seulement)
  const [media, setMedia] = useState<Record<string, { url: string | null; type: 'image' | 'video' }>>({})

  useEffect(() => {
    let cancelled = false
    supabase.rpc('admin_get_report_conversation', { p_report_id: report.id }).then(({ data: result, error: rpcError }) => {
      if (cancelled) return
      if (rpcError) setError(adminErrorMessage(rpcError))
      else setData(result)
    })
    return () => {
      cancelled = true
    }
  }, [supabase, report.id])

  const hasMedia = !!data?.messages?.some((m) => m.message_type === 'image' || m.message_type === 'video')
  useEffect(() => {
    if (!hasMedia) return
    let cancelled = false
    ;(async () => {
      const { data: rows } = await supabase.rpc('admin_get_report_media', { p_report_id: report.id })
      const list = Array.isArray(rows) ? rows : []
      if (list.length === 0 || cancelled) return
      const { data: signed } = await supabase.storage
        .from(MESSAGE_MEDIA_BUCKET)
        .createSignedUrls(list.map((r) => r.media_path), MEDIA_URL_TTL_SECONDS)
      const byPath = new Map((signed ?? []).map((x) => [x.path, x.error ? null : x.signedUrl]))
      if (cancelled) return
      setMedia(Object.fromEntries(list.map((r) => [r.id, { url: byPath.get(r.media_path) ?? null, type: r.message_type }])))
    })()
    return () => {
      cancelled = true
    }
  }, [supabase, report.id, hasMedia])

  const nameOf = (senderId: string) =>
    senderId === data?.man?.id ? data?.man?.name : senderId === data?.woman?.id ? data?.woman?.name : 'Membre'

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Conversation signalée"
        className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl border border-white/10 bg-[#120E1D] text-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="report-conversation"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] p-5">
          <div>
            <h2 className="text-base font-extrabold">Conversation signalée</h2>
            <p className="mt-0.5 text-xs text-white/50">
              {data?.available ? `${data.man?.name ?? 'Homme'} et ${data.woman?.name ?? 'Femme'} · ${formatNumber(data.messages_count)} message(s)` : 'Chargement…'}
            </p>
            <p className="mt-1 text-[11px] text-white/40">Votre consultation est enregistrée dans le Journal.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-white/50 hover:text-white cursor-pointer" aria-label="Fermer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5">
          <ErrorBox message={error} />
          {!data && !error && (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-white/40" />
            </div>
          )}
          {data && !data.available && <EmptyState>Aucune conversation entre ces deux personnes.</EmptyState>}
          {data?.available && data.messages?.length === 0 && <EmptyState>Conversation vide (messages déjà supprimés).</EmptyState>}
          {data?.available &&
            data.messages?.map((m) => {
              const fromReported = m.sender_id === report.reported_id
              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-3 text-sm ${fromReported ? 'border-red-500/30 bg-red-500/[0.06]' : 'border-white/[0.06] bg-white/[0.03]'}`}
                  data-testid="report-message"
                >
                  <p className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                    <span className={`font-bold ${fromReported ? 'text-red-200' : 'text-white/75'}`}>{nameOf(m.sender_id)}</span>
                    {fromReported && <span className="text-red-300/80">personne signalée</span>}
                    <span className="ms-auto">{formatDateTime(m.created_at)}</span>
                  </p>
                  {m.gift ? (
                    <p className="flex items-center gap-1.5 text-white/80">
                      <Gift className="h-3.5 w-3.5 text-[#FF7AA8]" />
                      Cadeau : {m.gift.emoji} {m.gift.name}
                    </p>
                  ) : m.message_type === 'image' || m.message_type === 'video' ? (
                    media[m.id]?.url ? (
                      m.message_type === 'image' ? (
                        <a href={media[m.id].url ?? undefined} target="_blank" rel="noreferrer" data-testid="report-media">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={media[m.id].url ?? undefined} alt="Photo envoyée" className="max-h-64 rounded-xl object-contain" />
                        </a>
                      ) : (
                        <video src={media[m.id].url ?? undefined} controls playsInline preload="metadata" className="max-h-64 rounded-xl" data-testid="report-media" />
                      )
                    ) : (
                      <p className="text-white/60">{m.message_type === 'image' ? '📷 Photo' : '🎥 Vidéo'} {media[m.id] ? '(fichier indisponible)' : ''}</p>
                    )
                  ) : (
                    <p className="whitespace-pre-line break-words text-white/85">{m.content}</p>
                  )}
                </div>
              )
            })}
        </div>

        {data?.available && (
          <p className="border-t border-white/[0.06] px-5 py-3 text-[11px] text-white/45">
            {data.held
              ? 'Conversation conservée jusqu’au traitement du signalement, même après les 7 jours habituels.'
              : `Signalement traité : les messages seront supprimés après ${data.retention_days ?? 7} jours, comme les autres.`}
          </p>
        )}
      </div>
    </div>
  )
}

/** Signalements : « Mineur » non traités d'abord, puis les dossiers « À étudier », puis les plus récents. */
export function AdminReports() {
  const supabase = useMemo(() => createClient(), [])
  const [tab, setTab] = useState<AdminReportFilter>('open')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<AdminReportRow[]>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ report: AdminReportRow; action: AdminReportAction } | null>(null)
  const [conversation, setConversation] = useState<AdminReportRow | null>(null)
  const [takingId, setTakingId] = useState<string | null>(null)
  const [days, setDays] = useState(7)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_reports', { p_status: tab, p_limit: PAGE_SIZE, p_offset: page * PAGE_SIZE }).then(({ data, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setRows(data ?? [])
          setTotal(Number(data?.[0]?.total_count ?? 0))
          setError(null)
        }
        setIsLoading(false)
      }),
    [supabase, tab, page]
  )

  useEffect(() => {
    void load()
  }, [load])

  const flash = (message: string) => {
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
  }

  const quick = (report: AdminReportRow, action: AdminReportAction) => {
    setDays(7)
    setPending({ report, action })
  }

  const take = async (report: AdminReportRow) => {
    setTakingId(report.id)
    const { error: rpcError } = await supabase.rpc('admin_take_report', { p_report_id: report.id })
    setTakingId(null)
    if (rpcError) {
      setError(adminErrorMessage(rpcError))
      return
    }
    flash('Signalement pris en charge : statut « En cours ».')
    setIsLoading(true)
    await load()
  }

  const config = pending ? ACTIONS[pending.action] : null

  return (
    <div data-testid="admin-reports">
      <PageHeader
        title="Signalements"
        subtitle="« Mineur » toujours en tête, puis les dossiers « À étudier ». Chaque signalement donne un avertissement automatique ; un bannissement est toujours décidé par vous."
      />

      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist" aria-label="Statut des signalements">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setIsLoading(true)
              setPage(0)
              setTab(t.key)
            }}
            className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${tab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'}`}
            data-testid={`reports-tab-${t.key}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorBox message={error} />

      {isLoading && rows.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState>{tab === 'open' || tab === 'new' ? 'Aucun signalement à traiter. 🎉' : 'Aucun signalement dans cette catégorie.'}</EmptyState>
      ) : (
        <ul className={`space-y-3 ${isLoading ? 'opacity-60' : ''}`}>
          {rows.map((r) => {
            const stage = stageOf(r)
            const isOpen = r.status === 'open'
            const isMinor = r.reason === 'minor'
            // Avant l'étape 3 : ancien critère (3 signalements ouverts)
            const toReview = r.to_review ?? (isOpen && Number(r.reported_open_reports) >= 3)
            const reporters = r.reported_reporters ?? Number(r.reported_open_reports)
            const decision = r.resolution ? REPORT_DECISION_LABELS[r.resolution as AdminReportAction] : null
            return (
              <li
                key={r.id}
                className={`${CARD} overflow-hidden ${isMinor && isOpen ? 'border-red-500/60 bg-red-500/[0.05]' : toReview ? 'border-orange-500/60 bg-orange-500/[0.04]' : ''}`}
                data-testid="admin-report"
                data-stage={stage}
              >
                {isMinor && isOpen && (
                  <div className="flex items-center gap-2 bg-red-500/20 px-4 py-2 text-xs font-extrabold text-red-100" role="alert" data-testid="report-minor-alert">
                    <AlertOctagon className="h-4 w-4 shrink-0" />
                    MINEUR — prioritaire : à traiter en premier
                  </div>
                )}
                {toReview && (
                  <div className="flex items-center gap-2 bg-orange-500/20 px-4 py-2 text-xs font-extrabold text-orange-100" role="alert" data-testid="report-review-alert">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    À ÉTUDIER — signalé par {formatNumber(reporters)} personnes différentes
                    {r.review_threshold ? <span className="font-semibold text-orange-100/70">(seuil : {r.review_threshold})</span> : null}
                  </div>
                )}

                <div className="p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0">
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-white/40">Personne signalée</p>
                      <Person id={r.reported_id} name={r.reported_name} avatar={r.reported_avatar} gender={r.reported_gender} testId="report-reported" />
                    </div>
                    <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5">
                      <AccountStatusBadge status={r.reported_account_status} />
                      <span data-testid="report-stage">
                        <Badge tone={STAGE_TONES[stage]}>{REPORT_STAGE_LABELS[stage]}</Badge>
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <Badge tone={isMinor ? 'red' : 'pink'}>
                      {isMinor ? <AlertOctagon className="h-3 w-3" /> : <Flag className="h-3 w-3" />}
                      {REPORT_REASON_LABELS[r.reason]}
                    </Badge>
                    <span className="ms-auto text-white/40">{formatDateTime(r.created_at)}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                    <span>Signalé par</span>
                    <Person id={r.reporter_id} name={r.reporter_name} avatar={r.reporter_avatar} gender={r.reporter_gender} size={24} testId="report-reporter" />
                  </div>

                  {r.details && <p className="mt-2 whitespace-pre-line rounded-xl bg-black/25 p-3 text-sm text-white/80">{r.details}</p>}

                  {/* Appel ou conversation concernés */}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs" data-testid="report-context">
                    {r.call_session_id && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-white/70">
                        <PhoneCall className="h-3.5 w-3.5" />
                        {r.call_type === 'random' ? 'Appel Hasard' : 'Appel'}
                        {r.call_started_at ? ` du ${formatDateTime(r.call_started_at)} · ${formatDuration(r.call_duration_seconds)}` : ' non décroché'}
                      </span>
                    )}
                    {r.conversation_id ? (
                      <button
                        type="button"
                        onClick={() => setConversation(r)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-white/75 hover:bg-white/[0.08] cursor-pointer"
                        data-testid="report-open-conversation"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Lire la conversation ({formatNumber(r.conversation_messages ?? 0)} message{Number(r.conversation_messages) > 1 ? 's' : ''})
                        {r.conversation_held && <span className="text-emerald-300/90">· conservée jusqu’au traitement</span>}
                      </button>
                    ) : (
                      !r.call_session_id && <span className="text-white/35">Ni appel ni conversation rattachés.</span>
                    )}
                  </div>

                  {r.auto_warning && (
                    <p className={`mt-2 flex items-center gap-1.5 text-[11px] ${r.auto_warning === 'warning' ? 'text-amber-200/80' : 'text-white/40'}`} data-testid="report-auto-warning">
                      {r.auto_warning === 'warning' ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                      {r.auto_warning === 'warning' ? 'Avertissement automatique envoyé à la personne signalée' : 'Avertissement automatique annulé (signalement rejeté)'}
                    </p>
                  )}

                  {stage === 'in_progress' && (
                    <p className="mt-2 text-[11px] text-amber-200/80">
                      Pris en charge {r.taken_by_label ? `par ${shortLabel(r.taken_by_label)} ` : ''}le {formatDateTime(r.taken_at)}
                    </p>
                  )}

                  {!isOpen && (
                    <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs" data-testid="report-decision">
                      <p className="flex flex-wrap items-center gap-2 font-bold text-white/85">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                        {decision ?? REPORT_STAGE_LABELS[stage]}
                        <span className="font-normal text-white/40">
                          {r.handled_by_label ? `par ${shortLabel(r.handled_by_label)} · ` : ''}
                          {formatDateTime(r.handled_at)}
                        </span>
                      </p>
                      {r.resolution_reason && <p className="mt-1 whitespace-pre-line text-white/70">Motif : {r.resolution_reason}</p>}
                    </div>
                  )}

                  {isOpen && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.06] pt-3">
                      {stage === 'new' && r.stage && (
                        <button type="button" className={BTN_PRIMARY} onClick={() => void take(r)} disabled={takingId === r.id} data-testid="report-take">
                          {takingId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hand className="h-4 w-4" />}
                          Prendre en charge
                        </button>
                      )}
                      <button type="button" className={BTN_GHOST} onClick={() => quick(r, 'dismiss')} data-testid="report-dismiss">
                        <X className="h-4 w-4" />
                        Rejeter
                      </button>
                      <button type="button" className={BTN_GHOST} onClick={() => quick(r, 'resolve')} data-testid="report-resolve">
                        <CheckCheck className="h-4 w-4" />
                        Classer
                      </button>
                      <button type="button" className={BTN_WARNING} onClick={() => quick(r, 'warn')} data-testid="report-warn">
                        <ShieldAlert className="h-4 w-4" />
                        Avertir
                      </button>
                      <button type="button" className={BTN_WARNING} onClick={() => quick(r, 'suspend')} data-testid="report-suspend">
                        <Timer className="h-4 w-4" />
                        Suspendre
                      </button>
                      <button type="button" className={BTN_DANGER} onClick={() => quick(r, 'ban')} data-testid="report-ban">
                        <Ban className="h-4 w-4" />
                        Bannir
                      </button>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={(p) => { setIsLoading(true); setPage(p) }} />

      {pending && config && (
        <ConfirmDialog
          title={config.title}
          description={
            <>
              <span className="font-semibold text-white">{pending.report.reported_name || 'Ce membre'}</span> — {REPORT_REASON_LABELS[pending.report.reason]}.{' '}
              {pending.action === 'dismiss'
                ? 'Le signalement est rejeté et l’avertissement automatique reçu par ce membre est annulé.'
                : pending.action === 'resolve'
                  ? 'Le signalement est traité, sans autre sanction (l’avertissement automatique reste).'
                  : 'La sanction est appliquée et le signalement marqué comme traité.'}
            </>
          }
          confirmLabel={config.label}
          tone={config.tone}
          reason="required"
          valid={pending.action !== 'suspend' || isValidSuspensionDays(days)}
          reasonPlaceholder={pending.action === 'warn' || pending.action === 'suspend' || pending.action === 'ban' ? 'Motif (visible par le membre et dans le journal)' : 'Motif de la décision (visible dans le journal)'}
          onConfirm={async (reason) => {
            const { error: rpcError } = await supabase.rpc('admin_handle_report', {
              p_report_id: pending.report.id,
              p_action: pending.action,
              p_reason: reason,
              p_days: pending.action === 'suspend' ? days : null,
            })
            if (rpcError) throw rpcError
            setPending(null)
            flash(config.message)
            setIsLoading(true)
            await load()
          }}
          onClose={() => setPending(null)}
        >
          {pending.action === 'suspend' && <DurationPicker days={days} onChange={setDays} />}
          {pending.action === 'ban' && (
            <p className="rounded-xl border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs text-red-200/90">
              Les appareils utilisés par ce compte seront aussi bloqués. Pour bloquer un numéro de téléphone, bannissez depuis la fiche du membre.
            </p>
          )}
        </ConfirmDialog>
      )}

      {conversation && <ConversationDialog report={conversation} onClose={() => setConversation(null)} />}

      <Toast message={toast} />
    </div>
  )
}
