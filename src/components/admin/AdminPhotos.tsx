'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Ban, Loader2, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getGalleryPublicUrl } from '@/lib/photos/profilePhotos'
import { adminErrorMessage, formatDateTime } from '@/lib/admin/format'
import { PHOTO_REFUSAL_REASONS, isProfilePhotoPath, refuseGalleryPhoto, refuseImportedAvatar } from '@/lib/admin/photos'
import type { AdminRecentPhoto } from '@/types/database'
import { Badge, BTN_GHOST, CARD, ConfirmDialog, EmptyState, ErrorBox, GenderBadge, PageHeader, Toast } from './ui'

/** Nombre de photos chargées à chaque fois (« Voir plus » charge les suivantes) */
const PAGE_SIZE = 60

const photoKey = (photo: AdminRecentPhoto) => (photo.photo_id ? `g:${photo.photo_id}` : `a:${photo.user_id}:${photo.storage_path}`)

/** Admin › Photos : les photos les plus récentes de tous les membres, avec « Refuser la photo ». */
export function AdminPhotos() {
  const supabase = useMemo(() => createClient(), [])
  const [photos, setPhotos] = useState<AdminRecentPhoto[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refusing, setRefusing] = useState<AdminRecentPhoto | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    []
  )

  const fetchPage = useCallback(
    async (before: string | null) => {
      const { data, error } = await supabase.rpc('admin_list_recent_photos', { p_limit: PAGE_SIZE, p_before: before })
      if (error) throw error
      return data ?? []
    },
    [supabase]
  )

  // Première page (au chargement et avec « Actualiser »)
  const load = useCallback(
    () =>
      fetchPage(null).then(
        (page) => {
          setPhotos(page)
          setHasMore(page.length === PAGE_SIZE)
          setLoadError(null)
          setIsLoading(false)
        },
        (err) => {
          setLoadError(adminErrorMessage(err))
          setIsLoading(false)
        }
      ),
    [fetchPage]
  )

  useEffect(() => {
    void load()
  }, [load])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const loadMore = async () => {
    const last = photos[photos.length - 1]
    if (!last) return
    setIsLoadingMore(true)
    try {
      const page = await fetchPage(last.uploaded_at)
      setPhotos((prev) => {
        const seen = new Set(prev.map(photoKey))
        return [...prev, ...page.filter((photo) => !seen.has(photoKey(photo)))]
      })
      setHasMore(page.length === PAGE_SIZE)
    } catch (err) {
      setLoadError(adminErrorMessage(err))
    } finally {
      setIsLoadingMore(false)
    }
  }

  const imageOf = (photo: AdminRecentPhoto) =>
    photo.source === 'gallery'
      ? { thumb: getGalleryPublicUrl(supabase, photo.thumb_path ?? photo.storage_path), full: getGalleryPublicUrl(supabase, photo.storage_path) }
      : { thumb: photo.avatar_url ?? '', full: photo.avatar_url ?? '' }

  const isProfile = (photo: AdminRecentPhoto) => photo.source === 'avatar' || isProfilePhotoPath(photo.avatar_url, photo.storage_path)

  const refuse = async (photo: AdminRecentPhoto, reason: string) => {
    if (photo.source === 'gallery' && photo.photo_id) {
      await refuseGalleryPhoto(supabase, photo.photo_id, reason)
    } else {
      // La personne a peut-être changé de photo depuis l'affichage : ne jamais refuser la nouvelle
      const { data, error } = await supabase.from('profiles').select('avatar_url').eq('id', photo.user_id).maybeSingle()
      if (error) throw error
      if (!data?.avatar_url || !data.avatar_url.split('?')[0].endsWith(`/avatars/${photo.storage_path}`)) {
        setPhotos((prev) => prev.filter((p) => photoKey(p) !== photoKey(photo)))
        setRefusing(null)
        showToast('Cette photo a déjà été changée ou retirée.')
        return
      }
      await refuseImportedAvatar(supabase, photo.user_id, reason)
    }
    setPhotos((prev) => prev.filter((p) => photoKey(p) !== photoKey(photo)))
    setRefusing(null)
    showToast('Photo refusée.')
    // Une autre photo a pu devenir sa photo de profil : mettre à jour l'étiquette « Profil » de ses autres photos
    if (isProfile(photo)) {
      void supabase
        .from('profiles')
        .select('avatar_url')
        .eq('id', photo.user_id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) return
          const avatarUrl = data?.avatar_url ?? null
          setPhotos((prev) => prev.map((p) => (p.user_id === photo.user_id ? { ...p, avatar_url: avatarUrl } : p)))
        })
    }
  }

  return (
    <div>
      <PageHeader
        title="Photos"
        subtitle="Les photos les plus récentes de tous les membres. Refusez celles qui ne respectent pas les règles : pas de lingerie, pas de nudité."
        actions={
          <button type="button" onClick={refresh} disabled={isLoading} className={`${BTN_GHOST} min-h-11`} data-testid="admin-photos-refresh">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        }
      />

      <ErrorBox message={loadError} />

      {isLoading && photos.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-white/50" />
        </div>
      ) : photos.length === 0 && !loadError ? (
        <EmptyState>Aucune photo pour l’instant.</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="admin-photos-grid">
          {photos.map((photo) => {
            const { thumb, full } = imageOf(photo)
            return (
              <article key={photoKey(photo)} className={`${CARD} flex flex-col overflow-hidden`} data-testid="admin-recent-photo">
                <a href={full} target="_blank" rel="noreferrer" className="relative block bg-white/5" aria-label="Voir la photo en grand">
                  {/* eslint-disable-next-line @next/next/no-img-element -- photo publique Storage */}
                  <img src={thumb} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                  {isProfile(photo) && (
                    <span className="absolute start-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white" data-testid="admin-recent-photo-profile">
                      Profil
                    </span>
                  )}
                </a>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Link href={`/admin/users/${photo.user_id}`} className="truncate text-sm font-bold text-white hover:underline" data-testid="admin-recent-photo-name">
                      {photo.first_name || 'Sans prénom'}
                    </Link>
                    <GenderBadge gender={photo.gender} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/45">
                    <span data-testid="admin-recent-photo-date">{formatDateTime(photo.uploaded_at)}</span>
                    {photo.gender === 'female' && !photo.is_verified && <Badge tone="amber">Non vérifiée</Badge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRefusing(photo)}
                    className="mt-auto flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-red-500 px-2 text-sm font-bold text-white hover:bg-red-600 cursor-pointer"
                    data-testid="admin-photo-refuse"
                  >
                    <Ban className="hidden h-4 w-4 shrink-0 min-[380px]:block" />
                    Refuser la photo
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {hasMore && (
        <div className="mt-5 flex justify-center">
          <button type="button" onClick={() => void loadMore()} disabled={isLoadingMore} className={`${BTN_GHOST} min-h-11 px-6`} data-testid="admin-photos-more">
            {isLoadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
            Voir plus
          </button>
        </div>
      )}

      {refusing && (
        <ConfirmDialog
          title="Refuser la photo"
          description={
            <div className="flex gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- aperçu de la photo refusée */}
              <img src={imageOf(refusing).thumb} alt="" className="h-24 w-[72px] shrink-0 rounded-xl object-cover" />
              <p>
                La photo de <strong className="text-white">{refusing.first_name || 'ce membre'}</strong> est supprimée définitivement. Le refus est inscrit au journal.
                {isProfile(refusing) &&
                  (refusing.source === 'avatar'
                    ? ' C’était sa photo de profil : l’appli lui en redemandera une.'
                    : ' C’était sa photo de profil : la plus ancienne photo restante de sa galerie la remplace, s’il en reste une.')}
              </p>
            </div>
          }
          confirmLabel="Refuser la photo"
          tone="danger"
          reason="required"
          reasonPlaceholder="Motif (ex. lingerie, nudité…)"
          reasonSuggestions={PHOTO_REFUSAL_REASONS}
          onConfirm={(reason) => refuse(refusing, reason)}
          onClose={() => setRefusing(null)}
        />
      )}

      <Toast message={toast} />
    </div>
  )
}
