'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Bot, CheckCircle2, ImageOff, Loader2, MapPin, RefreshCw, UserCheck, X, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchGalleryPhotos, isProfilePhoto, type GalleryPhoto } from '@/lib/photos/profilePhotos'
import { getSelfieSignedUrl } from '@/lib/verification'
import { subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { calculateAge } from '@/lib/utils/age'
import { AUTO_RESULT_LABELS, DETECTED_GENDER_LABELS, adminErrorMessage, countryName, formatDateTime, formatPercent } from '@/lib/admin/format'
import type { AdminVerificationRow } from '@/types/database'
import { Badge, BTN_GHOST, CARD, EmptyState, ErrorBox, INPUT, PageHeader, Toast } from './ui'

type Supabase = ReturnType<typeof createClient>
type Tab = 'pending' | 'verified' | 'rejected'

/** Analyse « en cours » depuis plus longtemps que ça : le serveur s'est arrêté avant la fin */
const STALE_ANALYSIS_MS = 2 * 60 * 1000

const TABS: { key: Tab; label: string }[] = [
  { key: 'pending', label: 'En cours' },
  { key: 'verified', label: 'Validées' },
  { key: 'rejected', label: 'Refusées' },
]

/** Vérifications des profils femmes : photos de profil et selfie côte à côte, valider / refuser. */
export function AdminVerifications() {
  const supabase = useMemo(() => createClient(), [])
  const [tab, setTab] = useState<Tab>('pending')
  const [items, setItems] = useState<AdminVerificationRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // Heure du dernier chargement : repère une analyse automatique restée « en cours »
  const [loadedAt, setLoadedAt] = useState(0)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_verifications', { p_status: tab }).then(({ data, error }) => {
        if (error) setLoadError(adminErrorMessage(error))
        else {
          setItems(data ?? [])
          setLoadError(null)
          setLoadedAt(Date.now())
        }
        setIsLoading(false)
      }),
    [supabase, tab]
  )

  useEffect(() => {
    void load()
  }, [load])

  // Photo de profil modifiée par une candidate : mise à jour en direct, sans rechargement
  const userIdsKey = useMemo(() => items.map((item) => item.user_id).sort().join(','), [items])
  useEffect(() => {
    const updateAvatar = (userId: string, avatarUrl: string | null) =>
      setItems((prev) =>
        prev.some((item) => item.user_id === userId && item.avatar_url !== avatarUrl)
          ? prev.map((item) => (item.user_id === userId ? { ...item, avatar_url: avatarUrl } : item))
          : prev
      )
    const unsubscribe = subscribeAvatarChanges(updateAvatar)
    if (!userIdsKey) return unsubscribe

    const channel = supabase
      .channel('karea_admin_verification_profiles')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=in.(${userIdsKey})` },
        (payload) => {
          const row = payload.new as { id?: string; avatar_url?: string | null }
          if (row.id && 'avatar_url' in row) updateAvatar(row.id, row.avatar_url ?? null)
        }
      )
      .subscribe()
    return () => {
      unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [supabase, userIdsKey])

  const handleReviewed = (userId: string, approved: boolean) => {
    setItems((prev) => prev.filter((item) => item.user_id !== userId))
    const message = approved
      ? 'Profil validé : badge vérifié, elle peut maintenant recevoir des appels et gagner.'
      : 'Vérification refusée : elle verra le motif et pourra renvoyer un selfie.'
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
  }

  return (
    <div data-testid="admin-verifications">
      <PageHeader
        title="Vérifications"
        subtitle="Profils femmes uniquement, les plus anciens en premier. La vérification automatique (Face++) valide les selfies ressemblants et vous laisse les cas douteux : comparez la photo de profil et le selfie avant de décider."
        actions={
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => {
              setIsLoading(true)
              void load()
            }}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        }
      />

      <div className="mb-4 flex gap-1 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => {
              setIsLoading(true)
              setItems([])
              setTab(t.key)
            }}
            className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer ${tab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'}`}
          >
            {t.label}
            {tab === t.key && !isLoading && <span className="ms-1 text-white/45">({items.length})</span>}
          </button>
        ))}
      </div>

      <ErrorBox message={loadError} />

      {isLoading && items.length === 0 ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-white/50" />
        </div>
      ) : items.length === 0 && !loadError ? (
        <EmptyState>
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-400/70" />
          {tab === 'pending' ? 'Aucune vérification en cours.' : tab === 'verified' ? 'Aucun profil validé pour l’instant.' : 'Aucune vérification refusée.'}
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {items.map((item) => (
            <ReviewCard key={item.user_id} item={item} loadedAt={loadedAt} supabase={supabase} onReviewed={handleReviewed} />
          ))}
        </div>
      )}

      <Toast message={toast} />
    </div>
  )
}

function ReviewCard({
  item,
  loadedAt,
  supabase,
  onReviewed,
}: {
  item: AdminVerificationRow
  loadedAt: number
  supabase: Supabase
  onReviewed: (userId: string, approved: boolean) => void
}) {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null)
  const [selfieFailed, setSelfieFailed] = useState(false)
  const [isRejecting, setIsRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isPending = item.status === 'pending'

  // Galerie rechargée quand la photo de profil change (elle peut venir de la galerie)
  useEffect(() => {
    let cancelled = false
    fetchGalleryPhotos(supabase, item.user_id)
      .then((list) => !cancelled && setPhotos(list))
      .catch((err) => console.error('[admin] Galerie indisponible :', err))
    return () => {
      cancelled = true
    }
  }, [supabase, item.user_id, item.avatar_url])

  useEffect(() => {
    let cancelled = false
    getSelfieSignedUrl(supabase, item.selfie_path)
      .then((url) => !cancelled && setSelfieUrl(url))
      .catch(() => !cancelled && setSelfieFailed(true))
    return () => {
      cancelled = true
    }
  }, [supabase, item.selfie_path])

  const review = async (approve: boolean) => {
    const trimmed = reason.trim()
    if (!approve && !trimmed) {
      setError('Indiquez le motif du refus : la membre le verra.')
      return
    }
    setIsBusy(true)
    setError(null)
    const { error: rpcError } = await supabase.rpc('admin_review_verification', {
      p_user_id: item.user_id,
      p_approve: approve,
      p_reason: approve ? null : trimmed,
    })
    setIsBusy(false)
    if (rpcError) {
      setError(adminErrorMessage(rpcError))
      return
    }
    onReviewed(item.user_id, approve)
  }

  const age = item.birthdate ? calculateAge(item.birthdate) : null
  const location = [item.city, item.country ? countryName(item.country) : null].filter(Boolean).join(', ')
  // La photo de profil fait en général partie de la galerie : on ne l'affiche qu'une fois, en premier
  const profilePhoto = photos.find((p) => isProfilePhoto(p, item.avatar_url))
  const mainPhoto = profilePhoto
    ? { thumb: profilePhoto.fullUrl, full: profilePhoto.fullUrl }
    : item.avatar_url
      ? { thumb: item.avatar_url, full: item.avatar_url }
      : null
  const otherPhotos = photos.filter((p) => p !== profilePhoto).map((p) => ({ key: p.id, thumb: p.thumbUrl, full: p.fullUrl }))

  return (
    <article className={`${CARD} p-4 sm:p-5`} data-testid="admin-verification">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <Link href={`/admin/users/${item.user_id}`} className="text-base font-bold hover:underline">
            {item.first_name || '—'}
            {age !== null && age > 0 && <span className="ms-2 text-sm font-medium text-white/60">{age} ans</span>}
          </Link>
          {location && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-white/50">
              <MapPin className="h-3.5 w-3.5" />
              {location}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-white/40">
          {item.status === 'pending' && <Badge tone="amber">Vérification en cours</Badge>}
          {item.status === 'verified' && <Badge tone="sky">Validée{modeLabel(item.decision_mode)}{item.reviewed_at ? ` le ${formatDateTime(item.reviewed_at)}` : ''}</Badge>}
          {item.status === 'rejected' && <Badge tone="red">Refusée{modeLabel(item.decision_mode)}{item.reviewed_at ? ` le ${formatDateTime(item.reviewed_at)}` : ''}</Badge>}
          <span>Envoyé le {formatDateTime(item.submitted_at)}</span>
        </div>
      </div>

      {item.status === 'rejected' && item.rejection_reason && (
        <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">Motif du refus : {item.rejection_reason}</p>
      )}

      <AutoCheck item={item} loadedAt={loadedAt} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4" data-testid="admin-verification-compare">
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/50">Photo de profil</h3>
          {mainPhoto ? (
            <a href={mainPhoto.full} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl bg-white/5">
              {/* eslint-disable-next-line @next/next/no-img-element -- photo publique Storage */}
              <img src={mainPhoto.thumb} alt="Photo de profil" className="aspect-[3/4] w-full object-cover" />
            </a>
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-white/40">Aucune photo</div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/50">Selfie de vérification</h3>
          <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-2xl bg-black">
            {selfieUrl ? (
              <a href={selfieUrl} target="_blank" rel="noreferrer" className="h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire (bucket privé) */}
                <img src={selfieUrl} alt="Selfie de vérification" className="h-full w-full object-cover" />
              </a>
            ) : selfieFailed ? (
              <span className="flex flex-col items-center gap-2 text-sm text-white/40">
                <ImageOff className="h-8 w-8" />
                Selfie indisponible
              </span>
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-white/40" />
            )}
          </div>
        </section>
      </div>

      {otherPhotos.length > 0 && (
        <section className="mt-3">
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/40">Autres photos ({otherPhotos.length})</h3>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
            {otherPhotos.map((photo) => (
              <a key={photo.key} href={photo.full} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element -- photo publique Storage */}
                <img src={photo.thumb} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover transition hover:scale-105" />
              </a>
            ))}
          </div>
        </section>
      )}

      <ErrorBox message={error} />

      {isPending &&
        (isRejecting ? (
          <div className="mt-4 space-y-3">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              autoFocus
              placeholder="Motif du refus (visible par la membre)"
              className={`${INPUT} resize-none`}
            />
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setIsRejecting(false)
                  setReason('')
                  setError(null)
                }}
                className="flex-1 rounded-2xl border border-white/15 bg-white/[0.04] py-3 text-sm font-semibold text-white/80 cursor-pointer disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => review(false)}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-500 py-3 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                Confirmer le refus
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setIsRejecting(true)}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 py-3 text-sm font-bold text-red-300 hover:bg-red-500/20 cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" />
              Refuser
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => review(true)}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-bold text-white hover:bg-emerald-400 cursor-pointer disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Valider
            </button>
          </div>
        ))}
    </article>
  )
}

const modeLabel = (mode: AdminVerificationRow['decision_mode']) =>
  mode === 'auto' ? ' automatiquement' : mode === 'manual' ? ' manuellement' : ''

/** Résultat de la vérification automatique : score, seuil, décision, date et dernières tentatives. */
function AutoCheck({ item, loadedAt }: { item: AdminVerificationRow; loadedAt: number }) {
  // Colonnes absentes : le fichier SQL de la vérification automatique n'est pas encore exécuté
  if (item.auto_result === undefined && item.decision_mode === undefined) return null

  const stale =
    item.auto_result === 'running' && item.auto_checked_at !== null && item.auto_checked_at !== undefined
      ? loadedAt - new Date(item.auto_checked_at).getTime() > STALE_ANALYSIS_MS
      : false
  const genderFlagged = item.auto_result === 'gender_male' || item.auto_result === 'gender_uncertain'
  const hasGender = (item.gender_value ?? null) !== null || (item.gender_confidence ?? null) !== null
  // Face++ ne donne pas de pourcentage pour le genre (Amazon oui) : on ne l'affiche que s'il existe
  const hasGenderConfidence = (item.gender_confidence ?? null) !== null
  const result = item.auto_result
    ? stale
      ? 'Analyse interrompue : à vérifier manuellement'
      : `${AUTO_RESULT_LABELS[item.auto_result] ?? item.auto_result}${genderFlagged && hasGenderConfidence ? ` (${formatPercent(item.gender_confidence)})` : ''}`
    : 'Aucune analyse automatique pour ce selfie'
  const hasScore = item.similarity !== null && item.similarity !== undefined
  const passes = hasScore && item.auto_threshold !== null && item.auto_threshold !== undefined && Number(item.similarity) >= Number(item.auto_threshold)
  const decision =
    item.decision_mode === 'auto'
      ? { icon: Bot, text: 'Décision automatique', tone: 'sky' as const }
      : item.decision_mode === 'manual'
        ? { icon: UserCheck, text: 'Décision manuelle', tone: 'neutral' as const }
        : item.status === 'pending'
          ? { icon: UserCheck, text: 'En attente de votre décision', tone: 'amber' as const }
          : null
  const attempts = item.recent_attempts ?? []

  return (
    <section
      className="mb-4 space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-xs"
      data-testid="admin-verification-auto"
      data-mode={item.decision_mode ?? ''}
      data-result={item.auto_result ?? ''}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold uppercase tracking-wider text-white/45">Vérification automatique</span>
        {decision && (
          <Badge tone={decision.tone}>
            <decision.icon className="h-3 w-3" />
            {decision.text}
          </Badge>
        )}
      </div>
      <p className="text-white/80">{result}</p>
      {(item.auto_result === 'service_error' || item.auto_result === 'no_profile_photo') && attempts[0]?.error && (
        <p className="break-all text-red-300/80" data-testid="admin-verification-error">
          Détail : {attempts[0].error}
        </p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-white/55">
        <span data-testid="admin-verification-score">
          Ressemblance :{' '}
          <b className={hasScore ? (passes ? 'text-emerald-300' : 'text-amber-300') : 'text-white/60'}>{formatPercent(item.similarity)}</b>
          {item.auto_threshold !== null && item.auto_threshold !== undefined && <> (seuil {formatPercent(item.auto_threshold)})</>}
        </span>
        {hasGender && (
          <span data-testid="admin-verification-gender">
            Genre détecté :{' '}
            <b className={genderFlagged ? 'text-amber-300' : 'text-emerald-300'}>
              {item.gender_value ? (DETECTED_GENDER_LABELS[item.gender_value] ?? item.gender_value) : ''}
              {hasGenderConfidence && `${item.gender_value ? ' ' : ''}${formatPercent(item.gender_confidence)}`}
            </b>
            {item.gender_threshold !== null && item.gender_threshold !== undefined && <> (seuil {formatPercent(item.gender_threshold)})</>}
          </span>
        )}
        {item.auto_checked_at && <span>Analysé le {formatDateTime(item.auto_checked_at)}</span>}
        {item.attempts_24h !== undefined && (
          <span>
            Tentatives sur 24 h : {item.attempts_24h}
            {item.max_attempts ? ` / ${item.max_attempts}` : ''}
          </span>
        )}
      </div>
      {attempts.length > 0 && (
        <details className="text-white/55">
          <summary className="cursor-pointer select-none text-white/45 hover:text-white/70">Dernières analyses ({attempts.length})</summary>
          <ul className="mt-1.5 space-y-1">
            {attempts.map((attempt) => (
              <li key={attempt.created_at} className="flex flex-wrap gap-x-2">
                <span className="text-white/40">{formatDateTime(attempt.created_at)}</span>
                <span>{AUTO_RESULT_LABELS[attempt.outcome] ?? attempt.outcome}</span>
                {attempt.similarity !== undefined && <span>· {formatPercent(attempt.similarity)}</span>}
                {attempt.gender !== undefined && (
                  <span>
                    · {DETECTED_GENDER_LABELS[attempt.gender] ?? attempt.gender}
                    {attempt.gender_confidence !== null && attempt.gender_confidence !== undefined && ` ${formatPercent(attempt.gender_confidence)}`}
                  </span>
                )}
                {attempt.error && <span className="break-all text-red-300/80">· {attempt.error}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
