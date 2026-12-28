'use client'

import React, { useState } from 'react'
import Image from 'next/image'
import { AlertTriangle, ChevronLeft, ChevronRight, Clock3, Loader2, X } from 'lucide-react'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import {
  ACCOUNT_STATUS_LABELS,
  SUSPENSION_DURATIONS,
  SUSPENSION_MAX_DAYS,
  VERIFICATION_LABELS,
  adminErrorMessage,
  countryFlagUrl,
  countryName,
} from '@/lib/admin/format'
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

/** En appel / occupé / en ligne / hors ligne d'après le battement de présence (last_seen_at) */
export function PresenceBadge({ profile }: { profile: Pick<Profile, 'id' | 'status' | 'in_call' | 'last_seen_at'> }) {
  const busy = isProfileOccupied(profile)
  const online = isProfileConnected(profile)
  const inCall = busy && (profile.in_call || profile.status === 'in_call')
  const dot = busy ? 'bg-pink-400' : online ? 'bg-emerald-400' : 'bg-white/30'
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-white/70">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {inCall ? 'En appel' : busy ? 'Occupé' : online ? 'En ligne' : 'Hors ligne'}
    </span>
  )
}

/** Badge de genre bien visible : rose pour une femme, bleu pour un homme. */
export function GenderBadge({ gender, size = 'sm' }: { gender: 'male' | 'female' | null | undefined; size?: 'sm' | 'md' }) {
  if (gender !== 'male' && gender !== 'female') return null
  const isFemale = gender === 'female'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-extrabold text-white shadow-sm ${
        isFemale ? 'bg-[#EC4899] shadow-pink-500/30' : 'bg-[#2563EB] shadow-blue-500/30'
      } ${size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]'}`}
      data-testid="gender-badge"
      data-gender={gender}
    >
      <span aria-hidden="true">{isFemale ? '♀' : '♂'}</span>
      {isFemale ? 'Femme' : 'Homme'}
    </span>
  )
}

/** Drapeau + nom du pays. */
export function CountryLabel({ code, className = '' }: { code: string | null | undefined; className?: string }) {
  const flag = countryFlagUrl(code)
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      {flag && (
        // eslint-disable-next-line @next/next/no-img-element -- petite image de drapeau (CDN public)
        <img src={flag} alt="" width={18} height={13} loading="lazy" className="h-[13px] w-[18px] shrink-0 rounded-[2px] object-cover ring-1 ring-white/15" />
      )}
      <span className="truncate">{countryName(code)}</span>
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

export function ComingSoonTile({ label, table, note }: { label: string; table: string; note?: string }) {
  return (
    <div className={`${CARD} border-dashed p-4`} data-testid="coming-soon">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-white/60">
        <Clock3 className="h-4 w-4" />
        Bientôt disponible
      </p>
      <p className="mt-1 text-[11px] text-white/35">{note ?? `Table manquante : ${table}`}</p>
    </div>
  )
}


/** Rubrique du menu pas encore construite. */
export function ComingSoonPage({ title, description }: { title: string; description: string }) {
  return (
    <div data-testid="admin-coming-soon-page">
      <PageHeader title={title} />
      <div className={`${CARD} flex flex-col items-center border-dashed px-6 py-14 text-center`}>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.05]">
          <Clock3 className="h-6 w-6 text-[#FD9A86]" />
        </span>
        <p className="mt-4 text-lg font-extrabold">Bientôt</p>
        <p className="mt-1 max-w-sm text-sm text-white/55">{description}</p>
      </div>
    </div>
  )
}

export const isValidSuspensionDays = (days: number) => Number.isInteger(days) && days >= 1 && days <= SUSPENSION_MAX_DAYS

/** Durée de suspension : raccourcis + durée libre (1 à 365 jours). */
export function DurationPicker({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  const [custom, setCustom] = useState(SUSPENSION_DURATIONS.some((d) => d.days === days) ? '' : String(days))
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Durée de la suspension">
        {SUSPENSION_DURATIONS.map((d) => {
          const selected = !custom && days === d.days
          return (
            <button
              key={d.days}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setCustom('')
                onChange(d.days)
              }}
              className={`rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${selected ? 'border-amber-400 bg-amber-500/15 text-amber-200' : 'border-white/10 bg-white/[0.04] text-white/70'}`}
            >
              {d.label}
            </button>
          )
        })}
      </div>
      <label className="flex flex-wrap items-center gap-2 text-xs text-white/60">
        Autre durée :
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={SUSPENSION_MAX_DAYS}
          step={1}
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value)
            const value = Number.parseInt(e.target.value, 10)
            onChange(Number.isFinite(value) ? value : 0)
          }}
          placeholder="ex. 10"
          className={`${INPUT} w-24 py-1.5`}
          data-testid="admin-suspend-days"
        />
        jours (1 à {SUSPENSION_MAX_DAYS})
      </label>
      {custom && !isValidSuspensionDays(days) && <p className="text-[11px] text-red-300">Choisissez une durée entre 1 et {SUSPENSION_MAX_DAYS} jours.</p>}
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
  /** Motifs proposés en un clic (ils remplissent le champ, qui reste modifiable) */
  reasonSuggestions?: string[]
  /** Nombre de caractères minimum du motif obligatoire (1 par défaut), comme la règle du serveur */
  reasonMinLength?: number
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
  reasonSuggestions,
  reasonMinLength = 1,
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

  const canConfirm = valid && !isBusy && (reason !== 'required' || value.trim().length >= Math.max(1, reasonMinLength)) && (!confirmText || typed.trim() === confirmText)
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
        className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl border border-white/10 bg-[#120E1D] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white shadow-2xl sm:rounded-3xl"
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
            <span className="text-[11px] font-bold text-white/60">
              {reason === 'required' ? (reasonMinLength > 1 ? `Motif (obligatoire, ${reasonMinLength} caractères au moins)` : 'Motif (obligatoire)') : 'Motif (facultatif)'}
            </span>
            {reasonSuggestions && reasonSuggestions.length > 0 && (
              <span className="flex flex-wrap gap-2 pb-1">
                {reasonSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setValue(suggestion)}
                    aria-pressed={value === suggestion}
                    className={`min-h-10 rounded-full border px-4 text-sm font-bold cursor-pointer transition-colors ${
                      value === suggestion ? 'border-transparent bg-white text-stone-950' : 'border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.1]'
                    }`}
                    data-testid="admin-reason-suggestion"
                  >
                    {suggestion}
                  </button>
                ))}
              </span>
            )}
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
          <button type="button" onClick={onClose} disabled={isBusy} className={`${BTN_GHOST} min-h-11 py-3 text-sm`}>
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canConfirm}
            className={`${BTN} min-h-11 border-transparent py-3 text-sm ${confirmClass}`}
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
