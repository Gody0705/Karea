'use client'

import React, { useState } from 'react'
import Image from 'next/image'
import { AlertTriangle, ChevronLeft, ChevronRight, Clock3, Loader2, X } from 'lucide-react'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { ACCOUNT_STATUS_LABELS, VERIFICATION_LABELS, adminErrorMessage } from '@/lib/admin/format'
import { isProfileConnected, isProfileOccupied } from '@/lib/presence'
import type { AccountStatus, Profile, VerificationStatus } from '@/types/database'

export const CARD = 'rounded-3xl border border-white/[0.08] bg-white/[0.03]'
export const INPUT =
  'w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#FD6C5D]/70 focus:outline-none'
export const BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'
export const BTN_GHOST = `${BTN} border-white/10 bg-white/[0.04] text-white/80 hover:bg-white/[0.08] hover:text-white`
export const BTN_PRIMARY = `${BTN} border-transparent ${BRAND_GRADIENT} text-white shadow-md shadow-[#FE2B72]/20 hover:brightness-110`
export const BTN_DANGER = `${BTN} border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20`
export const BTN_WARNING = `${BTN} border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20`

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-white/50 sm:text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: 'neutral' | 'green' | 'amber' | 'red' | 'sky' | 'pink'; children: React.ReactNode; className?: string }) {
  const tones = {
    neutral: 'border-white/10 bg-white/[0.06] text-white/70',
    green: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    red: 'border-red-500/40 bg-red-500/15 text-red-300',
    sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    pink: 'border-[#FE2B72]/30 bg-[#FE2B72]/10 text-[#FF7AA8]',
  }
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

export function AccountStatusBadge({ status, until }: { status: AccountStatus; until?: string | null }) {
  const tone = status === 'active' ? 'green' : status === 'suspended' ? 'amber' : 'red'
  return (
    <Badge tone={tone}>
      {ACCOUNT_STATUS_LABELS[status]}
      {status === 'suspended' && until && (
        <span className="font-semibold opacity-80">
          {' '}· jusqu’au {new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' }).format(new Date(until))}
        </span>
      )}
    </Badge>
  )
}

export function VerificationBadge({ status }: { status: VerificationStatus | null }) {
  if (!status) return <span className="text-[11px] text-white/30">—</span>
  const tone = status === 'verified' ? 'sky' : status === 'pending' ? 'amber' : status === 'rejected' ? 'red' : 'neutral'
  return <Badge tone={tone}>{VERIFICATION_LABELS[status]}</Badge>
}

/** En ligne / occupé / hors ligne d'après le battement de présence (last_seen_at) */
export function PresenceBadge({ profile }: { profile: Pick<Profile, 'id' | 'status' | 'in_call' | 'last_seen_at'> }) {
  const busy = isProfileOccupied(profile)
  const online = isProfileConnected(profile)
  const dot = busy ? 'bg-pink-400' : online ? 'bg-emerald-400' : 'bg-white/30'
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-white/70">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {busy ? 'Occupé' : online ? 'En ligne' : 'Hors ligne'}
    </span>
  )
}

export function UserAvatar({ url, name, size = 40 }: { url: string | null | undefined; name: string | null | undefined; size?: number }) {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#FE2B72]/60 to-[#FD6C5D]/60 text-sm font-extrabold text-white"
      style={{ width: size, height: size }}
    >
      {url ? <Image src={url} alt="" fill sizes={`${size}px`} className="object-cover" /> : (name || '?').charAt(0).toUpperCase()}
    </span>
  )
}

export function StatTile({ label, value, hint, accent = false }: { label: string; value: React.ReactNode; hint?: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`${CARD} p-4`}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className={`mt-1.5 text-2xl font-black tabular-nums ${accent ? 'text-[#FF7AA8]' : 'text-white'}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-white/45">{hint}</p>}
    </div>
  )
}

export function ComingSoonTile({ label, table }: { label: string; table: string }) {
  return (
    <div className={`${CARD} border-dashed p-4`} data-testid="coming-soon">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-white/60">
        <Clock3 className="h-4 w-4" />
        Bientôt disponible
      </p>
      <p className="mt-1 text-[11px] text-white/35">Table manquante : {table}</p>
    </div>
  )
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className={`${CARD} px-5 py-12 text-center text-sm text-white/45`}>{children}</div>
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      {message}
    </p>
  )
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-xs text-white/55">
      <span>
        {total === 0 ? 'Aucun résultat' : `${page * pageSize + 1}–${Math.min(total, (page + 1) * pageSize)} sur ${total}`}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" className={BTN_GHOST} disabled={page === 0} onClick={() => onChange(page - 1)} aria-label="Page précédente">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="tabular-nums">
          {page + 1} / {pages}
        </span>
        <button type="button" className={BTN_GHOST} disabled={page + 1 >= pages} onClick={() => onChange(page + 1)} aria-label="Page suivante">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="fixed inset-x-4 bottom-24 z-[70] mx-auto max-w-sm rounded-2xl border border-white/10 bg-[#171225] px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl lg:bottom-8" role="status">
      {message}
    </div>
  )
}

interface ConfirmDialogProps {
  title: string
  description?: React.ReactNode
  confirmLabel: string
  tone?: 'primary' | 'danger' | 'warning'
  /** Motif : 'required', 'optional' ou absent */
  reason?: 'required' | 'optional'
  reasonPlaceholder?: string
  /** Texte à recopier pour confirmer (actions irréversibles) */
  confirmText?: string
  /** Champs supplémentaires (durée, montant…) ; `valid` empêche la validation tant que c'est faux */
  children?: React.ReactNode
  valid?: boolean
  onConfirm: (reason: string) => Promise<void>
  onClose: () => void
}

/** Confirmation d'une action d'administration, avec motif obligatoire si nécessaire. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone = 'primary',
  reason,
  reasonPlaceholder = 'Motif (visible dans le journal)',
  confirmText,
  children,
  valid = true,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [value, setValue] = useState('')
  const [typed, setTyped] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canConfirm = valid && !isBusy && (reason !== 'required' || value.trim().length > 0) && (!confirmText || typed.trim() === confirmText)
  const confirmClass = tone === 'danger' ? 'bg-red-500 hover:bg-red-600 text-white' : tone === 'warning' ? 'bg-amber-500 hover:bg-amber-400 text-stone-950' : `${BRAND_GRADIENT} text-white`

  const submit = async () => {
    setIsBusy(true)
    setError(null)
    try {
      await onConfirm(value.trim())
    } catch (err) {
      setError(adminErrorMessage(err))
      setIsBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => !isBusy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md space-y-4 rounded-t-3xl border border-white/10 bg-[#120E1D] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        data-testid="admin-confirm"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} disabled={isBusy} className="rounded-full p-1 text-white/50 hover:text-white cursor-pointer" aria-label="Fermer">
            <X className="h-4 w-4" />
          </button>
        </div>
        {description && <div className="text-sm leading-relaxed text-white/65">{description}</div>}
        {children}
        {reason && (
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-white/60">{reason === 'required' ? 'Motif (obligatoire)' : 'Motif (facultatif)'}</span>
            <textarea
              value={value}
              onChange={(e) => setValue(e.target.value.slice(0, 1000))}
              rows={3}
              placeholder={reasonPlaceholder}
              className={`${INPUT} resize-none`}
              data-testid="admin-reason"
            />
          </label>
        )}
        {confirmText && (
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-white/60">
              Tapez <span className="font-mono text-red-300">{confirmText}</span> pour confirmer
            </span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} className={INPUT} data-testid="admin-confirm-text" />
          </label>
        )}
        <ErrorBox message={error} />
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={onClose} disabled={isBusy} className={`${BTN_GHOST} py-3 text-sm`}>
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canConfirm}
            className={`${BTN} border-transparent py-3 text-sm ${confirmClass}`}
            data-testid="admin-confirm-submit"
          >
            {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
