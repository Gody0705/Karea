'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Info, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatNumber, formatUsd } from '@/lib/admin/format'
import { parseWelcomeBonusReview, type WelcomeBonusReview } from '@/lib/welcomeBonusReview'
import type { AdminWelcomeBonus, AdminWelcomeBonusStatus, AdminWelcomeBonuses as AdminWelcomeBonusesData } from '@/types/database'
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, Badge, CARD, ConfirmDialog, ErrorBox, Toast, UserAvatar } from './ui'

type StatusFilter = 'all' | AdminWelcomeBonusStatus
type Decision = { bonus: AdminWelcomeBonus; action: 'grant' | 'refuse' }

const STATUS_LABELS: Record<AdminWelcomeBonusStatus, string> = {
  pending: 'En attente',
  granted: 'Versé',
  blocked: 'Bloqué',
  refused: 'Refusé',
}
const STATUS_TONES: Record<AdminWelcomeBonusStatus, 'green' | 'amber' | 'red' | 'sky'> = {
  pending: 'sky',
  granted: 'green',
  blocked: 'amber',
  refused: 'red',
}
const STATUS_ORDER: AdminWelcomeBonusStatus[] = ['pending', 'granted', 'blocked', 'refused']

const KNOWN_ERRORS: Record<string, string> = {
  face_not_indexed: 'Visage pas encore ajouté à la liste privée',
  selfie_missing: 'Pas de selfie : la liste privée Face++ ne peut pas être vérifiée',
  not_verified_or_restricted: 'Compte plus vérifié, suspendu ou banni',
}

const percentFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

/** Bonus en attente d'une femme sans selfie validé (vérifiée à la main) : jamais versé tout seul */
const isMissingSelfie = (b: Pick<AdminWelcomeBonus, 'status' | 'last_error'>) => b.status === 'pending' && b.last_error === 'selfie_missing'

/** Face++ a trouvé des visages d'autres comptes sans donner de seuil : jamais versé tout seul, l'admin décide */
const pendingReview = (b: Pick<AdminWelcomeBonus, 'status' | 'last_error'>): WelcomeBonusReview | null =>
  b.status === 'pending' ? parseWelcomeBonusReview(b.last_error) : null

const resemblance = (review: WelcomeBonusReview) =>
  review.confidence === null ? 'inconnue' : `${percentFormat.format(review.confidence)} %`

/** Contrôle du visage, en clair */
function faceCheckLabel(b: AdminWelcomeBonus): string {
  if (isMissingSelfie(b)) return 'Contrôle du visage impossible : décision à prendre par un admin'
  if (b.status === 'pending' && b.check_attempts === 0) return 'Contrôle pas encore fait (à sa prochaine ouverture de l’appli)'
  const parts: string[] = []
  // Aussi après la décision de l'admin (le code reste dans last_error)
  const review = parseWelcomeBonusReview(b.last_error)
  if (review) {
    parts.push(`Plus forte ressemblance ${resemblance(review)}, sans seuil de Face++`)
  } else if (b.face_confidence !== null && b.face_threshold !== null) {
    parts.push(`Plus forte ressemblance ${percentFormat.format(Number(b.face_confidence))} % (seuil ${percentFormat.format(Number(b.face_threshold))} %)`)
  } else if (b.face_indexed) {
    parts.push('Aucun visage semblable')
  }
  if (b.face_indexed) parts.push('visage dans la liste privée')
  if (b.check_attempts > 0) parts.push(`${formatNumber(b.check_attempts)} contrôle(s)`)
  return parts.join(' · ') || '—'
}

/**
 * Admin › Finances « Bonus de bienvenue » (admin_list_welcome_bonuses) : bonus réservés, versés, bloqués (doublon
 * d'appareil ou de visage) et refusés. « Verser » ou « Refuser » avec motif obligatoire (admin_decide_welcome_bonus).
 */
export function AdminWelcomeBonuses() {
  const supabase = useMemo(() => createClient(), [])
  const [status, setStatus] = useState<StatusFilter>('all')
  const [data, setData] = useState<AdminWelcomeBonusesData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [decision, setDecision] = useState<Decision | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_welcome_bonuses', { p_status: status, p_limit: 200 }).then(({ data: result, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setData(result)
          setError(null)
        }
        setIsLoading(false)
      }),
    [supabase, status]
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const decide = async (reason: string) => {
    if (!decision) return
    const { bonus, action } = decision
    const { data: result, error: rpcError } = await supabase.rpc('admin_decide_welcome_bonus', { p_user_id: bonus.user_id, p_action: action, p_reason: reason })
    if (rpcError) throw rpcError
    setDecision(null)
    setToast(action === 'grant' ? `Bonus versé : ${formatNumber(result?.tokens ?? bonus.tokens ?? 0)} crédits.` : 'Bonus refusé.')
    refresh()
  }

  const counts = data?.counts
  const items = data?.items ?? []
  const tokensNow = data?.tokens_now ?? null
  const remaining = data?.remaining ?? null
  const reviewCount = items.filter((b) => pendingReview(b) !== null).length
  const decisionReview = decision ? pendingReview(decision.bonus) : null

  const filterButton = (value: StatusFilter, label: React.ReactNode, testId: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={status === value}
      onClick={() => {
        if (status === value) return
        setIsLoading(true)
        setStatus(value)
      }}
      className={`rounded-full border px-3 py-1 text-xs font-bold cursor-pointer ${status === value ? 'border-white/30 bg-white/[0.12] text-white' : 'border-white/10 text-white/55 hover:text-white'}`}
      data-testid={testId}
    >
      {label}
    </button>
  )

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="finance-welcome-bonus">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">Bonus de bienvenue</h2>
          <p className="text-[11px] text-white/45">
            Une place est réservée à la validation du visage d’une nouvelle femme. Le serveur cherche ensuite son visage dans la liste privée de Face++ : même visage
            ou même appareil qu’un compte qui a déjà le bonus = bloqué. Visage proche sans seuil de Face++ = « à revoir par l’admin », rien n’est versé tout seul.
            Sinon les crédits sont ajoutés à ses gains (retirables à partir du minimum de retrait). Les femmes ne voient jamais de dollars.
          </p>
        </div>
        <button type="button" className={BTN_GHOST} onClick={refresh} disabled={isLoading} aria-label="Actualiser les bonus de bienvenue">
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <ErrorBox message={error} />

      {data && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3" data-testid="welcome-bonus-summary">
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <dt className="text-white/50">Places restantes</dt>
            <dd className="mt-0.5 text-lg font-black tabular-nums" data-testid="welcome-bonus-remaining">
              {remaining === null ? '—' : formatNumber(remaining)}
            </dd>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <dt className="text-white/50">Valeur d’un bonus aujourd’hui</dt>
            <dd className="mt-0.5 text-lg font-black tabular-nums">
              {tokensNow === null ? '—' : `${formatNumber(tokensNow)} crédits`}
              <span className="block text-[10px] font-semibold text-white/40">{formatUsd(data.usd_value)} au taux de retrait</span>
            </dd>
          </div>
          <div className="col-span-2 rounded-2xl border border-white/[0.06] bg-black/20 p-3 sm:col-span-1">
            <dt className="text-white/50">Déjà versé</dt>
            <dd className="mt-0.5 text-lg font-black tabular-nums" data-testid="welcome-bonus-granted-total">
              {formatNumber(counts?.granted_tokens ?? 0)} crédits
              <span className="block text-[10px] font-semibold text-white/40">
                {formatUsd(counts?.granted_usd ?? 0)} · {formatNumber(counts?.granted ?? 0)} femme(s)
              </span>
            </dd>
          </div>
        </dl>
      )}

      {/* Compteurs (servent aussi de filtres) */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Statut">
        {filterButton('all', 'Tous', 'welcome-filter-all')}
        {STATUS_ORDER.map((s) =>
          filterButton(
            s,
            <>
              {STATUS_LABELS[s]} <span className="tabular-nums text-white/45">{formatNumber(counts?.[s] ?? 0)}</span>
            </>,
            `welcome-filter-${s}`
          )
        )}
      </div>

      {(counts?.blocked ?? 0) > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-semibold text-amber-100" data-testid="welcome-blocked-notice">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          {formatNumber(counts?.blocked ?? 0)} bonus bloqué(s) comme doublon. Comparez les deux comptes (lien sous « Statut ») : si ce sont bien deux personnes
          différentes, « Verser » leur donne le bonus.
        </p>
      )}

      {reviewCount > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-semibold text-amber-100" data-testid="welcome-review-notice">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {formatNumber(reviewCount)} bonus à revoir par l’admin : Face++ a trouvé un visage proche sans donner de seuil. Rien n’est versé tout seul ; comparez les
          comptes, puis « Verser » ou « Refuser ».
        </p>
      )}

      {!data && isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 text-xs text-white/50" data-testid="welcome-empty">
          Aucun bonus de bienvenue{status !== 'all' ? ` « ${STATUS_LABELS[status]} »` : ''} pour l’instant.
        </p>
      ) : (
        <div className={`mt-3 overflow-x-auto ${isLoading ? 'opacity-60' : ''}`}>
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-white/40">
              <tr>
                <th className="py-1.5 pe-3 font-bold">Date</th>
                <th className="py-1.5 pe-3 font-bold">Femme</th>
                <th className="py-1.5 pe-3 text-end font-bold">Crédits</th>
                <th className="py-1.5 pe-3 font-bold">Contrôle du visage</th>
                <th className="py-1.5 pe-3 font-bold">Statut</th>
                <th className="py-1.5 text-end font-bold">Décision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {items.map((b) => {
                const missingSelfie = isMissingSelfie(b)
                const review = pendingReview(b)
                const lastError = b.last_error && !missingSelfie && !parseWelcomeBonusReview(b.last_error) ? (KNOWN_ERRORS[b.last_error] ?? b.last_error) : null
                return (
                  <tr key={b.user_id} data-testid="welcome-row" data-status={b.status} data-user={b.user_id}>
                    <td className="whitespace-nowrap py-2 pe-3 align-top text-white/60">
                      {formatDateTime(b.created_at)}
                      {b.granted_at && <span className="block text-[10px] text-emerald-300/80">Versé {formatDateTime(b.granted_at)}</span>}
                      {b.seen_at && <span className="block text-[10px] text-white/40">Fenêtre vue {formatDateTime(b.seen_at)}</span>}
                    </td>
                    <td className="py-2 pe-3 align-top">
                      <Link href={`/admin/users/${b.user_id}`} className="inline-flex min-w-0 items-center gap-2 hover:underline">
                        <UserAvatar url={b.avatar_url} name={b.first_name} size={26} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{b.first_name || 'Sans prénom'}</span>
                          {b.member_label && <span className="block truncate text-[10px] text-white/40">{b.member_label}</span>}
                        </span>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap py-2 pe-3 text-end align-top tabular-nums">
                      <span className="font-bold">{b.tokens === null ? '—' : formatNumber(b.tokens)}</span>
                      {b.usd_value !== null && <span className="block text-[10px] text-white/40">{formatUsd(b.usd_value)}</span>}
                    </td>
                    <td className="max-w-[260px] py-2 pe-3 align-top text-white/60">
                      {missingSelfie && (
                        <span className="mb-1 block space-y-1" data-testid="welcome-no-selfie">
                          <Badge tone="amber">
                            <AlertTriangle className="h-3 w-3" />
                            Pas de selfie
                          </Badge>
                          <span className="block text-[10px] leading-snug text-amber-200/90">La liste privée Face++ ne peut pas être vérifiée.</span>
                        </span>
                      )}
                      {review && (
                        <span className="mb-1 block space-y-1" data-testid="welcome-review">
                          <Badge tone="amber">
                            <AlertTriangle className="h-3 w-3" />
                            À revoir par l’admin
                          </Badge>
                          <span className="block text-[10px] leading-snug text-amber-200/90">
                            Face++ a trouvé {review.faces === null ? 'un visage proche' : `${formatNumber(review.faces)} visage(s) d’autres comptes`} sans donner de seuil : rien
                            n’est versé tout seul.
                            {review.matchUserId && (
                              <>
                                {' '}
                                <Link href={`/admin/users/${review.matchUserId}`} className="font-semibold text-amber-100 underline" data-testid="welcome-review-match">
                                  Voir le compte le plus ressemblant
                                </Link>
                              </>
                            )}
                          </span>
                        </span>
                      )}
                      <span className="block leading-snug">{faceCheckLabel(b)}</span>
                      {b.last_check_at && <span className="block text-[10px] text-white/35">Dernier contrôle {formatDateTime(b.last_check_at)}</span>}
                      {lastError && b.status === 'pending' && (
                        <span className="mt-0.5 block break-words text-[10px] leading-snug text-amber-200/80" data-testid="welcome-last-error">
                          {lastError}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pe-3 align-top">
                      <Badge tone={STATUS_TONES[b.status]}>{STATUS_LABELS[b.status]}</Badge>
                      {b.status === 'blocked' && b.reason && (
                        <span className="mt-1 block text-[10px] leading-snug text-white/55" data-testid="welcome-duplicate">
                          {b.reason === 'same_face' ? 'Même visage que ' : 'Même appareil que '}
                          {b.duplicate_of ? (
                            <Link href={`/admin/users/${b.duplicate_of}`} className="font-semibold text-white/80 underline">
                              {b.duplicate_label || 'compte supprimé'}
                            </Link>
                          ) : (
                            'un autre compte'
                          )}
                        </span>
                      )}
                      {b.decided_at && (
                        <span className="mt-1 block text-[10px] text-white/40">
                          Par {b.decided_by_label || 'un admin'}, {formatDateTime(b.decided_at)}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-end align-top">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {b.status !== 'granted' && (
                          <button type="button" className={`${BTN_PRIMARY} px-3 py-1.5 text-xs`} onClick={() => setDecision({ bonus: b, action: 'grant' })} data-testid="welcome-grant">
                            Verser
                          </button>
                        )}
                        {(b.status === 'pending' || b.status === 'blocked') && (
                          <button type="button" className={`${BTN_DANGER} px-3 py-1.5 text-xs`} onClick={() => setDecision({ bonus: b, action: 'refuse' })} data-testid="welcome-refuse">
                            Refuser
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {decision && (
        <ConfirmDialog
          title={decision.action === 'grant' ? `Verser le bonus à ${decision.bonus.first_name || 'cette femme'} ?` : `Refuser le bonus de ${decision.bonus.first_name || 'cette femme'} ?`}
          description={
            decision.action === 'grant' ? (
              <>
                {formatNumber(decision.bonus.tokens ?? tokensNow ?? 0)} crédits ajoutés à ses gains (retirables à partir du minimum de retrait).
                {decision.bonus.status !== 'pending' && ' Une place de bonus est utilisée.'} Son visage n’est pas ajouté à la liste privée de Face++. Elle verra la
                fenêtre de bienvenue à sa prochaine ouverture de l’appli.
                {isMissingSelfie(decision.bonus) && (
                  <span className="mt-2 block rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200" data-testid="welcome-grant-no-selfie">
                    Pas de selfie : la liste privée Face++ n’a pas pu être vérifiée. Seul l’appareil a été contrôlé ; le numéro Mobile Money le sera au moment du retrait.
                  </span>
                )}
                {decisionReview && (
                  <span className="mt-2 block rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200" data-testid="welcome-grant-review">
                    À revoir : Face++ a trouvé un visage proche ({resemblance(decisionReview)}) sans donner de seuil. Vérifiez que ce sont bien deux personnes
                    différentes avant de verser.
                  </span>
                )}
              </>
            ) : (
              <>Elle ne recevra pas le bonus de bienvenue.{decision.bonus.status === 'pending' && ' Sa place est rendue.'} Un admin pourra encore le verser plus tard.</>
            )
          }
          confirmLabel={decision.action === 'grant' ? 'Verser' : 'Refuser'}
          tone={decision.action === 'grant' ? 'primary' : 'danger'}
          reason="required"
          reasonSuggestions={
            decision.action === 'grant'
              ? ['Deux personnes différentes après vérification', 'Appareil partagé, personnes différentes']
              : ['Même personne qu’un autre compte', 'Compte créé pour le bonus']
          }
          onConfirm={decide}
          onClose={() => setDecision(null)}
        />
      )}

      <Toast message={toast} />
    </section>
  )
}
