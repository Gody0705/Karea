'use client'

import React, { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDateTime, formatUsd } from '@/lib/admin/format'
import type { AdminCashBalance } from '@/types/database'
import { BTN_PRIMARY, CARD, INPUT } from './ui'

/** L'argent disponible est-il inférieur à la dette envers les femmes ? */
export function isCashShort(cash: AdminCashBalance | null | undefined, debtUsd: number | null | undefined): boolean {
  return cash != null && debtUsd != null && Number(cash.amount_usd) < Number(debtUsd)
}

/** Bandeau rouge : l'argent disponible ne couvre pas la dette. */
export function CashAlert({ cash, debtUsd }: { cash: AdminCashBalance | null | undefined; debtUsd: number | null | undefined }) {
  if (!cash || debtUsd == null || !isCashShort(cash, debtUsd)) return null
  return (
    <div className={`${CARD} flex items-start gap-3 border-red-500/50 bg-red-500/[0.1] p-4 text-sm`} role="alert" data-testid="cash-alert">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-300" />
      <div>
        <p className="font-extrabold text-red-200">Alerte : l’argent disponible est inférieur à la dette envers les femmes</p>
        <p className="mt-0.5 text-xs text-white/70">
          Disponible {formatUsd(cash.amount_usd)} · dette {formatUsd(debtUsd)} · il manque {formatUsd(Number(debtUsd) - Number(cash.amount_usd))}.
        </p>
      </div>
    </div>
  )
}

/** Saisie manuelle de l'argent réellement disponible sur le compte de paiement. */
export function CashTile({
  cash,
  debtUsd,
  enabled,
  onSaved,
}: {
  cash: AdminCashBalance | null
  debtUsd: number | null
  /** Faux tant que le SQL de l'étape 1 n'est pas exécuté */
  enabled: boolean
  onSaved: (message: string) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const isShort = isCashShort(cash, debtUsd)
  const parsed = Number(amount.replace(/\s/g, '').replace(',', '.'))
  const isValid = amount.trim() !== '' && Number.isFinite(parsed) && parsed >= 0

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValid) return
    setIsSaving(true)
    setError(null)
    const { error: rpcError } = await supabase.rpc('admin_set_cash_balance', { p_amount_usd: parsed, p_note: note.trim() || null })
    setIsSaving(false)
    if (rpcError) {
      setError(adminErrorMessage(rpcError))
      return
    }
    setAmount('')
    setNote('')
    onSaved('Montant enregistré.')
  }

  return (
    <div className={`${CARD} space-y-3 p-4 ${isShort ? 'border-red-500/50 bg-red-500/[0.07]' : ''}`} data-testid="cash-tile">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">Argent disponible (compte de paiement)</p>
        <p className={`mt-1.5 text-2xl font-black tabular-nums ${isShort ? 'text-red-300' : 'text-white'}`}>{cash ? formatUsd(cash.amount_usd) : 'Non saisi'}</p>
        {cash && (
          <p className="mt-0.5 text-[11px] text-white/45">
            Saisi le {formatDateTime(cash.updated_at)}
            {cash.updated_by ? ` par ${cash.updated_by}` : ''}
            {cash.note ? ` · ${cash.note}` : ''}
          </p>
        )}
      </div>

      {cash && debtUsd !== null &&
        (isShort ? (
          <p className="flex items-start gap-2 rounded-2xl bg-red-500/15 px-3 py-2 text-xs font-bold text-red-200" role="alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            Inférieur à la dette : il manque {formatUsd(Number(debtUsd) - Number(cash.amount_usd))}.
          </p>
        ) : (
          <p className="flex items-start gap-2 rounded-2xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            Couvre la dette (reste {formatUsd(Number(cash.amount_usd) - Number(debtUsd))}).
          </p>
        ))}

      {enabled ? (
        <form onSubmit={save} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Montant en dollars"
              aria-label="Argent disponible en dollars"
              className={INPUT}
              data-testid="cash-input"
            />
            <button type="submit" className={`${BTN_PRIMARY} shrink-0`} disabled={!isValid || isSaving} data-testid="cash-submit">
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Enregistrer
            </button>
          </div>
          <input
            type="text"
            value={note}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (facultatif) : compte, date du relevé…"
            aria-label="Note"
            className={INPUT}
            data-testid="cash-note"
          />
          {error && <p className="text-xs font-semibold text-red-300">{error}</p>}
        </form>
      ) : (
        <p className="text-[11px] text-white/45">Disponible après l’exécution du SQL de l’étape 1.</p>
      )}
    </div>
  )
}
