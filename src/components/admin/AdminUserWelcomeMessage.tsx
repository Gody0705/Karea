'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, MessageCircleHeart, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatNumber } from '@/lib/admin/format'
import type { AdminWelcomeMessage } from '@/types/database'
import { BTN_DANGER, CARD, ConfirmDialog, ErrorBox } from './ui'

/**
 * Admin › fiche d'une femme : son message d'accueil (envoyé par le serveur aux nouveaux hommes), combien de fois il est
 * parti, son dernier rappel « Complète ton profil ». « Effacer » (texte déplacé…) : rôle 'admin', motif obligatoire,
 * journal `welcome_message_clear` (admin_clear_welcome_message, messages_accueil_femmes.sql).
 */
export function AdminUserWelcomeMessage({ userId, onChanged }: { userId: string; onChanged: (message: string) => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [data, setData] = useState<AdminWelcomeMessage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)

  const load = useCallback(
    () =>
      supabase.rpc('admin_get_welcome_message', { p_user: userId }).then(({ data: result, error: rpcError }) => {
        if (rpcError || !result) {
          setError(rpcError?.code === 'PGRST202' ? 'Le SQL messages_accueil_femmes.sql n’est pas encore exécuté dans Supabase.' : adminErrorMessage(rpcError))
          return
        }
        setData(result)
        setError(null)
      }),
    [supabase, userId],
  )

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="admin-welcome-message">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <MessageCircleHeart className="h-4 w-4 text-[#FD6C5D]" />
        Message d’accueil
      </h2>

      <ErrorBox message={error} />
      {!data && !error && <Loader2 className="h-5 w-5 animate-spin text-white/40" />}

      {data && (
        <div className="space-y-3">
          {data.body ? (
            <>
              <p className="rounded-2xl bg-white/[0.05] px-3.5 py-3 text-sm leading-relaxed break-words" data-testid="admin-welcome-body">
                {data.body}
              </p>
              <p className="text-[11px] text-white/45">Modifié le {formatDateTime(data.updated_at)}</p>
            </>
          ) : (
            <p className="text-xs text-white/40" data-testid="admin-welcome-empty">
              Pas de message d’accueil.
            </p>
          )}
          <p className="text-[11px] text-white/50" data-testid="admin-welcome-stats">
            Envoyé à {formatNumber(data.deliveries)} nouvel(s) homme(s) ({formatNumber(data.deliveries_d7)} ces 7 derniers jours) · dernier rappel «
            Complète ton profil » : {data.last_reminder_at ? formatDateTime(data.last_reminder_at) : 'aucun'}
          </p>
          {data.body && (
            <button type="button" onClick={() => setIsConfirmOpen(true)} className={BTN_DANGER} data-testid="admin-welcome-clear">
              <Trash2 className="h-4 w-4" />
              Effacer le message
            </button>
          )}
        </div>
      )}

      {isConfirmOpen && data?.body && (
        <ConfirmDialog
          title="Effacer le message d’accueil ?"
          description="Il ne sera plus envoyé aux nouveaux hommes. Les messages déjà reçus restent dans leurs discussions. Elle pourra en écrire un autre."
          confirmLabel="Effacer"
          tone="danger"
          reason="required"
          reasonMinLength={3}
          onConfirm={async (reason) => {
            const { data: result, error: rpcError } = await supabase.rpc('admin_clear_welcome_message', { p_user: userId, p_reason: reason })
            if (rpcError || !result) throw rpcError ?? new Error('Effacement impossible.')
            setData(result)
            setIsConfirmOpen(false)
            onChanged('Message d’accueil effacé.')
          }}
          onClose={() => setIsConfirmOpen(false)}
        />
      )}
    </section>
  )
}
