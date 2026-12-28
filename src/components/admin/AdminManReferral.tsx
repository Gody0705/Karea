'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, Check, HeartHandshake, Loader2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatDateTime, formatNumber, manReferralReasonLabel } from '@/lib/admin/format'
import type { AdminManReferral, AdminUserManReferrals, ManReferralReason, ManReferralWaitingFor } from '@/types/database'
import { BTN_DANGER, BTN_PRIMARY, Badge, CARD, ConfirmDialog, ErrorBox } from './ui'

/** Motif d'une décision : 3 caractères au moins (même règle que admin_decide_man_referral) */
const REASON_MIN_LENGTH = 3

const nameOf = (name: string | null | undefined) => name || 'Sans prénom'

/**
 * Statut d'un parrainage d'homme, décidé par le serveur (parrainage_hommes.sql).
 * Dans la liste Finances, « en attente » s'appelle 'pending' ; dans la fiche, 'waiting'.
 */
export function ManReferralStatusBadge({ status, waitingFor }: { status: string; waitingFor: ManReferralWaitingFor | null }) {
  if (status === 'waiting' || status === 'pending') {
    const label =
      waitingFor === 'purchase' ? 'En attente du premier achat' : waitingFor === 'face_check' ? 'En attente du contrôle du visage' : 'En attente de vérification'
    return <Badge tone="sky">{label}</Badge>
  }
  if (status === 'review') return <Badge tone="amber">À revoir</Badge>
  if (status === 'rewarded') return <Badge tone="green">Bonus versé</Badge>
  return <Badge tone="neutral">Pas de bonus</Badge>
}

/** « Homme » ou « Femme » : un parrain invite les deux */
export function GenderTag({ gender }: { gender: 'male' | 'female' }) {
  return (
    <Badge tone="neutral" className="text-white/55">
      {gender === 'male' ? 'homme' : 'femme'}
    </Badge>
  )
}

/**
 * « À revoir » : Verser ou Refuser le bonus du parrain (rôle 'admin', motif obligatoire, journal admin).
 * Le montant est celui du réglage au moment de la décision ; le serveur revérifie l'appareil et le bannissement.
 */
export function ManReferralDecision({
  refereeId,
  refereeName,
  referrerName,
  reason,
  bonusTokens,
  onDone,
}: {
  refereeId: string
  refereeName: string | null
  referrerName: string | null
  reason: ManReferralReason | null
  bonusTokens: number
  onDone: (message: string) => Promise<void>
}) {
  const supabase = useMemo(() => createClient(), [])
  const [action, setAction] = useState<'grant' | 'refuse' | null>(null)
  const referee = nameOf(refereeName)
  const referrer = nameOf(referrerName)

  const decide = async (motive: string) => {
    if (!action) return
    const { error } = await supabase.rpc('admin_decide_man_referral', { p_referee_id: refereeId, p_action: action, p_reason: motive })
    if (error) throw error
    const message = action === 'grant' ? `Bonus versé : ${referrer} a reçu ${formatNumber(bonusTokens)} tokens pour ${referee}.` : `Bonus refusé : ${referrer} ne recevra rien pour ${referee}.`
    setAction(null)
    await onDone(message)
  }

  return (
    <>
      <div className="flex flex-wrap gap-2" data-testid="man-referral-decision">
        <button type="button" className={`${BTN_PRIMARY} min-h-11`} onClick={() => setAction('grant')} disabled={bonusTokens <= 0} data-testid="man-referral-grant">
          <Check className="h-4 w-4" />
          Verser
        </button>
        <button type="button" className={`${BTN_DANGER} min-h-11`} onClick={() => setAction('refuse')} data-testid="man-referral-refuse">
          <X className="h-4 w-4" />
          Refuser
        </button>
      </div>
      {bonusTokens <= 0 && <p className="mt-1 text-[11px] text-white/45">Le bonus du parrain est réglé à 0 dans les Réglages : rien à verser.</p>}
      {action && (
        <ConfirmDialog
          title={action === 'grant' ? `Verser le bonus de ${referrer}` : `Refuser le bonus de ${referrer}`}
          description={
            <div className="space-y-2">
              <p>
                {action === 'grant'
                  ? `${referrer} recevra ${formatNumber(bonusTokens)} tokens sur son solde (réglage « Bonus du parrain »), une seule fois, pour ${referee}.`
                  : `${referrer} ne recevra rien pour ${referee}. La décision est définitive.`}
              </p>
              {reason && <p className="text-white/50">À revoir parce que : {manReferralReasonLabel(reason)}.</p>}
              {action === 'grant' && <p className="text-white/50">Le serveur refuse quand même si les deux comptes ont utilisé le même appareil ou si l’un des deux est banni.</p>}
            </div>
          }
          confirmLabel={action === 'grant' ? 'Verser' : 'Refuser'}
          tone={action === 'grant' ? 'primary' : 'danger'}
          reason="required"
          reasonMinLength={REASON_MIN_LENGTH}
          reasonPlaceholder={action === 'grant' ? 'Motif (visible dans le journal), par exemple : selfie regardé à la main, pas de doublon' : 'Motif (visible dans le journal), par exemple : ressemblance avec un autre compte'}
          onConfirm={decide}
          onClose={() => setAction(null)}
        />
      )}
    </>
  )
}

/** Ce qu'il manque, ou ce qui a été décidé, en clair */
function detailLine(r: AdminManReferral, minPurchase: number): ReactNode {
  if (r.status === 'waiting') {
    if (r.waiting_for === 'purchase') {
      return minPurchase > 0 ? `Le bonus partira à son premier achat d’au moins ${formatNumber(minPurchase)} tokens.` : 'Le bonus partira à son premier achat.'
    }
    if (r.waiting_for === 'face_check') {
      return `Vérifiée${r.qualified_at ? ` le ${formatDate(r.qualified_at)}` : ''} : le contrôle du visage (Face++) tourne à sa prochaine ouverture de l’appli.`
    }
    return 'Le bonus partira après sa vérification et le contrôle du visage (Face++).'
  }
  if (r.status === 'review') return `À revoir : ${manReferralReasonLabel(r.reason)}.`
  if (r.status === 'rewarded') {
    const parts = [
      `${formatNumber(r.tokens ?? 0)} tokens versés${r.decided_at ? ` le ${formatDateTime(r.decided_at)}` : ''}`,
      r.purchase_tokens ? `achat de ${formatNumber(r.purchase_tokens)} tokens` : null,
      r.decision_reason ? `versé par l’équipe${r.decided_by_label ? ` (${r.decided_by_label})` : ''} : « ${r.decision_reason} »` : null,
    ]
    return parts.filter(Boolean).join(' · ')
  }
  const parts = [
    `Raison : ${manReferralReasonLabel(r.reason)}`,
    r.decision_reason ? `« ${r.decision_reason} »${r.decided_by_label ? ` (${r.decided_by_label})` : ''}` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

/**
 * Une ligne de parrainage : la personne (lien vers sa fiche), le statut, ce qui manque ou ce qui a été décidé,
 * les tokens versés, et Verser / Refuser si c'est « à revoir ».
 * `side` : 'referee' (la personne invitée) ou 'referrer' (le parrain, dans la fiche de la personne invitée).
 */
export function ManReferralLine({
  referral: r,
  side,
  bonusTokens,
  minPurchaseTokens,
  canEdit,
  onChanged,
}: {
  referral: AdminManReferral
  side: 'referee' | 'referrer'
  bonusTokens: number
  minPurchaseTokens: number
  canEdit: boolean
  onChanged: (message: string) => Promise<void>
}) {
  const personId = side === 'referee' ? r.referee_id : r.referrer_id
  const personName = side === 'referee' ? r.referee_name : r.referrer_name
  const banned = side === 'referee' ? r.referee_banned : r.referrer_banned

  return (
    <div className="space-y-1.5" data-testid="man-referral-line" data-status={r.status}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link href={`/admin/users/${personId}`} className="truncate font-semibold text-white underline-offset-2 hover:underline" data-testid="man-referral-person">
              {nameOf(personName)}
            </Link>
            {side === 'referee' && <GenderTag gender={r.referee_gender} />}
            <ManReferralStatusBadge status={r.status} waitingFor={r.waiting_for} />
            {banned && <Badge tone="red">banni</Badge>}
          </div>
          <p className="text-[11px] text-white/50">
            Code <span className="font-mono">{r.code}</span> · inscrit{r.referee_gender === 'female' ? 'e' : ''} le {formatDate(r.created_at)}
          </p>
          <p className="text-[11px] leading-snug text-white/60" data-testid="man-referral-detail">
            {detailLine(r, minPurchaseTokens)}
          </p>
          {r.last_error && r.status === 'waiting' && (
            <p className="flex items-start gap-1.5 text-[11px] text-amber-300" data-testid="man-referral-error">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">Décision reportée (nouvel essai au prochain achat ou contrôle) : {r.last_error}</span>
            </p>
          )}
        </div>
        <div className="shrink-0 text-end">
          <p className="text-sm font-extrabold tabular-nums" data-testid="man-referral-tokens">
            {formatNumber(r.status === 'rewarded' ? (r.tokens ?? 0) : 0)}
          </p>
          <p className="text-[10px] text-white/40">tokens</p>
        </div>
      </div>
      {r.status === 'review' && canEdit && (
        <ManReferralDecision
          refereeId={r.referee_id}
          refereeName={r.referee_name}
          referrerName={r.referrer_name}
          reason={r.reason}
          bonusTokens={bonusTokens}
          onDone={onChanged}
        />
      )}
      {r.status === 'review' && !canEdit && <p className="text-[11px] text-white/45">Seul un compte « admin » peut verser ou refuser.</p>}
    </div>
  )
}

/** Petit chiffre de la section */
function Stat({ label, value, hint, testId }: { label: string; value: ReactNode; hint?: ReactNode; testId?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-1 truncate text-base font-extrabold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-white/45">{hint}</p>}
    </div>
  )
}

/** Règle en clair, avec les réglages du moment (lus par le serveur) */
export function manReferralRule(bonusTokens: number, minPurchaseTokens: number): string {
  if (bonusTokens <= 0) return 'Le bonus du parrain est réglé à 0 : aucun bonus n’est versé en ce moment.'
  const purchase = minPurchaseTokens > 0 ? `à son premier achat d’au moins ${formatNumber(minPurchaseTokens)} tokens` : 'à son premier achat'
  return `Le parrain reçoit ${formatNumber(bonusTokens)} tokens par personne invitée, une seule fois : pour un homme, ${purchase} ; pour une femme, après sa vérification et le contrôle du visage (Face++). Pas de bonus si les deux comptes ont utilisé le même appareil ou si l’un des deux est banni.`
}

/**
 * Admin › fiche d'un homme, section « Parrainage » (parrainage_hommes.sql) : son code, son parrain, les personnes
 * qu'il a invitées et le total de ses bonus. Tout vient de admin_get_user_man_referrals ; aucun calcul ici.
 */
export function AdminUserManReferral({ userId, onChanged }: { userId: string; onChanged: (message: string) => Promise<void> }) {
  const supabase = useMemo(() => createClient(), [])
  const [info, setInfo] = useState<AdminUserManReferrals | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_get_user_man_referrals', { p_user_id: userId }).then(({ data, error: rpcError }) => {
        if (rpcError || !data) {
          setError(adminErrorMessage(rpcError))
          return
        }
        setInfo(data)
        setError(null)
      }),
    [supabase, userId]
  )

  useEffect(() => {
    void load()
  }, [load])

  const changed = async (message: string) => {
    await load()
    await onChanged(message)
  }

  const referees = info?.referees ?? []
  const count = (status: string) => referees.filter((r) => r.status === status).length
  const countsHint = [
    `${formatNumber(count('rewarded'))} versé(s)`,
    count('waiting') > 0 ? `${formatNumber(count('waiting'))} en attente` : null,
    count('review') > 0 ? `${formatNumber(count('review'))} à revoir` : null,
    count('no_bonus') > 0 ? `${formatNumber(count('no_bonus'))} sans bonus` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-man-referral">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold">
        <HeartHandshake className="h-4 w-4 text-[#FD6C5D]" />
        Parrainage
      </h2>
      {info && (
        <p className="mb-3 text-[11px] leading-snug text-white/45" data-testid="admin-man-referral-rule">
          {manReferralRule(info.bonus_tokens, info.min_purchase_tokens)}
        </p>
      )}

      <ErrorBox message={error} />

      {!info && !error && <Loader2 className="h-5 w-5 animate-spin text-white/40" />}

      {info && (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-2">
            <Stat
              label="Son code"
              value={info.code ? <span className="font-mono tracking-wider">{info.code}</span> : '—'}
              hint={info.code ? undefined : 'Pas encore créé (page Inviter)'}
              testId="admin-man-referral-code"
            />
            <Stat label="Invités" value={formatNumber(referees.length)} hint={countsHint} testId="admin-man-referral-count" />
            <Stat label="Bonus reçus" value={formatNumber(info.total_tokens)} hint="tokens, depuis le début" testId="admin-man-referral-total" />
          </div>

          {/* Son parrain (un homme invité par un homme) */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-man-referral-referrer">
            <p className="text-xs font-bold">Son parrain</p>
            {info.referrer ? (
              <div className="mt-1.5">
                <ManReferralLine
                  referral={info.referrer}
                  side="referrer"
                  bonusTokens={info.bonus_tokens}
                  minPurchaseTokens={info.min_purchase_tokens}
                  canEdit={info.can_edit}
                  onChanged={changed}
                />
              </div>
            ) : (
              <p className="mt-1 text-xs text-white/50" data-testid="admin-man-referral-no-referrer">
                Aucun : il n’a pas tapé le code d’un homme à l’inscription.
              </p>
            )}
          </div>

          {/* Les personnes qu'il a invitées */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-man-referral-referees">
            <p className="text-xs font-bold">
              Personnes invitées <span className="font-semibold text-white/45">({formatNumber(referees.length)})</span>
            </p>
            {referees.length === 0 ? (
              <p className="mt-1 text-xs text-white/50" data-testid="admin-man-referral-no-referees">
                Personne pour l’instant.
              </p>
            ) : (
              <ul className="mt-2 max-h-[32rem] divide-y divide-white/[0.05] overflow-y-auto">
                {referees.map((r) => (
                  <li key={r.referee_id} className="py-2" data-testid="admin-man-referral-referee" data-status={r.status}>
                    <ManReferralLine
                      referral={r}
                      side="referee"
                      bonusTokens={info.bonus_tokens}
                      minPurchaseTokens={info.min_purchase_tokens}
                      canEdit={info.can_edit}
                      onChanged={changed}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
