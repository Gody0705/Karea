'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Ban,
  Check,
  Clock3,
  Coins,
  Copy,
  Flag,
  Gift,
  ImageOff,
  Loader2,
  PencilLine,
  PhoneCall,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trash2,
  UserX,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getGalleryPublicUrl } from '@/lib/photos/profilePhotos'
import { PHOTO_REFUSAL_REASONS, refuseGalleryPhoto, refuseImportedAvatar } from '@/lib/admin/photos'
import { getSelfieSignedUrl } from '@/lib/verification'
import { removeStorageFiles } from '@/lib/admin/storage'
import { configNumber, loadWithdrawalRateUsd } from '@/lib/currency'
import {
  COUNTRY_CODES,
  LOG_ACTION_LABELS,
  REPORT_ACTION_LABELS,
  REPORT_REASON_LABELS,
  adminErrorMessage,
  countryName,
  formatDate,
  formatDateTime,
  formatDay,
  formatDays,
  formatDuration,
  formatNumber,
  formatUsd,
  formatUsdRate,
} from '@/lib/admin/format'
import { getProfileInterests } from '@/lib/profile/interests'
import { calculateAge } from '@/lib/utils/age'
import fr from '@/lib/i18n/dictionaries/fr.json'
import type { AdminCreatorCharter, AdminFemaleLevel, AdminReportAction, AdminUserDetail as Detail, AdminVerificationState } from '@/types/database'
import {
  AccountStatusBadge,
  Badge,
  BTN_DANGER,
  BTN_GHOST,
  BTN_PRIMARY,
  BTN_WARNING,
  CARD,
  ConfirmDialog,
  CountryLabel,
  DurationPicker,
  ErrorBox,
  GenderBadge,
  INPUT,
  PresenceBadge,
  Toast,
  UserAvatar,
  VerificationBadge,
  isValidSuspensionDays,
} from './ui'
import { AdminUserRatings } from './AdminUserRatings'
import { AdminUserLevel } from './AdminUserLevel'
import { AdminUserReferral } from './AdminUserReferral'
import { AdminUserManReferral } from './AdminManReferral'
import { AdminUserVerification } from './AdminUserVerification'
import { AdminUserWelcomeMessage } from './AdminUserWelcomeMessage'

type Photo = Detail['photos'][number]
type Dialog =
  | { kind: 'warn' | 'suspend' | 'ban' | 'reactivate' | 'delete' | 'edit' | 'credits' | 'grant' | 'removeAvatar' }
  | { kind: 'removePhoto' | 'setAvatar'; photo: Photo }

/** Chiffre clé de la fiche */
function Fact({ label, children, hint, soon = false }: { label: string; children?: React.ReactNode; hint?: React.ReactNode; soon?: boolean }) {
  return (
    <div className={`rounded-2xl border p-3 ${soon ? 'border-dashed border-white/10 bg-transparent' : 'border-white/[0.06] bg-black/20'}`} data-testid="admin-fact">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">{label}</p>
      {soon ? (
        <p className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-white/50">
          <Clock3 className="h-3.5 w-3.5" />
          Bientôt
        </p>
      ) : (
        <div className="mt-1 text-base font-extrabold tabular-nums">{children}</div>
      )}
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-white/45">{hint}</p>}
    </div>
  )
}

/** Navigateur et système, en clair (« Chrome · Android ») */
function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Navigateur inconnu'
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /OPR\//.test(userAgent) ? 'Opera' : /Chrome\//.test(userAgent) ? 'Chrome' : /Firefox\//.test(userAgent) ? 'Firefox' : /Safari\//.test(userAgent) ? 'Safari' : 'Navigateur'
  const system = /Android/.test(userAgent) ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Windows/.test(userAgent) ? 'Windows' : /Mac OS/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : ''
  return system ? `${browser} · ${system}` : browser
}

const TRANSACTION_LABELS: Record<string, string> = {
  call_minute: 'Appel',
  call_per_second: 'Appel',
  call_pickup: 'Appel (décroché)',
  call_final_reconcile: 'Appel (régularisation)',
  call_final: 'Appel',
  hasard_intro: 'Hasard (30 premières secondes)',
  hasard_minute: 'Hasard',
  gift: 'Cadeau',
  gift_sent: 'Cadeau envoyé',
  gift_received: 'Cadeau reçu',
  unlock: 'Déblocage de la messagerie',
  admin_credit: 'Crédit administrateur',
  daily_bonus: 'Bonus quotidien',
}

const CALL_STATUS_LABELS: Record<string, string> = {
  initiated: 'initié',
  ringing: 'sonnerie',
  in_progress: 'en cours',
  ended: 'terminé',
  rejected: 'refusé',
  missed: 'manqué',
  busy: 'occupé',
  cancelled: 'annulé',
}

function Section({ title, icon: Icon, count, children }: { title: string; icon: typeof Flag; count?: number; children: React.ReactNode }) {
  return (
    <section className={`${CARD} p-4 sm:p-5`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        <Icon className="h-4 w-4 text-[#FD6C5D]" />
        {title}
        {count !== undefined && <span className="text-xs font-semibold text-white/40">({count})</span>}
      </h2>
      {children}
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-white/40">{children}</p>
}

const isAvatarPhoto = (photo: Photo, avatarUrl: string | null | undefined) =>
  !!avatarUrl && avatarUrl.split('?')[0].endsWith(`/profile-photos/${photo.storage_path}`)

/** Fiche détaillée d'un membre et actions d'administration. */
export function AdminUserDetail({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'notFound' | 'deleted'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // Champs des formulaires
  const [days, setDays] = useState(7)
  const [editName, setEditName] = useState('')
  const [editCountry, setEditCountry] = useState('')
  const [amount, setAmount] = useState('')
  const [wallet, setWallet] = useState<'tokens' | 'earnings'>('tokens')
  const [banPhone, setBanPhone] = useState('')
  const [banDevices, setBanDevices] = useState(true)
  const [copied, setCopied] = useState(false)
  // Taux de retrait (app_config.withdrawal_rate_usd) : valeur en dollars des tokens gagnés
  const [rateUsd, setRateUsd] = useState<number | null>(null)

  // Seuil « À étudier » (app_config.report_review_threshold, étape 3) : nombre de personnes différentes
  const [reviewThreshold, setReviewThreshold] = useState<number | null>(null)
  // Femmes : niveau (calculé par le serveur), niveau fixé à la main, badge « Choisie par Karea »
  const [levelInfo, setLevelInfo] = useState<AdminFemaleLevel | null>(null)
  const [levelError, setLevelError] = useState<string | null>(null)
  // Femmes : Charte des créatrices acceptée ou non, et quand (charte_createurs.sql)
  const [charter, setCharter] = useState<AdminCreatorCharter | null>(null)
  const [charterError, setCharterError] = useState<string | null>(null)
  // Femmes : vérification (Face++ ou manuelle), selfie, bonus de bienvenue (verification_manuelle_admin.sql)
  const [verificationInfo, setVerificationInfo] = useState<AdminVerificationState | null>(null)
  const [verificationError, setVerificationError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadWithdrawalRateUsd(supabase)
      .then((rate) => !cancelled && setRateUsd(rate))
      .catch(() => !cancelled && setRateUsd(null))
    supabase
      .from('app_config')
      .select('value')
      .eq('key', 'report_review_threshold')
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setReviewThreshold(configNumber(data?.value))
      })
    return () => {
      cancelled = true
    }
  }, [supabase])

  const loadLevel = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('admin_get_female_level', { p_user_id: userId })
    if (rpcError || !data) {
      setLevelError(adminErrorMessage(rpcError))
      return
    }
    setLevelInfo(data)
    setLevelError(null)
  }, [supabase, userId])

  const loadCharter = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('admin_get_creator_charter', { p_user_id: userId })
    if (rpcError || !data) {
      setCharterError(adminErrorMessage(rpcError))
      return
    }
    setCharter(data)
    setCharterError(null)
  }, [supabase, userId])

  const loadVerification = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('admin_get_verification_state', { p_user_id: userId })
    if (rpcError || !data) {
      setVerificationError(adminErrorMessage(rpcError))
      return
    }
    setVerificationInfo(data)
    setVerificationError(null)
  }, [supabase, userId])

  const load = useCallback(
    () =>
      supabase.rpc('admin_get_user', { p_user_id: userId }).then(async ({ data, error: rpcError }) => {
        if (rpcError) {
          setError(adminErrorMessage(rpcError))
          setState('ready')
          return
        }
        if (!data) {
          setState((s) => (s === 'deleted' ? s : 'notFound'))
          return
        }
        setDetail(data)
        setState('ready')
        if (data.verification?.selfie_path) {
          getSelfieSignedUrl(supabase, data.verification.selfie_path).then(setSelfieUrl).catch(() => setSelfieUrl(null))
        }
        if (data.profile?.gender === 'female') await Promise.all([loadLevel(), loadCharter(), loadVerification()])
      }),
    [supabase, userId, loadLevel, loadCharter, loadVerification]
  )

  useEffect(() => {
    void load()
  }, [load])

  const flash = (message: string) => {
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
  }

  const run = async (action: () => PromiseLike<{ error: unknown } | void>, message: string) => {
    const result = await action()
    if (result && result.error) throw result.error
    setDialog(null)
    flash(message)
    await load()
  }

  if (state === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-white/40" />
      </div>
    )
  }

  if (state === 'deleted' || state === 'notFound' || !detail) {
    return (
      <div className="space-y-4 py-16 text-center" data-testid="admin-user-gone">
        <UserX className="mx-auto h-10 w-10 text-white/40" />
        <p className="text-lg font-bold">{state === 'deleted' ? 'Compte supprimé définitivement' : 'Compte introuvable'}</p>
        <p className="text-sm text-white/50">
          {state === 'deleted' ? 'Le compte, ses photos et son selfie ont été effacés. L’action est inscrite au journal.' : 'Ce compte n’existe pas ou a été supprimé.'}
        </p>
        <ErrorBox message={error} />
        <Link href="/admin/users" className={BTN_GHOST}>
          <ArrowLeft className="h-4 w-4" />
          Retour aux utilisateurs
        </Link>
      </div>
    )
  }

  const p = detail.profile
  const name = p.first_name || 'Sans pseudo'
  const isFemale = p.gender === 'female'
  const age = p.birthdate ? calculateAge(p.birthdate) : null
  const restricted = detail.account_status !== 'active'
  const canSanction = !detail.is_admin
  const interests = getProfileInterests(p)
  const openReports = detail.reports_received.filter((r) => r.status === 'open').length
  // « À étudier » : signalé par assez de personnes différentes (signalements rejetés exclus) et encore un signalement ouvert
  const distinctReporters = new Set(detail.reports_received.filter((r) => r.status !== 'dismissed').map((r) => r.reporter_id ?? r.id)).size
  const toReview = reviewThreshold !== null && openReports > 0 && distinctReporters >= reviewThreshold
  const avatarInGallery = detail.photos.some((ph) => isAvatarPhoto(ph, p.avatar_url))
  const verificationStatus = !isFemale ? null : p.is_verified ? 'verified' : (detail.verification?.status as 'pending' | 'rejected' | undefined) ?? 'not_submitted'

  const openDialog = (next: Dialog) => {
    if (next.kind === 'edit') {
      setEditName(p.first_name ?? '')
      setEditCountry((p.country ?? '').toUpperCase())
    }
    if (next.kind === 'credits') {
      setAmount('')
      setWallet(isFemale ? 'earnings' : 'tokens')
    }
    if (next.kind === 'grant') setAmount('')
    if (next.kind === 'suspend') setDays(7)
    if (next.kind === 'ban') {
      setBanPhone('')
      setBanDevices(true)
    }
    setDialog(next)
  }

  // Motif obligatoire pour toutes les sanctions (y compris pour les lever). Les options du
  // bannissement ne sont envoyées que si elles servent (compatibles avec l'ancienne fonction).
  const setStatus = (action: 'warn' | 'suspend' | 'ban' | 'reactivate', reason: string, message: string) =>
    run(
      () =>
        supabase.rpc('admin_set_account_status', {
          p_user_id: userId,
          p_action: action,
          p_reason: reason,
          p_days: action === 'suspend' ? days : null,
          ...(action === 'ban' && banPhone.trim() ? { p_phone: banPhone.trim() } : {}),
          ...(action === 'ban' && !banDevices ? { p_ban_devices: false } : {}),
        }),
      message
    )

  const copyId = () => {
    void navigator.clipboard?.writeText(p.id).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const amountValue = Number.parseInt(amount, 10)
  const summary = detail.summary ?? {}
  const devices = detail.devices ?? []
  const bannedPhones = detail.banned_phones ?? []
  const gifts = detail.gifts_received ?? []
  const warningsCount = detail.warnings_count ?? detail.sanctions.filter((s) => s.kind === 'warning').length
  const earnedUsd = rateUsd !== null ? Number(p.earned_tokens ?? 0) * rateUsd : null
  const banableDevices = devices.filter((d) => !d.banned).length
  // Ajouts faits par admin_grant_tokens : déjà visibles comme transaction « Crédit administrateur »
  const adjustments = detail.credit_adjustments.filter((a) => a.details.via !== 'admin_grant_tokens')

  return (
    <div className="space-y-5" data-testid="admin-user-detail">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/55 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" />
        Utilisateurs
      </Link>

      <ErrorBox message={error} />

      {/* En-tête */}
      <section className={`${CARD} p-4 sm:p-6`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <UserAvatar url={p.avatar_url} name={name} size={88} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <GenderBadge gender={p.gender} size="md" />
              <h1 className="text-xl font-extrabold sm:text-2xl" data-testid="admin-user-name">{name}</h1>
              {age !== null && age > 0 && <span className="text-lg font-semibold text-white/55">{age} ans</span>}
              {detail.is_admin && (
                <Badge tone="sky">
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </Badge>
              )}
            </div>
            <p className="break-all text-sm text-white/60">
              {detail.email ?? '—'} <span className="text-white/35">· {detail.provider === 'google' ? 'Google' : 'E-mail'}</span>
              {detail.phone && <span className="text-white/60"> · {detail.phone}</span>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <AccountStatusBadge status={detail.account_status} until={p.suspended_until} />
              {isFemale && <VerificationBadge status={verificationStatus} />}
              {isFemale && levelInfo?.karea_pick && (
                <span data-testid="admin-user-karea-pick">
                  <Badge tone="amber">
                    <Sparkles className="h-3 w-3" />
                    Choisie par Karea
                  </Badge>
                </span>
              )}
              <PresenceBadge profile={p} />
              {openReports > 0 && (
                <Badge tone={toReview ? 'red' : 'amber'}>
                  <Flag className="h-3 w-3" />
                  {openReports} signalement{openReports > 1 ? 's' : ''} non traité{openReports > 1 ? 's' : ''}
                </Badge>
              )}
              {toReview && (
                <span data-testid="admin-user-to-review">
                  <Badge tone="red">
                    <ShieldAlert className="h-3 w-3" />
                    À étudier : {distinctReporters} personnes différentes
                  </Badge>
                </span>
              )}
              {warningsCount > 0 && (
                <Badge tone="amber">
                  <ShieldAlert className="h-3 w-3" />
                  {warningsCount} avertissement{warningsCount > 1 ? 's' : ''}
                </Badge>
              )}
              {devices.some((d) => d.banned) && detail.account_status !== 'banned' && (
                <Badge tone="red">
                  <Smartphone className="h-3 w-3" />
                  Utilise un appareil bloqué
                </Badge>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1 text-xs sm:grid-cols-4">
              <div className="min-w-0">
                <dt className="text-white/40">Pays</dt>
                <dd className="flex min-w-0 items-center gap-1">
                  <CountryLabel code={p.country} />
                  {p.city && <span className="truncate text-white/50">· {p.city}</span>}
                </dd>
              </div>
              <div><dt className="text-white/40">Inscription</dt><dd>{formatDate(detail.signed_up_at ?? p.created_at)}</dd></div>
              <div><dt className="text-white/40">Dernière connexion</dt><dd>{formatDateTime(detail.last_sign_in_at)}</dd></div>
              <div><dt className="text-white/40">Dernière activité</dt><dd>{formatDateTime(p.last_seen_at)}</dd></div>
              <div className="col-span-2 min-w-0">
                <dt className="text-white/40">Identifiant (ID)</dt>
                <dd className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-mono text-[11px] text-white/70" data-testid="admin-user-id">{p.id}</span>
                  <button type="button" onClick={copyId} className="shrink-0 rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white cursor-pointer" aria-label="Copier l’identifiant">
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Chiffres clés, selon le genre */}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="admin-user-facts">
          {isFemale ? (
            <>
              <Fact
                label="Vérification"
                hint={
                  verificationInfo?.method === 'manual'
                    ? 'manuelle (pas Face++)'
                    : verificationInfo?.method === 'face'
                      ? 'par Face++'
                      : verificationInfo?.method === 'admin_selfie'
                        ? 'selfie validé par un admin'
                        : undefined
                }
              >
                <span data-testid="admin-fact-verification" data-method={verificationInfo?.method ?? ''}>
                  <VerificationBadge status={verificationStatus} />
                </span>
              </Fact>
              <Fact
                label="Charte"
                hint={
                  charter
                    ? charter.accepted
                      ? `le ${formatDateTime(charter.accepted_at)} · version ${charter.version} · ${
                          charter.source === 'signup'
                            ? 'case cochée à l’inscription'
                            : 'déjà inscrite (conditions acceptées avant la Charte)'
                        }`
                      : charter.history.length > 0
                        ? `ancienne version ${charter.history[0].version} acceptée le ${formatDateTime(charter.history[0].accepted_at)}`
                        : 'aucune acceptation enregistrée (les appels ne sont pas bloqués)'
                    : (charterError ?? undefined)
                }
              >
                <span data-testid="admin-fact-charter" data-accepted={charter ? String(charter.accepted) : undefined} data-source={charter?.source ?? undefined}>
                  {charter ? (
                    charter.accepted ? (
                      <Badge tone="green">Acceptée</Badge>
                    ) : (
                      <Badge tone="amber">Pas encore acceptée</Badge>
                    )
                  ) : (
                    '—'
                  )}
                </span>
              </Fact>
              <Fact
                label="Niveau"
                hint={
                  levelInfo
                    ? levelInfo.manual && levelInfo.manual.level > levelInfo.computed_level
                      ? `fixé à la main ${levelInfo.manual.until ? `jusqu’au ${formatDay(levelInfo.manual.until)}` : 'sans date de fin'} (gains : ${levelInfo.computed_level})`
                      : 'selon ses gains'
                    : undefined
                }
              >
                <span data-testid="admin-fact-level">{levelInfo ? levelInfo.level : '—'}</span>
              </Fact>
              <Fact label="Tarif">{formatNumber(p.price_per_minute)} tokens/min</Fact>
              <Fact
                label="Tokens gagnés"
                hint={earnedUsd !== null ? `≈ ${formatUsd(earnedUsd)} au retrait (${formatUsdRate(rateUsd)} par token)` : 'Taux de retrait non défini dans app_config'}
              >
                <span data-testid="admin-earned-tokens">{formatNumber(p.earned_tokens)}</span>
              </Fact>
              <Fact label="Gains" hint="appels · cadeaux">
                {formatNumber(summary.earned_calls ?? 0)} · {formatNumber(summary.earned_gifts ?? 0)}
              </Fact>
              <Fact label="Retraits" soon hint="Retraits pas encore branchés" />
            </>
          ) : (
            <>
              <Fact label="Solde de tokens">{formatNumber(p.token_balance)}</Fact>
              <Fact label="Tokens achetés" soon hint="Paiement pas encore branché" />
              <Fact label="Dépensés en appels">{formatNumber(summary.spent_calls ?? 0)}</Fact>
              <Fact label="Dépensés en cadeaux" hint={`${formatNumber(summary.gifts_sent_count ?? 0)} cadeau${Number(summary.gifts_sent_count) > 1 ? 'x' : ''} envoyé${Number(summary.gifts_sent_count) > 1 ? 's' : ''}`}>
                {formatNumber(summary.spent_gifts ?? 0)}
              </Fact>
              <Fact label="Offerts par l’admin">{formatNumber(summary.admin_credits ?? 0)}</Fact>
              <Fact label="Appels" hint={`durée totale ${formatDuration(summary.call_seconds ?? 0)}`}>
                {formatNumber(summary.calls_count ?? 0)}
              </Fact>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.06] pt-4" data-testid="admin-user-actions">
          <button type="button" className={BTN_GHOST} onClick={() => openDialog({ kind: 'edit' })}>
            <PencilLine className="h-4 w-4" />
            Modifier le profil
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={() => openDialog({ kind: 'grant' })} data-testid="admin-grant-tokens">
            <PlusCircle className="h-4 w-4" />
            Ajouter des tokens
          </button>
          <button type="button" className={BTN_GHOST} onClick={() => openDialog({ kind: 'credits' })}>
            <Coins className="h-4 w-4" />
            Corriger un solde
          </button>
          {canSanction && (
            <>
              <button type="button" className={BTN_WARNING} onClick={() => openDialog({ kind: 'warn' })}>
                <ShieldAlert className="h-4 w-4" />
                Avertir
              </button>
              {restricted ? (
                <button type="button" className={BTN_PRIMARY} onClick={() => openDialog({ kind: 'reactivate' })} data-testid="admin-lift">
                  <RotateCcw className="h-4 w-4" />
                  {detail.account_status === 'banned' ? 'Lever le bannissement' : 'Lever la suspension'}
                </button>
              ) : (
                <button type="button" className={BTN_WARNING} onClick={() => openDialog({ kind: 'suspend' })}>
                  <Timer className="h-4 w-4" />
                  Suspendre
                </button>
              )}
              {detail.account_status !== 'banned' && (
                <button type="button" className={BTN_DANGER} onClick={() => openDialog({ kind: 'ban' })}>
                  <Ban className="h-4 w-4" />
                  Bannir
                </button>
              )}
              <button type="button" className={`${BTN_DANGER} sm:ms-auto`} onClick={() => openDialog({ kind: 'delete' })}>
                <Trash2 className="h-4 w-4" />
                Supprimer le compte
              </button>
            </>
          )}
          {!canSanction && <p className="self-center text-[11px] text-white/40">Compte administrateur : pas de sanction possible.</p>}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Photos */}
        <Section title="Photos" icon={Star} count={detail.photos.length + (p.avatar_url && !avatarInGallery ? 1 : 0)}>
          {!p.avatar_url && detail.photos.length === 0 ? (
            <Empty>Aucune photo.</Empty>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {p.avatar_url && !avatarInGallery && (
                <div className="relative overflow-hidden rounded-xl bg-white/5 ring-2 ring-[#FE2B72]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- photo de profil importée */}
                  <img src={p.avatar_url} alt="Photo de profil" className="aspect-[3/4] w-full object-cover" />
                  <span className="absolute start-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[9px] font-bold">Profil</span>
                  <button type="button" onClick={() => openDialog({ kind: 'removeAvatar' })} className="absolute inset-x-1 bottom-1 rounded-lg bg-red-500/90 py-1.5 text-[11px] font-bold text-white hover:bg-red-600 cursor-pointer" data-testid="admin-avatar-refuse">
                    Refuser
                  </button>
                </div>
              )}
              {detail.photos.map((photo) => {
                const isAvatar = isAvatarPhoto(photo, p.avatar_url)
                return (
                  <div key={photo.id} className={`relative overflow-hidden rounded-xl bg-white/5 ${isAvatar ? 'ring-2 ring-[#FE2B72]' : ''}`} data-testid="admin-photo">
                    <a href={getGalleryPublicUrl(supabase, photo.storage_path)} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element -- miniature publique Storage */}
                      <img src={getGalleryPublicUrl(supabase, photo.thumb_path)} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                    </a>
                    {isAvatar && <span className="absolute start-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[9px] font-bold">Profil</span>}
                    <div className="absolute inset-x-1 bottom-1 flex gap-1">
                      {!isAvatar && (
                        <button type="button" onClick={() => openDialog({ kind: 'setAvatar', photo })} className="flex-1 rounded-lg bg-black/75 py-1 text-[10px] font-bold text-white hover:bg-black cursor-pointer" title="Définir comme photo de profil">
                          Profil
                        </button>
                      )}
                      <button type="button" onClick={() => openDialog({ kind: 'removePhoto', photo })} className="flex-1 rounded-lg bg-red-500/90 py-1.5 text-[11px] font-bold text-white hover:bg-red-600 cursor-pointer" data-testid="admin-photo-refuse">
                        Refuser
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          {p.avatar_url && avatarInGallery && (
            <button type="button" onClick={() => openDialog({ kind: 'removeAvatar' })} className={`${BTN_GHOST} mt-3`}>
              <ImageOff className="h-4 w-4" />
              Retirer la photo de profil
            </button>
          )}
        </Section>

        {/* Profil et vérification */}
        <Section title="Profil" icon={PencilLine}>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-[11px] font-bold text-white/40">Bio</p>
              <p className="whitespace-pre-line text-white/80">{p.bio || <span className="text-white/35">Aucune bio.</span>}</p>
            </div>
            {interests.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {interests.map((key) => (
                  <Badge key={key}>{fr.interests[key]}</Badge>
                ))}
              </div>
            )}
            {isFemale && (
              <div className="grid grid-cols-[96px_1fr] gap-3 border-t border-white/[0.06] pt-3">
                <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-black">
                  {selfieUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire (bucket privé)
                    <img src={selfieUrl} alt="Selfie de vérification" className="h-full w-full object-cover" />
                  ) : (
                    <span className="px-2 text-center text-[10px] text-white/35">{detail.verification ? 'Selfie indisponible' : 'Pas de selfie'}</span>
                  )}
                </div>
                <div className="space-y-1 text-xs">
                  <p className="font-bold">Vérification</p>
                  <VerificationBadge status={verificationStatus} />
                  {detail.verification?.submitted_at && <p className="text-white/50">Envoyé le {formatDateTime(detail.verification.submitted_at)}</p>}
                  {!p.is_verified && detail.verification?.rejection_reason && <p className="text-red-300">Motif du refus : {detail.verification.rejection_reason}</p>}
                  <Link href="/admin/verifications" className="inline-block pt-1 font-semibold text-[#FD9A86] hover:underline">
                    Voir les vérifications
                  </Link>
                </div>
              </div>
            )}
          </div>
        </Section>

        {/* Vérification (femmes) : Face++ ou manuelle, « Vérifier manuellement » / « Annuler la vérification » */}
        {isFemale && (
          <AdminUserVerification
            userId={userId}
            name={name}
            info={verificationInfo}
            error={verificationError}
            onChanged={async (message) => {
              flash(message)
              await load()
            }}
          />
        )}

        {/* Signalements reçus */}
        <Section title="Signalements reçus" icon={Flag} count={detail.reports_received.length}>
          {detail.reports_received.length === 0 ? (
            <Empty>Aucun signalement. Ce membre en a fait {detail.reports_made}.</Empty>
          ) : (
            <ul className="space-y-2">
              {detail.reports_received.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.reason === 'minor' ? 'red' : 'pink'}>{REPORT_REASON_LABELS[r.reason]}</Badge>
                    <Badge tone={r.status === 'open' ? 'amber' : 'neutral'}>
                      {r.status === 'open' ? 'Non traité' : r.resolution ? REPORT_ACTION_LABELS[r.resolution as AdminReportAction] ?? 'Traité' : r.status === 'dismissed' ? 'Rejeté' : 'Traité'}
                    </Badge>
                    <span className="ms-auto text-white/40">{formatDateTime(r.created_at)}</span>
                  </div>
                  {r.details && <p className="mt-2 whitespace-pre-line text-white/75">{r.details}</p>}
                  <p className="mt-1.5 text-white/40">
                    Par{' '}
                    {r.reporter_id ? (
                      <Link href={`/admin/users/${r.reporter_id}`} className="text-white/70 hover:underline">{r.reporter_name || 'un membre'}</Link>
                    ) : (
                      'un compte supprimé'
                    )}
                    {r.call_session_id && ' · pendant un appel'}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {detail.reports_received.length > 0 && (
            <Link href="/admin/reports" className="mt-3 inline-block text-xs font-semibold text-[#FD9A86] hover:underline">
              Traiter dans Signalements
            </Link>
          )}
        </Section>

        {/* Sanctions */}
        <Section title="Sanctions et avertissements" icon={ShieldAlert} count={detail.sanctions.length}>
          {detail.sanctions.length === 0 ? (
            <Empty>Aucune sanction.</Empty>
          ) : (
            <ul className="space-y-2 text-xs">
              {detail.sanctions.map((s) => (
                <li key={s.id} className="rounded-xl border border-white/[0.06] bg-black/20 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={s.kind === 'ban' ? 'red' : s.kind === 'reactivation' ? 'green' : s.kind === 'warning_cancelled' ? 'neutral' : 'amber'}>
                      {{ warning: 'Avertissement', warning_cancelled: 'Avertissement annulé', suspension: 'Suspension', ban: 'Bannissement', reactivation: 'Réactivation' }[s.kind]}
                    </Badge>
                    {!s.created_by && s.report_id && <Badge tone="neutral">automatique</Badge>}
                    {s.ends_at && <span className="text-white/50">jusqu’au {formatDateTime(s.ends_at)}</span>}
                    <span className="ms-auto text-white/40">{formatDateTime(s.created_at)}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-white/75">{s.reason}</p>
                  {s.kind === 'warning' && <p className="mt-1 text-white/40">{s.acknowledged_at ? `Lu le ${formatDateTime(s.acknowledged_at)}` : 'Pas encore lu'}</p>}
                  {s.kind === 'warning_cancelled' && (
                    <p className="mt-1 text-white/40">
                      Annulé{s.cancelled_at ? ` le ${formatDateTime(s.cancelled_at)}` : ''} : ne compte plus et n’est plus montré au membre
                      {s.cancel_reason ? ` (motif : ${s.cancel_reason})` : ''}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Appareils et liste noire */}
        <Section title="Appareils et téléphone" icon={Smartphone} count={devices.length}>
          {devices.length === 0 ? (
            <Empty>Aucun appareil enregistré (il l’est à la prochaine connexion du membre).</Empty>
          ) : (
            <ul className="space-y-1.5 text-xs" data-testid="admin-devices">
              {devices.map((d) => (
                <li key={d.device_id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
                  <Smartphone className={`h-4 w-4 shrink-0 ${d.banned ? 'text-red-300' : 'text-white/45'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{describeDevice(d.user_agent)}</p>
                    <p className="truncate text-white/40">
                      Vu le {formatDateTime(d.last_seen_at)} · <span className="font-mono">{d.device_id.slice(0, 8)}…</span>
                      {d.other_accounts > 0 && <span className="text-amber-300"> · utilisé par {d.other_accounts} autre{d.other_accounts > 1 ? 's' : ''} compte{d.other_accounts > 1 ? 's' : ''}</span>}
                    </p>
                  </div>
                  {d.banned && <Badge tone="red">Bloqué</Badge>}
                </li>
              ))}
            </ul>
          )}
          {bannedPhones.length > 0 && (
            <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-3 text-xs">
              <p className="font-bold text-white/60">Téléphones bloqués</p>
              {bannedPhones.map((ph) => (
                <p key={ph.value} className="flex items-center gap-2">
                  <span className="font-mono">+{ph.value}</span>
                  <Badge tone="red">Bloqué</Badge>
                  <span className="text-white/40">depuis le {formatDate(ph.created_at)}</span>
                </p>
              ))}
            </div>
          )}
        </Section>

        {/* Cadeaux reçus (femmes) */}
        {isFemale && (
          <Section title="Cadeaux reçus" icon={Gift} count={summary.gifts_received_count ?? gifts.length}>
            {gifts.length === 0 ? (
              <Empty>Aucun cadeau reçu.</Empty>
            ) : (
              <ul className="max-h-80 divide-y divide-white/[0.05] overflow-y-auto text-xs" data-testid="admin-gifts">
                {gifts.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{(g.description ?? 'Cadeau').replace(/^Cadeau reçu : /, '')}</p>
                      <p className="truncate text-white/40">
                        De{' '}
                        <Link href={`/admin/users/${g.sender_id}`} className="text-white/70 hover:underline">{g.sender_name || 'compte supprimé'}</Link>
                        {' · '}
                        {formatDateTime(g.created_at)}
                      </p>
                    </div>
                    <div className="shrink-0 text-end tabular-nums">
                      <p className="font-bold text-emerald-300">+{formatNumber(g.earnings)}</p>
                      <p className="text-white/40">sur {formatNumber(g.amount)} t</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        {/* Niveau (femmes) : niveau calculé, niveau fixé à la main, badge « Choisie par Karea » */}
        {isFemale && (
          <AdminUserLevel
            userId={userId}
            name={name}
            info={levelInfo}
            error={levelError}
            onChanged={async (message) => {
              flash(message)
              await load()
            }}
          />
        )}

        {/* Notation (femmes) : moyenne, badges, notes récentes (vraies notes des hommes, non modifiables) */}
        {isFemale && <AdminUserRatings userId={userId} />}

        {/* Message d'accueil (femmes) : texte envoyé aux nouveaux hommes, « Effacer » avec motif (messages_accueil_femmes.sql) */}
        {isFemale && <AdminUserWelcomeMessage userId={userId} onChanged={flash} />}

        {/* Parrainage (femmes) : sa marraine ou son parrain, ses filleules, ses bonus, « Rattacher un code oublié » (parrainage_admin.sql) */}
        {isFemale && (
          <AdminUserReferral
            userId={userId}
            name={name}
            onChanged={async (message) => {
              flash(message)
              await load()
            }}
          />
        )}

        {/* Parrainage (hommes) : son code, son parrain, les personnes invitées, « À revoir » (parrainage_hommes.sql) */}
        {p.gender === 'male' && (
          <AdminUserManReferral
            userId={userId}
            onChanged={async (message) => {
              flash(message)
              await load()
            }}
          />
        )}

        {/* Appels */}
        <Section title="Historique des appels" icon={PhoneCall} count={detail.calls.length}>
          {detail.calls.length === 0 ? (
            <Empty>Aucun appel.</Empty>
          ) : (
            <ul className="max-h-80 divide-y divide-white/[0.05] overflow-y-auto text-xs">
              {detail.calls.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${c.started_at ? 'bg-emerald-400' : 'bg-white/25'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      {c.is_caller ? 'Vers ' : 'De '}
                      <Link href={`/admin/users/${c.partner_id}`} className="font-semibold hover:underline">{c.partner_name || 'compte supprimé'}</Link>
                      <span className="text-white/40"> · {c.call_type === 'random' ? 'Hasard' : 'Direct'} · {CALL_STATUS_LABELS[c.status] ?? c.status}</span>
                    </p>
                    <p className="text-white/40">{formatDateTime(c.created_at)}</p>
                  </div>
                  <div className="shrink-0 text-end tabular-nums">
                    <p>{c.duration_seconds > 0 ? formatDuration(c.duration_seconds) : '—'}</p>
                    {Number(c.total_cost) > 0 && <p className="text-white/40">{formatNumber(c.total_cost)} t</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Crédits */}
        <Section title="Historique des crédits" icon={Coins} count={detail.transactions.length + adjustments.length}>
          {detail.transactions.length === 0 && adjustments.length === 0 ? (
            <Empty>Aucun mouvement de crédits.</Empty>
          ) : (
            <ul className="max-h-80 divide-y divide-white/[0.05] overflow-y-auto text-xs">
              {adjustments.map((a, i) => (
                <li key={`adj-${i}`} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Ajustement administrateur {a.details.wallet === 'earnings' ? '(gains)' : ''}</p>
                    <p className="truncate text-white/40">{formatDateTime(a.created_at)} · {a.reason}</p>
                  </div>
                  <span className={`shrink-0 font-bold tabular-nums ${a.details.amount >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {a.details.amount >= 0 ? '+' : ''}{formatNumber(a.details.amount)}
                  </span>
                </li>
              ))}
              {detail.transactions.map((t) => {
                // Crédit admin et bonus : le montant crédité est « amount » (payee_earnings y vaut 0)
                const selfCredit = t.type === 'admin_credit' || t.type === 'daily_bonus'
                const credit = !t.is_payer || selfCredit
                const value = selfCredit ? Number(t.amount) : t.is_payer && !credit ? -Number(t.amount) : Number(t.payee_earnings ?? t.amount)
                return (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{TRANSACTION_LABELS[t.type] ?? t.type}</p>
                      <p className="truncate text-white/40">{formatDateTime(t.created_at)}{t.description ? ` · ${t.description}` : ''}</p>
                    </div>
                    <span className={`shrink-0 font-bold tabular-nums ${value >= 0 ? 'text-emerald-300' : 'text-white/70'}`}>
                      {value >= 0 ? '+' : ''}{formatNumber(value)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      </div>

      {/* Journal de ce compte */}
      <Section title="Journal des actions sur ce compte" icon={ShieldCheck} count={detail.logs.length}>
        {detail.logs.length === 0 ? (
          <Empty>Aucune action d’administration.</Empty>
        ) : (
          <ul className="divide-y divide-white/[0.05] text-xs">
            {detail.logs.map((l, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <span className="font-semibold">{LOG_ACTION_LABELS[l.action] ?? l.action}</span>
                {l.reason && <span className="text-white/65">« {l.reason} »</span>}
                <span className="ms-auto text-white/40">{formatDateTime(l.created_at)} · {l.admin ?? 'admin'}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* ----- Fenêtres de confirmation ----- */}
      {dialog?.kind === 'warn' && (
        <ConfirmDialog
          title={`Avertir ${name}`}
          description="Le membre verra ce message à sa prochaine visite. Son compte reste actif."
          confirmLabel="Envoyer l’avertissement"
          tone="warning"
          reason="required"
          reasonPlaceholder="Message expliquant le problème (visible par le membre)"
          onConfirm={(reason) => setStatus('warn', reason, 'Avertissement envoyé.')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'suspend' && (
        <ConfirmDialog
          title={`Suspendre ${name}`}
          description={`Le membre ne pourra plus utiliser l’application ni appeler pendant ${isValidSuspensionDays(days) ? formatDays(days) : 'la durée choisie'}. Il verra le motif.`}
          confirmLabel="Suspendre"
          tone="warning"
          reason="required"
          reasonPlaceholder="Motif (visible par le membre)"
          valid={isValidSuspensionDays(days)}
          onConfirm={(reason) => setStatus('suspend', reason, `Compte suspendu pour ${formatDays(days)}.`)}
          onClose={() => setDialog(null)}
        >
          <DurationPicker days={days} onChange={setDays} />
        </ConfirmDialog>
      )}
      {dialog?.kind === 'ban' && (
        <ConfirmDialog
          title={`Bannir ${name} définitivement`}
          description="Le compte est bloqué pour toujours, ainsi que ses appareils et le numéro saisi : impossible de recréer un compte avec. Vous pourrez lever le bannissement plus tard si besoin."
          confirmLabel="Bannir définitivement"
          tone="danger"
          reason="required"
          reasonPlaceholder="Motif (visible par le membre)"
          onConfirm={(reason) => setStatus('ban', reason, 'Compte banni : compte, appareils et téléphone bloqués.')}
          onClose={() => setDialog(null)}
        >
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-white/60">Numéro de téléphone à bloquer (facultatif)</span>
              <input
                type="tel"
                inputMode="tel"
                value={banPhone}
                onChange={(e) => setBanPhone(e.target.value.slice(0, 25))}
                placeholder={detail.phone ?? 'ex. +225 07 00 00 00 00'}
                className={INPUT}
                data-testid="admin-ban-phone"
              />
              <span className="block text-[11px] text-white/40">Avec l’indicatif du pays. Il sera refusé dès que l’appli demandera un numéro (retraits…).</span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-white/75 cursor-pointer">
              <input
                type="checkbox"
                checked={banDevices}
                onChange={(e) => setBanDevices(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-red-500"
                data-testid="admin-ban-devices"
              />
              <span>
                Bloquer aussi ses appareils ({banableDevices}){' '}
                <span className="block text-white/40">Plus aucune connexion ni inscription depuis ces navigateurs. Les appareils utilisés par un admin ne sont jamais bloqués.</span>
              </span>
            </label>
          </div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'reactivate' && (
        <ConfirmDialog
          title={detail.account_status === 'banned' ? `Lever le bannissement de ${name}` : `Lever la suspension de ${name}`}
          description={
            detail.account_status === 'banned'
              ? 'Le compte retrouve immédiatement l’accès à l’application. Ses appareils et téléphones bloqués sont aussi débloqués.'
              : 'Le compte retrouve immédiatement l’accès à l’application et aux appels.'
          }
          confirmLabel={detail.account_status === 'banned' ? 'Lever le bannissement' : 'Lever la suspension'}
          reason="required"
          onConfirm={(reason) => setStatus('reactivate', reason, detail.account_status === 'banned' ? 'Bannissement levé.' : 'Suspension levée.')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'grant' && (
        <ConfirmDialog
          title={`Ajouter des tokens à ${name}`}
          description="Les tokens sont ajoutés au solde de tokens (pas aux gains). L’ajout passe par la fonction admin_grant_tokens et apparaît dans l’historique des crédits et le journal."
          confirmLabel={Number.isFinite(amountValue) && amountValue > 0 ? `Ajouter ${formatNumber(amountValue)} tokens` : 'Ajouter'}
          reason="required"
          valid={Number.isInteger(amountValue) && amountValue > 0 && amountValue <= 1000000}
          onConfirm={(reason) =>
            run(
              () => supabase.rpc('admin_adjust_credits', { p_user_id: userId, p_amount: amountValue, p_reason: reason, p_wallet: 'tokens' }),
              `${formatNumber(amountValue)} tokens ajoutés.`
            )
          }
          onClose={() => setDialog(null)}
        >
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-white/60">Nombre de tokens (solde actuel : {formatNumber(p.token_balance)})</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="ex. 100"
              className={INPUT}
              data-testid="admin-grant-amount"
            />
          </label>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Supprimer le compte de ${name}`}
          description="Suppression définitive et irréversible : compte, profil, photos, selfie, appels, messages et abonnements. Seule la trace dans le journal est conservée."
          confirmLabel="Supprimer définitivement"
          tone="danger"
          reason="required"
          confirmText="SUPPRIMER"
          onConfirm={async (reason) => {
            const { data, error: rpcError } = await supabase.rpc('admin_delete_user', { p_user_id: userId, p_reason: reason })
            if (rpcError) throw rpcError
            const failures = await removeStorageFiles(supabase, {
              'profile-photos': data?.profile_photos,
              avatars: data?.avatars,
              'verification-selfies': data?.selfies,
            })
            if (failures > 0) setError('Le compte est supprimé, mais certains fichiers n’ont pas pu être retirés du stockage.')
            setDialog(null)
            setState('deleted')
            router.refresh()
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'edit' && (
        <ConfirmDialog
          title="Modifier le profil"
          confirmLabel="Enregistrer"
          reason="optional"
          valid={editName.trim().length > 0 && editName.trim().length <= 40}
          onConfirm={(reason) =>
            run(() => supabase.rpc('admin_update_profile', { p_user_id: userId, p_first_name: editName, p_country: editCountry || null, p_reason: reason || null }), 'Profil modifié.')
          }
          onClose={() => setDialog(null)}
        >
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-white/60">Pseudo</span>
              <input value={editName} onChange={(e) => setEditName(e.target.value.slice(0, 40))} className={INPUT} data-testid="admin-edit-name" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-white/60">Pays</span>
              <select value={editCountry} onChange={(e) => setEditCountry(e.target.value)} className={INPUT} data-testid="admin-edit-country">
                <option value="" className="bg-[#120E1D]">Non renseigné</option>
                {[...new Set([editCountry, ...COUNTRY_CODES].filter(Boolean))].map((code) => (
                  <option key={code} value={code} className="bg-[#120E1D]">
                    {countryName(code)} ({code})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'credits' && (
        <ConfirmDialog
          title="Corriger un solde"
          description="Pour corriger une erreur : montant négatif pour retirer, positif pour ajouter. Le solde ne peut pas devenir négatif. Pour offrir des tokens, utilisez plutôt « Ajouter des tokens »."
          confirmLabel="Appliquer"
          reason="required"
          valid={Number.isFinite(amountValue) && amountValue !== 0}
          onConfirm={(reason) =>
            run(
              () => supabase.rpc('admin_adjust_credits', { p_user_id: userId, p_amount: amountValue, p_reason: reason, p_wallet: wallet }),
              `Crédits ${amountValue > 0 ? 'ajoutés' : 'retirés'}.`
            )
          }
          onClose={() => setDialog(null)}
        >
          <div className="space-y-3">
            {isFemale && (
              <div className="grid grid-cols-2 gap-2">
                {(['earnings', 'tokens'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWallet(w)}
                    aria-pressed={wallet === w}
                    className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${wallet === w ? 'border-[#FD6C5D] bg-[#FD6C5D]/15 text-white' : 'border-white/10 bg-white/[0.04] text-white/60'}`}
                  >
                    {w === 'earnings' ? `Gains (${formatNumber(p.earned_tokens)})` : `Tokens (${formatNumber(p.token_balance)})`}
                  </button>
                ))}
              </div>
            )}
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-white/60">
                Montant (solde actuel : {formatNumber(wallet === 'earnings' ? p.earned_tokens : p.token_balance)})
              </span>
              <input
                type="number"
                inputMode="numeric"
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="ex. 100 ou -50"
                className={INPUT}
                data-testid="admin-credits-amount"
              />
            </label>
          </div>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'removeAvatar' && (
        <ConfirmDialog
          title={avatarInGallery ? 'Retirer la photo de profil' : 'Refuser la photo de profil'}
          description={avatarInGallery ? 'La photo reste dans la galerie ; elle n’est simplement plus la photo de profil.' : 'La photo importée est supprimée définitivement. L’appli lui en redemandera une. Le refus est inscrit au journal.'}
          confirmLabel={avatarInGallery ? 'Retirer' : 'Refuser la photo'}
          tone="danger"
          reason={avatarInGallery ? 'optional' : 'required'}
          reasonPlaceholder={avatarInGallery ? undefined : 'Motif (ex. lingerie, nudité…)'}
          reasonSuggestions={avatarInGallery ? undefined : PHOTO_REFUSAL_REASONS}
          onConfirm={async (reason) => {
            if (avatarInGallery) {
              const { data, error: rpcError } = await supabase.rpc('admin_set_profile_photo', { p_user_id: userId, p_photo_id: null, p_public_url: null, p_reason: reason || null })
              if (rpcError) throw rpcError
              await removeStorageFiles(supabase, { avatars: data?.remove_avatar_paths })
              await run(async () => undefined, 'Photo de profil retirée.')
            } else {
              await refuseImportedAvatar(supabase, userId, reason)
              await run(async () => undefined, 'Photo refusée.')
            }
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'setAvatar' && (
        <ConfirmDialog
          title="Définir comme photo de profil"
          description="Cette photo deviendra la photo de profil visible par tous."
          confirmLabel="Définir"
          onConfirm={async () => {
            const { data, error: rpcError } = await supabase.rpc('admin_set_profile_photo', {
              p_user_id: userId,
              p_photo_id: dialog.photo.id,
              p_public_url: getGalleryPublicUrl(supabase, dialog.photo.storage_path),
              p_reason: null,
            })
            if (rpcError) throw rpcError
            await removeStorageFiles(supabase, { avatars: data?.remove_avatar_paths })
            await run(async () => undefined, 'Photo de profil mise à jour.')
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'removePhoto' && (
        <ConfirmDialog
          title="Refuser la photo"
          description="La photo est supprimée définitivement de la galerie. Si c’était la photo de profil, la plus ancienne photo restante la remplace. Le refus est inscrit au journal."
          confirmLabel="Refuser la photo"
          tone="danger"
          reason="required"
          reasonPlaceholder="Motif (ex. lingerie, nudité…)"
          reasonSuggestions={PHOTO_REFUSAL_REASONS}
          onConfirm={async (reason) => {
            await refuseGalleryPhoto(supabase, dialog.photo.id, reason)
            await run(async () => undefined, 'Photo refusée.')
          }}
          onClose={() => setDialog(null)}
        />
      )}

      <Toast message={toast} />
    </div>
  )
}
