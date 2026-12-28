'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, HeartHandshake, Link2, Loader2, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatDateTime, formatDays, formatNumber } from '@/lib/admin/format'
import type { AdminReferralPreview, AdminReferralState, AdminUserManReferrals, AdminUserReferrals } from '@/types/database'
import { ManReferralLine } from './AdminManReferral'
import { BTN_GHOST, BTN_PRIMARY, Badge, CARD, ConfirmDialog, ErrorBox, INPUT } from './ui'

/** Motif du rattachement : 3 caractères au moins (même règle que admin_attach_referral) */
const REASON_MIN_LENGTH = 3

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

/** Statut d'un parrainage, calculé par le serveur : en attente de vérification, actif (jours restants), terminé */
export function ReferralStatusBadge({ state }: { state: AdminReferralState }) {
  if (state.status === 'pending') return <Badge tone="sky">En attente de vérification</Badge>
  if (state.status === 'active') {
    return (
      <Badge tone="green">
        Actif{state.days_left !== null ? ` · ${formatDays(state.days_left)} restant${state.days_left > 1 ? 's' : ''}` : ''}
      </Badge>
    )
  }
  return <Badge tone="neutral">Terminé</Badge>
}

/** Fin de la période de bonus, en clair */
function periodLine(state: AdminReferralState, bonusDays: number): string {
  if (state.status === 'pending') return `Les ${formatDays(bonusDays)} partiront de sa vérification.`
  if (state.status === 'active') return `Bonus jusqu’au ${formatDate(state.ends_at)}.`
  return `Période de bonus terminée le ${formatDate(state.ends_at)}.`
}

const nameOf = (name: string | null | undefined) => name || 'Sans prénom'

/**
 * Admin › fiche d'une femme, section « Parrainage » (parrainage_admin.sql) : son code, sa marraine, ses filleules
 * et le total de ses bonus. Tout vient de admin_get_user_referrals ; aucun calcul de bonus dans le navigateur.
 * « Rattacher un code oublié » : admin_preview_referral_code (vérifie, n'écrit rien) puis admin_attach_referral
 * (rôle 'admin', motif obligatoire, journal admin).
 * Invitée par un homme (parrainage_hommes.sql, admin_get_user_man_referrals) : « Son parrain » à la place de « Sa marraine »,
 * sans « Rattacher un code oublié » (un seul parrainage par personne).
 */
export function AdminUserReferral({ userId, name, onChanged }: { userId: string; name: string; onChanged: (message: string) => Promise<void> }) {
  const supabase = useMemo(() => createClient(), [])
  const [info, setInfo] = useState<AdminUserReferrals | null>(null)
  const [manInfo, setManInfo] = useState<AdminUserManReferrals | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isAttachOpen, setIsAttachOpen] = useState(false)

  const load = useCallback(
    () =>
      Promise.all([
        supabase.rpc('admin_get_user_referrals', { p_user_id: userId }),
        supabase.rpc('admin_get_user_man_referrals', { p_user_id: userId }),
      ]).then(([women, men]) => {
        if (women.error || !women.data || men.error || !men.data) {
          setError(adminErrorMessage(women.error ?? men.error))
          return
        }
        setInfo(women.data)
        setManInfo(men.data)
        setError(null)
      }),
    [supabase, userId]
  )

  useEffect(() => {
    void load()
  }, [load])

  const referrer = info?.referrer ?? null
  // Invitée par un homme : elle n'a pas de marraine (un seul parrainage par personne)
  const manReferrer = manInfo?.referrer ?? null
  const referees = info?.referees ?? []
  const pendingCount = referees.filter((r) => r.status === 'pending').length
  const activeCount = referees.filter((r) => r.status === 'active').length

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-referral">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold">
        <HeartHandshake className="h-4 w-4 text-[#FD6C5D]" />
        Parrainage
      </h2>
      {info && (
        <p className="mb-3 text-[11px] leading-snug text-white/45" data-testid="admin-referral-rule">
          La marraine reçoit {formatNumber(info.percent)} % des gains de sa filleule pendant {formatDays(info.bonus_days)} après la vérification de la
          filleule, payés par Karea (rien n’est retiré à la filleule).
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
              testId="admin-referral-code"
            />
            <Stat
              label="Filleules"
              value={formatNumber(referees.length)}
              hint={`${formatNumber(activeCount)} active(s)${pendingCount > 0 ? ` · ${formatNumber(pendingCount)} en attente` : ''}`}
              testId="admin-referral-count"
            />
            <Stat label="Bonus reçus" value={formatNumber(info.total_bonus)} hint="crédits, depuis le début" testId="admin-referral-total" />
          </div>

          {/* Son parrain (un homme l'a invitée) */}
          {manInfo && manReferrer && (
            <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-referral-man-referrer">
              <p className="text-xs font-bold">Son parrain</p>
              <p className="mt-0.5 text-[11px] text-white/45">Un homme l’a invitée : elle n’a pas de marraine (un seul parrainage par personne).</p>
              <div className="mt-2">
                <ManReferralLine
                  referral={manReferrer}
                  side="referrer"
                  bonusTokens={manInfo.bonus_tokens}
                  minPurchaseTokens={manInfo.min_purchase_tokens}
                  canEdit={manInfo.can_edit}
                  onChanged={async (message) => {
                    await load()
                    await onChanged(message)
                  }}
                />
              </div>
            </div>
          )}

          {/* Sa marraine */}
          {!manReferrer && (
            <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-referral-referrer">
              <p className="text-xs font-bold">Sa marraine</p>
              {referrer ? (
                <div className="mt-1.5 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/users/${referrer.referrer_id}`} className="font-semibold text-white underline-offset-2 hover:underline" data-testid="admin-referral-referrer-link">
                      {nameOf(referrer.name)}
                    </Link>
                    <ReferralStatusBadge state={referrer} />
                  </div>
                  <p className="text-xs text-white/55">
                    Code <span className="font-mono">{referrer.code}</span> · parrainée depuis le {formatDateTime(referrer.created_at)}
                    {referrer.verified_at ? ` · vérifiée le ${formatDate(referrer.verified_at)}` : ' · pas encore vérifiée'}
                  </p>
                  <p className="text-xs text-white/55">
                    {periodLine(referrer, info.bonus_days)} Bonus versé à sa marraine grâce à ses gains :{' '}
                    <span className="font-bold tabular-nums text-white/85" data-testid="admin-referral-referrer-bonus">
                      {formatNumber(referrer.bonus_credited)} crédits
                    </span>
                    .
                  </p>
                  {referrer.referrer_suspended && referrer.status !== 'ended' && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-300" data-testid="admin-referral-suspended">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      Bonus suspendu : sa marraine est bannie ou n’est plus vérifiée. Le serveur ne lui verse rien tant que c’est le cas.
                    </p>
                  )}
                  {referrer.attached_by_admin && (
                    <p className="flex items-start gap-1.5 text-xs text-sky-200/90" data-testid="admin-referral-attached">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Code rattaché par l’équipe le {formatDateTime(referrer.attached_by_admin.at)}
                        {referrer.attached_by_admin.admin_label ? ` par ${referrer.attached_by_admin.admin_label}` : ''}
                        {referrer.attached_by_admin.reason ? ` : « ${referrer.attached_by_admin.reason} »` : ''}
                      </span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-1 space-y-2">
                  <p className="text-xs text-white/50" data-testid="admin-referral-no-referrer">
                    Aucune : elle n’a pas tapé de code à l’inscription.
                  </p>
                  {info.attach.allowed && info.attach.can_edit && (
                    <div className="space-y-1.5">
                      <button type="button" className={`${BTN_PRIMARY} min-h-11`} onClick={() => setIsAttachOpen(true)} data-testid="admin-referral-attach">
                        <Link2 className="h-4 w-4" />
                        Rattacher un code oublié
                      </button>
                      <p className="text-[11px] text-white/45" data-testid="admin-referral-deadline">
                        Possible jusqu’au {formatDateTime(info.attach.deadline)} ({formatDays(info.attach.window_days)} après son inscription).
                      </p>
                    </div>
                  )}
                  {info.attach.allowed && !info.attach.can_edit && (
                    <p className="text-[11px] text-white/45">Seul un compte « admin » peut rattacher un code oublié.</p>
                  )}
                  {info.attach.reason === 'too_late' && (
                    <p className="text-[11px] text-white/45" data-testid="admin-referral-too-late">
                      Inscrite le {formatDate(info.signed_up_at)} : un code oublié se rattache seulement pendant les {formatDays(info.attach.window_days)} qui
                      suivent l’inscription. Ce délai est dépassé.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Ses filleules */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-referral-referees">
            <p className="text-xs font-bold">
              Ses filleules <span className="font-semibold text-white/45">({formatNumber(referees.length)})</span>
            </p>
            {referees.length === 0 ? (
              <p className="mt-1 text-xs text-white/50" data-testid="admin-referral-no-referees">
                Aucune filleule pour l’instant.
              </p>
            ) : (
              <ul className="mt-2 max-h-96 divide-y divide-white/[0.05] overflow-y-auto">
                {referees.map((r) => (
                  <li key={r.referee_id} className="flex items-start justify-between gap-3 py-2" data-testid="admin-referral-referee" data-status={r.status}>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link href={`/admin/users/${r.referee_id}`} className="truncate font-semibold text-white underline-offset-2 hover:underline">
                          {nameOf(r.name)}
                        </Link>
                        <ReferralStatusBadge state={r} />
                        {r.attached_by_admin && (
                          <Badge tone="neutral" className="text-white/55">
                            rattachée par l’équipe
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-white/50">
                        {r.verified_at ? `Vérifiée le ${formatDate(r.verified_at)}` : 'Pas encore vérifiée'} · parrainée depuis le {formatDate(r.created_at)}
                        {r.status === 'active' && r.ends_at ? ` · bonus jusqu’au ${formatDate(r.ends_at)}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="text-sm font-extrabold tabular-nums" data-testid="admin-referral-referee-bonus">
                        {formatNumber(r.bonus_credited)}
                      </p>
                      <p className="text-[10px] text-white/40">crédits</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {info && isAttachOpen && (
        <AttachDialog
          userId={userId}
          name={name}
          onClose={() => setIsAttachOpen(false)}
          onDone={async (message) => {
            setIsAttachOpen(false)
            await load()
            await onChanged(message)
          }}
        />
      )}
    </section>
  )
}

/**
 * Fenêtre « Rattacher un code oublié » : le code est d'abord vérifié par le serveur (marraine, jours de bonus
 * restants), puis rattaché avec un motif. Changer le code oblige à le revérifier.
 */
function AttachDialog({ userId, name, onClose, onDone }: { userId: string; name: string; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const supabase = useMemo(() => createClient(), [])
  const [code, setCode] = useState('')
  const [checked, setChecked] = useState<{ input: string; preview: AdminReferralPreview } | null>(null)
  const [isChecking, setIsChecking] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)

  const preview = checked && checked.input === code ? checked.preview : null
  const canCheck = code.trim().length > 0 && !isChecking

  const check = async () => {
    if (!canCheck) return
    const input = code
    setIsChecking(true)
    setCheckError(null)
    const { data, error: rpcError } = await supabase.rpc('admin_preview_referral_code', { p_user_id: userId, p_code: input })
    setIsChecking(false)
    if (rpcError || !data) {
      setChecked(null)
      setCheckError(adminErrorMessage(rpcError))
      return
    }
    setChecked({ input, preview: data })
  }

  const attach = async (reason: string) => {
    if (!preview?.ok) return
    const { data, error: rpcError } = await supabase.rpc('admin_attach_referral', { p_user_id: userId, p_code: checked?.input ?? code, p_reason: reason })
    if (rpcError) throw rpcError
    const referrerName = nameOf(preview.referrer?.name)
    await onDone(data?.status === 'pending' ? `Code rattaché : ${referrerName} est sa marraine (bonus à partir de sa vérification).` : `Code rattaché : ${referrerName} est sa marraine.`)
  }

  return (
    <ConfirmDialog
      title={`Rattacher un code oublié pour ${name}`}
      description="Même règle qu’à l’inscription : la marraine doit être une femme vérifiée et non bannie, et ce ne peut pas être son propre code. Les jours de bonus partent de sa vraie date de vérification ; ses gains d’avant ne comptent pas."
      confirmLabel="Rattacher"
      reason="required"
      reasonMinLength={REASON_MIN_LENGTH}
      reasonPlaceholder="Motif (visible dans le journal), par exemple : code oublié à l’inscription, demande au service client"
      valid={!!preview?.ok}
      onConfirm={attach}
      onClose={onClose}
    >
      <div className="space-y-2">
        <label className="block space-y-1.5">
          <span className="text-[11px] font-bold text-white/60">Code de la marraine</span>
          <span className="flex gap-2">
            <input
              value={code}
              onChange={(e) => {
                setCode(e.target.value.slice(0, 32))
                setCheckError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void check()
                }
              }}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="Ex. AB12CD"
              className={`${INPUT} font-mono uppercase tracking-wider`}
              data-testid="admin-referral-code-input"
            />
            <button type="button" className={`${BTN_GHOST} min-h-11 shrink-0`} onClick={() => void check()} disabled={!canCheck} data-testid="admin-referral-check">
              {isChecking && <Loader2 className="h-4 w-4 animate-spin" />}
              Vérifier
            </button>
          </span>
        </label>

        <ErrorBox message={checkError} />

        {!preview && !checkError && code.trim().length > 0 && <p className="text-[11px] text-white/45">Vérifiez le code avant de le rattacher.</p>}

        {preview && !preview.ok && (
          <p className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert" data-testid="admin-referral-preview-refused">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {adminErrorMessage(preview.error ?? '')}
          </p>
        )}

        {preview?.ok && (
          <div className="space-y-1 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] px-3 py-2 text-xs text-emerald-100" data-testid="admin-referral-preview-ok">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Marraine : {nameOf(preview.referrer?.name)} <span className="font-mono font-semibold text-emerald-200/80">({preview.code})</span>
            </p>
            <p className="leading-snug text-emerald-100/85" data-testid="admin-referral-preview-days">
              {preview.status === 'pending' || !preview.is_verified
                ? `${name} n’est pas encore vérifiée : les ${formatDays(preview.bonus_days)} de bonus partiront de sa vérification.`
                : preview.status === 'active'
                  ? `Vérifiée le ${formatDate(preview.verified_at)} : bonus pendant encore ${formatDays(preview.days_left ?? 0)} (jusqu’au ${formatDate(preview.ends_at)}), seulement sur ses gains à venir.`
                  : `Vérifiée le ${formatDate(preview.verified_at)}, il y a plus de ${formatDays(preview.bonus_days)} : la période de bonus est déjà terminée, sa marraine ne recevra aucun bonus.`}
            </p>
          </div>
        )}
      </div>
    </ConfirmDialog>
  )
}
