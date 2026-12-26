'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, BadgeCheck, Loader2, ShieldCheck, ShieldOff } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { SELFIE_STATE_LABELS, formatDateTime, formatNumber } from '@/lib/admin/format'
import type { AdminVerificationMethod, AdminVerificationState } from '@/types/database'
import { BTN_DANGER, BTN_PRIMARY, Badge, CARD, ConfirmDialog, ErrorBox } from './ui'

type VerificationDialog = 'verify' | 'cancel' | null

const METHOD_LABELS: Record<AdminVerificationMethod, string> = {
  manual: 'Vérifiée manuellement (pas par Face++)',
  face: 'Vérifiée par Face++ (selfie validé automatiquement)',
  admin_selfie: 'Selfie validé par un admin (Admin › Vérifications)',
  other: 'Vérifiée avant les outils de vérification',
}

/** Bonus de bienvenue de la femme, en clair */
function WelcomeBonusLine({ info }: { info: AdminVerificationState }) {
  const bonus = info.welcome_bonus
  if (bonus?.status === 'pending' && bonus.last_error === 'selfie_missing') {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-100" data-testid="admin-verification-no-selfie">
        <p className="flex items-center gap-1.5 font-bold text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5" />
          Pas de selfie
        </p>
        <p className="mt-1 leading-snug">
          La liste privée Face++ ne peut pas être vérifiée. Le bonus de bienvenue ({formatNumber(bonus.tokens ?? 0)} crédits) reste en attente : il n’est
          versé que si un admin clique « Verser » dans{' '}
          <Link href="/admin/finances" className="font-semibold underline">
            Finances › Bonus de bienvenue
          </Link>
          .
        </p>
      </div>
    )
  }
  let text: string
  if (!bonus) {
    text = info.is_verified
      ? 'Aucun bonus réservé (plus de place au moment de sa vérification).'
      : `Réservé à sa vérification s’il reste une place (${formatNumber(info.welcome_bonus_remaining ?? 0)} restantes).`
  } else if (bonus.status === 'pending') {
    text = info.is_verified
      ? `En attente du contrôle Face++ (${formatNumber(bonus.tokens ?? 0)} crédits), fait à sa prochaine ouverture de l’appli.`
      : 'En attente, mais il ne peut pas être versé tant qu’elle n’est pas vérifiée.'
  } else if (bonus.status === 'granted') {
    text = `Versé${bonus.granted_at ? ` le ${formatDateTime(bonus.granted_at)}` : ''} (${formatNumber(bonus.tokens ?? 0)} crédits).`
  } else if (bonus.status === 'blocked') {
    text = bonus.reason === 'same_face' ? 'Bloqué : même visage qu’un autre compte qui a le bonus.' : 'Bloqué : même appareil qu’un autre compte qui a le bonus.'
  } else if (bonus.status === 'refused') {
    text = 'Refusé par un admin.'
  } else {
    text = 'Pas concernée (vérifiée avant le lancement du bonus).'
  }
  return (
    <p className="text-xs text-white/60" data-testid="admin-verification-bonus" data-status={bonus?.status ?? 'none'}>
      {text}
    </p>
  )
}

/**
 * Admin › fiche d'une femme : section « Vérification ». Tout vient de admin_get_verification_state ;
 * « Vérifier manuellement » (admin_verify_female_manually) et « Annuler la vérification »
 * (admin_cancel_female_verification) : rôle « admin », motif obligatoire, journal admin.
 */
export function AdminUserVerification({
  userId,
  name,
  info,
  error,
  onChanged,
}: {
  userId: string
  name: string
  info: AdminVerificationState | null
  error: string | null
  /** Après un changement : message à afficher et fiche rechargée */
  onChanged: (message: string) => Promise<void>
}) {
  const supabase = useMemo(() => createClient(), [])
  const [dialog, setDialog] = useState<VerificationDialog>(null)

  const act = async (call: () => PromiseLike<{ error: unknown }>, message: string) => {
    const { error: rpcError } = await call()
    if (rpcError) throw rpcError
    setDialog(null)
    await onChanged(message)
  }

  const last = info?.last_manual ?? null
  const bonus = info?.welcome_bonus ?? null

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-verification">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <ShieldCheck className="h-4 w-4 text-[#FD6C5D]" />
        Vérification
      </h2>

      <ErrorBox message={error} />

      {!info && !error && <Loader2 className="h-5 w-5 animate-spin text-white/40" />}

      {info && (
        <div className="space-y-3 text-sm">
          {/* Statut et façon dont elle a été vérifiée */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-verification-status" data-verified={String(info.is_verified)} data-method={info.method ?? ''}>
            <div className="flex flex-wrap items-center gap-2">
              {info.is_verified ? (
                <Badge tone="sky">
                  <BadgeCheck className="h-3 w-3" />
                  Vérifiée
                </Badge>
              ) : (
                <Badge>Pas vérifiée</Badge>
              )}
              <span className="text-xs text-white/55">
                {SELFIE_STATE_LABELS[info.selfie] ?? info.selfie}
                {info.submitted_at ? `, envoyé le ${formatDateTime(info.submitted_at)}` : ''}
              </span>
            </div>
            {info.is_verified && info.method && <p className="mt-1.5 text-xs font-semibold">{METHOD_LABELS[info.method]}</p>}
            {last && (info.method === 'manual' || (!info.is_verified && last.action === 'manual_verification_cancel')) && (
              <p className="mt-1 text-xs text-white/55" data-testid="admin-verification-last">
                {last.action === 'manual_verification' ? 'Vérifiée manuellement' : 'Vérification annulée'} le {formatDateTime(last.at)}
                {last.admin_label ? ` par ${last.admin_label}` : ''}
                {last.reason ? ` · « ${last.reason} »` : ''}
              </p>
            )}
          </div>

          {/* Bonus de bienvenue */}
          <div className="space-y-1.5 rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <p className="text-xs font-bold">Bonus de bienvenue</p>
            <WelcomeBonusLine info={info} />
          </div>

          {info.can_edit && (
            <div className="flex flex-wrap items-center gap-2">
              {info.is_verified ? (
                <button
                  type="button"
                  className={`${BTN_DANGER} min-h-11`}
                  onClick={() => setDialog('cancel')}
                  disabled={info.in_call}
                  data-testid="admin-verification-cancel"
                >
                  <ShieldOff className="h-4 w-4" />
                  Annuler la vérification
                </button>
              ) : (
                <button type="button" className={`${BTN_PRIMARY} min-h-11`} onClick={() => setDialog('verify')} data-testid="admin-verification-verify">
                  <ShieldCheck className="h-4 w-4" />
                  Vérifier manuellement
                </button>
              )}
              {info.is_verified && info.in_call && (
                <p className="text-[11px] text-amber-300" data-testid="admin-verification-in-call">
                  En appel en ce moment : l’annulation sera possible après la fin de l’appel.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ----- Fenêtres de confirmation (motif obligatoire, noté dans le journal) ----- */}
      {info && dialog === 'verify' && (
        <ConfirmDialog
          title={`Vérifier ${name} manuellement`}
          description={
            <span className="block space-y-2">
              <span className="block">
                Son compte passe en « Vérifié », comme après une vérification Face++ réussie : badge, apparition dans la galerie, appels possibles. La
                décision est marquée « manuelle » dans le journal, avec votre nom et votre motif.
              </span>
              {info.selfie === 'none' ? (
                <span className="block rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200" data-testid="admin-verification-dialog-no-selfie">
                  Pas de selfie : la liste privée Face++ ne pourra pas être vérifiée. Son bonus de bienvenue (s’il reste une place) restera en attente jusqu’à ce
                  qu’un admin clique « Verser » dans Finances › Bonus de bienvenue.
                </span>
              ) : (
                <span className="block">
                  Son {info.selfie === 'rejected' ? 'selfie refusé' : info.selfie === 'pending' ? 'selfie en attente' : 'selfie'} est validé : il sert au
                  contrôle Face++ du bonus de bienvenue, comme d’habitude.
                </span>
              )}
              <span className="block text-white/50">
                {info.has_profile_photo
                  ? 'Si elle change sa photo de profil plus tard, elle devra refaire un selfie (règle habituelle).'
                  : 'Elle n’a pas encore de photo de profil : si elle en ajoute une, elle devra refaire un selfie (règle habituelle).'}
              </span>
            </span>
          }
          confirmLabel="Vérifier"
          reason="required"
          reasonPlaceholder="Exemple : Vérifiée en personne par l’admin (noté dans le journal)"
          reasonSuggestions={['Vérifiée en personne par l’admin']}
          onConfirm={(reason) => act(() => supabase.rpc('admin_verify_female_manually', { p_user_id: userId, p_reason: reason }), 'Compte vérifié manuellement.')}
          onClose={() => setDialog(null)}
        />
      )}

      {info && dialog === 'cancel' && (
        <ConfirmDialog
          title={`Annuler la vérification de ${name}`}
          description={
            <span className="block space-y-2">
              <span className="block">
                Elle disparaît tout de suite de la galerie ; les appels et les gains sont bloqués, comme avant sa vérification.{' '}
                {info.selfie === 'none'
                  ? 'Elle voit « Vérifie ton profil » et peut envoyer un selfie.'
                  : 'Elle voit « Ta vérification a été refusée. » (sans votre motif) et peut envoyer un nouveau selfie.'}
              </span>
              {bonus?.status === 'granted' && <span className="block">Son bonus de bienvenue déjà versé n’est pas repris.</span>}
              {bonus?.status === 'pending' && (
                <span className="block">Son bonus de bienvenue en attente ne pourra pas être versé tant qu’elle n’est pas vérifiée (il peut être refusé dans Finances).</span>
              )}
            </span>
          }
          confirmLabel="Annuler la vérification"
          tone="danger"
          reason="required"
          reasonSuggestions={['Erreur de vérification', 'Fausse identité']}
          onConfirm={(reason) => act(() => supabase.rpc('admin_cancel_female_verification', { p_user_id: userId, p_reason: reason }), 'Vérification annulée.')}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}
