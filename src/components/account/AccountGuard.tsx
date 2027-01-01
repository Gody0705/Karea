'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Loader2, ShieldAlert } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { ACCOUNT_BLOCKED_PATH, isAccountRestricted } from '@/lib/account'
import { getDeviceId } from '@/lib/device'
import { DEVICE_REGISTERED_EVENT } from '@/lib/newMen'
import type { MyAccountStatus, Profile } from '@/types/database'

/**
 * Surveille le compte connecté :
 * - suspendu ou banni (même pendant l'utilisation) -> page d'explication, sans attendre un rechargement ;
 * - avertissement de l'équipe non lu -> fenêtre à valider.
 */
export function AccountGuard({ userId }: { userId: string | null }) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()
  const [warning, setWarning] = useState<MyAccountStatus['warning']>(null)
  const [isAcknowledging, setIsAcknowledging] = useState(false)

  useEffect(() => {
    if (!userId) return
    let cancelled = false

    const check = () =>
      supabase.rpc('get_my_account_status').then(({ data, error }) => {
        // Migration pas encore appliquée : rien à surveiller
        if (cancelled || error || !data) return
        if (data.status !== 'active') {
          window.location.replace(ACCOUNT_BLOCKED_PATH)
          return
        }
        setWarning(data.warning ?? null)
      })

    void check()

    // Appareil utilisé : enregistré pour l'admin ; s'il a été bloqué lors d'un bannissement,
    // plus d'accès depuis ce navigateur (le compte lui-même n'est pas sanctionné).
    const deviceId = getDeviceId()
    if (deviceId) {
      supabase
        .rpc('register_device', { p_device_id: deviceId, p_user_agent: navigator.userAgent.slice(0, 300) })
        .then(({ data, error }) => {
          // Fonction absente tant que l'étape 2 n'est pas installée : rien à faire
          if (!cancelled && !error && data?.banned) window.location.replace(ACCOUNT_BLOCKED_PATH)
          // Appareil connu du serveur : la minute d'appel offerte d'un nouvel homme peut devenir disponible
          else if (!cancelled && !error) window.dispatchEvent(new Event(DEVICE_REGISTERED_EVENT))
        })
    }

    const channel = supabase
      .channel(`karea_account_guard_${userId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` },
        (payload) => {
          if (isAccountRestricted(payload.new as Profile)) void check()
        }
      )
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [supabase, userId])

  if (!warning) return null

  // La fenêtre se ferme une fois la lecture enregistrée (sinon elle reviendrait à la prochaine visite)
  const acknowledge = async () => {
    setIsAcknowledging(true)
    await supabase.rpc('acknowledge_account_warning', { p_id: warning.id })
    setIsAcknowledging(false)
    setWarning(null)
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={t('account.warningTitle')}
        className="w-full max-w-md space-y-4 rounded-t-3xl border border-amber-500/40 bg-[var(--app-surface)] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[var(--app-text-primary)] shadow-2xl sm:rounded-3xl"
        data-testid="account-warning"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <h2 className="text-base font-extrabold">{t('account.warningTitle')}</h2>
        </div>
        <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('account.warningText')}</p>
        <div className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] p-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--app-text-muted)] rtl:tracking-normal">{t('account.reasonLabel')}</p>
          <p className="mt-1 whitespace-pre-line text-sm">
            {warning.automatic && warning.report_reason
              ? t('account.autoWarningReason', { reason: t(`report.reasons.${warning.report_reason}`) })
              : warning.reason}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void acknowledge()}
          disabled={isAcknowledging}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-stone-950 hover:bg-amber-400 cursor-pointer disabled:opacity-70"
        >
          {isAcknowledging && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('account.warningAck')}
        </button>
      </div>
    </div>
  )
}
