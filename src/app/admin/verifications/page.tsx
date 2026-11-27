'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { BadgeCheck, CheckCircle2, ImageOff, Loader2, MapPin, RefreshCw, X, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import { fetchGalleryPhotos, isProfilePhoto, type GalleryPhoto } from '@/lib/photos/profilePhotos'
import { getSelfieSignedUrl } from '@/lib/verification'
import { subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { calculateAge } from '@/lib/utils/age'
import type { PendingVerification } from '@/types/database'

type Supabase = ReturnType<typeof createClient>

/** Page d'administration : validation des selfies des profils femmes en attente. */
export default function AdminVerificationsPage() {
  const { t } = useI18n()
  const supabase = useMemo(() => createClient(), [])
  const [items, setItems] = useState<PendingVerification[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_pending_verifications').then(({ data, error }) => {
        if (error) {
          console.error('[admin] Chargement impossible :', error.message)
          setLoadError(t('admin.loadError'))
        } else {
          setItems(data ?? [])
          setLoadError(null)
        }
        setIsLoading(false)
      }),
    [supabase, t]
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
    setToast(approved ? t('admin.approved') : t('admin.rejected'))
    setTimeout(() => setToast(null), 3500)
  }

  return (
    <div className="min-h-screen w-full bg-[#06050F] text-white">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#06050F]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-extrabold">
              <BadgeCheck className="h-5 w-5 text-sky-400" />
              {t('admin.title')}
            </h1>
            <p className="text-xs text-white/50">
              {t('admin.subtitle')} · {t('admin.pendingCount', { count: items.length })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsLoading(true)
                void load()
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-white/80 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t('admin.refresh')}</span>
            </button>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-5 py-6">
        {loadError && <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{loadError}</p>}

        {isLoading && items.length === 0 ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-white/50" />
          </div>
        ) : items.length === 0 && !loadError ? (
          <div className="py-20 text-center text-white/50">
            <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-400/70" />
            {t('admin.empty')}
          </div>
        ) : (
          items.map((item) => (
            <ReviewCard key={item.user_id} item={item} supabase={supabase} onReviewed={handleReviewed} />
          ))
        )}
      </main>

      {toast && (
        <div className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-sm rounded-2xl border border-white/10 bg-[#141020] px-4 py-3 text-center text-sm font-semibold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  )
}

function ReviewCard({
  item,
  supabase,
  onReviewed,
}: {
  item: PendingVerification
  supabase: Supabase
  onReviewed: (userId: string, approved: boolean) => void
}) {
  const { t, locale } = useI18n()
  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null)
  const [selfieFailed, setSelfieFailed] = useState(false)
  const [isRejecting, setIsRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
      setError(t('admin.reasonRequired'))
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
      console.error('[admin] Revue impossible :', rpcError.message)
      setError(t('admin.actionError'))
      return
    }
    onReviewed(item.user_id, approve)
  }

  const age = item.birthdate ? calculateAge(item.birthdate) : null
  const location = [item.city, item.country].filter(Boolean).join(', ')
  const submittedOn = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(item.submitted_at)
  )
  // La photo de profil fait en général partie de la galerie : on ne l'affiche qu'une fois, en premier
  const profilePhoto = photos.find((p) => isProfilePhoto(p, item.avatar_url))
  const allPhotos = [
    ...(profilePhoto
      ? [{ key: profilePhoto.id, thumb: profilePhoto.thumbUrl, full: profilePhoto.fullUrl }]
      : item.avatar_url
        ? [{ key: 'avatar', thumb: item.avatar_url, full: item.avatar_url }]
        : []),
    ...photos.filter((p) => p !== profilePhoto).map((p) => ({ key: p.id, thumb: p.thumbUrl, full: p.fullUrl })),
  ]

  return (
    <article className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">
            {item.first_name || '—'}
            {age !== null && age > 0 && <span className="ms-2 text-sm font-medium text-white/60">{t('admin.age', { age })}</span>}
          </h2>
          {location && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-white/50">
              <MapPin className="h-3.5 w-3.5" />
              {location}
            </p>
          )}
        </div>
        <p className="text-xs text-white/40">{t('admin.submittedOn', { date: submittedOn })}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/50 rtl:tracking-normal">{t('admin.profilePhotos')}</h3>
          {allPhotos.length === 0 ? (
            <div className="flex aspect-[3/4] items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-white/40">
              {t('admin.noPhotos')}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {allPhotos.map((photo) => (
                <a key={photo.key} href={photo.full} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl bg-white/5">
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire */}
                  <img src={photo.thumb} alt="" className="aspect-[3/4] w-full object-cover transition hover:scale-105" />
                </a>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/50 rtl:tracking-normal">{t('admin.selfie')}</h3>
          <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-2xl bg-black">
            {selfieUrl ? (
              <a href={selfieUrl} target="_blank" rel="noreferrer" className="h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire */}
                <img src={selfieUrl} alt={t('admin.selfie')} className="h-full w-full object-cover" />
              </a>
            ) : selfieFailed ? (
              <span className="flex flex-col items-center gap-2 text-sm text-white/40">
                <ImageOff className="h-8 w-8" />
                {t('admin.selfieUnavailable')}
              </span>
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-white/40" />
            )}
          </div>
        </section>
      </div>

      {error && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}

      {isRejecting ? (
        <div className="mt-4 space-y-3">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={3}
            autoFocus
            placeholder={t('admin.reasonPlaceholder')}
            className="w-full resize-none rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-white placeholder:text-white/35 focus:border-red-400/60 focus:outline-none"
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
              {t('admin.cancel')}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => review(false)}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-500 py-3 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
              {t('admin.confirmReject')}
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
            {t('admin.reject')}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => review(true)}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-bold text-white hover:bg-emerald-400 cursor-pointer disabled:opacity-60"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {t('admin.approve')}
          </button>
        </div>
      )}
    </article>
  )
}
