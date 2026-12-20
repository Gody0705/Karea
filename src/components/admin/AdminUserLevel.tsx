'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Gauge, Loader2, Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { formatDateTime, formatDay, formatNumber } from '@/lib/admin/format'
import type { AdminFemaleLevel } from '@/types/database'
import { BTN_GHOST, BTN_PRIMARY, CARD, ConfirmDialog, ErrorBox, INPUT } from './ui'

type LevelDialog = 'set' | 'remove' | 'pick' | null

/** Petit chiffre de la section */
function Stat({ label, value, hint, testId }: { label: string; value: ReactNode; hint?: ReactNode; testId?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-1 text-base font-extrabold tabular-nums" data-testid={testId}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-white/45">{hint}</p>}
    </div>
  )
}

/**
 * Admin › fiche d'une femme : niveau (calculé par le serveur), niveau fixé à la main et badge
 * « Choisie par Karea ». Tout vient de admin_get_female_level ; les changements passent par
 * admin_set_female_manual_level et admin_set_karea_pick (motif obligatoire, journal admin).
 */
export function AdminUserLevel({
  userId,
  name,
  info,
  error,
  onChanged,
}: {
  userId: string
  name: string
  info: AdminFemaleLevel | null
  error: string | null
  /** Après un changement : message à afficher et fiche rechargée */
  onChanged: (message: string) => Promise<void>
}) {
  const supabase = useMemo(() => createClient(), [])
  const [dialog, setDialog] = useState<LevelDialog>(null)
  const [level, setLevel] = useState('')
  const [until, setUntil] = useState('')

  const priceOf = (lvl: number | null | undefined) => info?.levels.find((l) => l.level === lvl)?.max_price_per_minute ?? null
  const period = (day: string | null) => (day ? `jusqu’au ${formatDay(day)} inclus` : 'sans date de fin')

  const openSet = () => {
    if (!info) return
    const maxLevel = info.levels.length ? info.levels[info.levels.length - 1].level : 0
    setLevel(String(info.manual?.level ?? Math.min(info.computed_level + 1, maxLevel)))
    setUntil(info.manual?.until ?? '')
    setDialog('set')
  }

  const act = async (call: () => PromiseLike<{ error: unknown }>, message: string) => {
    const { error: rpcError } = await call()
    if (rpcError) throw rpcError
    setDialog(null)
    await onChanged(message)
  }

  const untilValid = until === '' || (!!info && until >= info.today)

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-level">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <Gauge className="h-4 w-4 text-[#FD6C5D]" />
        Niveau et badge
      </h2>

      <ErrorBox message={error} />

      {!info && !error && <Loader2 className="h-5 w-5 animate-spin text-white/40" />}

      {info && (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-2">
            <Stat
              label="Niveau appliqué"
              value={info.level}
              testId="admin-level-current"
              hint={priceOf(info.level) !== null ? `prix max ${formatNumber(priceOf(info.level))} tokens/min` : undefined}
            />
            <Stat
              label="Selon ses gains"
              value={info.computed_level}
              testId="admin-level-computed"
              hint={`${formatNumber(info.this_week_credits)} crédits cette semaine · ${formatNumber(info.last_week_credits)} la semaine dernière`}
            />
            <Stat label="Prix choisi" value={`${formatNumber(info.price_per_minute)} t/min`} />
          </div>

          {/* Niveau fixé à la main */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-level-manual">
            <p className="text-xs font-bold">Niveau fixé à la main</p>
            {info.manual ? (
              <div className="mt-1 space-y-0.5">
                <p className="font-semibold" data-testid="admin-level-manual-value">
                  Niveau {info.manual.level} · {period(info.manual.until)}
                </p>
                <p className="text-xs text-white/55">
                  « {info.manual.reason} » · {formatDateTime(info.manual.set_at)}
                  {info.manual.set_by ? ` · ${info.manual.set_by}` : ''}
                </p>
                {info.manual.level < info.computed_level && (
                  <p className="text-xs text-amber-300">Ses gains lui donnent déjà un niveau plus haut : c’est celui-là qui compte.</p>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-white/50" data-testid="admin-level-manual-none">
                Aucun : son niveau vient seulement de ses gains.
              </p>
            )}
            {info.can_edit && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={`${BTN_PRIMARY} min-h-11`} onClick={openSet} data-testid="admin-level-set">
                  {info.manual ? 'Modifier' : 'Fixer le niveau'}
                </button>
                {info.manual && (
                  <button type="button" className={`${BTN_GHOST} min-h-11`} onClick={() => setDialog('remove')} data-testid="admin-level-remove">
                    Retirer
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Badge « Choisie par Karea » */}
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3" data-testid="admin-karea-pick">
            <p className="flex items-center gap-1.5 text-xs font-bold">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Badge « Choisie par Karea »
            </p>
            <p className="mt-1 text-xs text-white/60" data-testid="admin-karea-pick-state">
              {info.karea_pick ? 'Activé : visible sur son profil public et dans la galerie.' : 'Non activé.'} Ce n’est pas une note : il ne compte pas dans sa
              moyenne.
            </p>
            {info.can_edit && (
              <button
                type="button"
                className={`${info.karea_pick ? BTN_GHOST : BTN_PRIMARY} mt-3 min-h-11`}
                onClick={() => setDialog('pick')}
                data-testid="admin-karea-pick-toggle"
              >
                {info.karea_pick ? 'Retirer le badge' : 'Activer le badge'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ----- Fenêtres de confirmation (motif obligatoire, noté dans le journal) ----- */}
      {info && dialog === 'set' && (
        <ConfirmDialog
          title={info.manual ? `Modifier le niveau fixé de ${name}` : `Fixer le niveau de ${name}`}
          description="Pendant cette période, son niveau ne descend pas en dessous du niveau choisi (si ses gains lui donnent plus, elle garde le plus haut). Elle peut choisir les prix débloqués par ce niveau. Après la date de fin, le calcul normal reprend."
          confirmLabel="Enregistrer"
          reason="required"
          valid={level !== '' && untilValid}
          onConfirm={(reason) =>
            act(
              () =>
                supabase.rpc('admin_set_female_manual_level', {
                  p_user_id: userId,
                  p_level: Number(level),
                  p_until: until || null,
                  p_reason: reason,
                }),
              'Niveau fixé.'
            )
          }
          onClose={() => setDialog(null)}
        >
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-white/60">Niveau</span>
            <select value={level} onChange={(e) => setLevel(e.target.value)} className={INPUT} data-testid="admin-level-select">
              {info.levels.map((l) => (
                <option key={l.level} value={l.level}>
                  Niveau {l.level} — prix max {formatNumber(l.max_price_per_minute)} tokens/min
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-white/60">Date de fin (facultative)</span>
            <span className="flex gap-2">
              <input
                type="date"
                min={info.today}
                value={until}
                onChange={(e) => setUntil(e.target.value)}
                className={INPUT}
                data-testid="admin-level-until"
              />
              {until && (
                <button type="button" className={`${BTN_GHOST} min-h-11`} onClick={() => setUntil('')} data-testid="admin-level-until-clear">
                  Effacer
                </button>
              )}
            </span>
            <span className="block text-[11px] text-white/45">
              {until ? `${untilValid ? 'Dernier jour inclus' : 'Date passée'} (heure de Kinshasa).` : 'Vide : sans date de fin (jusqu’à ce que vous le retiriez).'}
            </span>
          </label>
        </ConfirmDialog>
      )}

      {info && dialog === 'remove' && (
        <ConfirmDialog
          title={`Retirer le niveau fixé de ${name}`}
          description={`Son niveau redevient tout de suite celui de ses gains (niveau ${info.computed_level}). Si son prix dépasse le maximum de ce niveau, il est baissé.`}
          confirmLabel="Retirer"
          tone="warning"
          reason="required"
          onConfirm={(reason) =>
            act(() => supabase.rpc('admin_set_female_manual_level', { p_user_id: userId, p_level: null, p_until: null, p_reason: reason }), 'Niveau manuel retiré.')
          }
          onClose={() => setDialog(null)}
        />
      )}

      {info && dialog === 'pick' && (
        <ConfirmDialog
          title={info.karea_pick ? `Retirer le badge « Choisie par Karea » de ${name}` : `Activer le badge « Choisie par Karea » pour ${name}`}
          description="Le badge s’affiche sur son profil public et dans la galerie. Ce n’est pas une note : il ne compte pas dans sa moyenne."
          confirmLabel={info.karea_pick ? 'Retirer le badge' : 'Activer le badge'}
          tone={info.karea_pick ? 'warning' : 'primary'}
          reason="required"
          onConfirm={(reason) =>
            act(
              () => supabase.rpc('admin_set_karea_pick', { p_user_id: userId, p_enabled: !info.karea_pick, p_reason: reason }),
              info.karea_pick ? 'Badge retiré.' : 'Badge activé.'
            )
          }
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}
