'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, ImagePlus, Images, Loader2, MoreVertical, RefreshCw, Star, Trash2, UserRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import {
  addGalleryPhoto,
  deleteGalleryPhoto,
  ensureDefaultProfilePhoto,
  fetchAvatarUrl,
  fetchGalleryPhotos,
  flushPhotoCleanup,
  isProfilePhoto,
  replaceGalleryPhoto,
  setProfilePhoto,
  toFriendlyPhotoError,
  toGalleryPhoto,
  type GalleryPhoto,
} from '@/lib/photos/profilePhotos'
import { GALLERY_MAX_PHOTOS, PHOTO_ACCEPT_ATTR } from '@/lib/photos/imageProcessing'
import { PhotoLightbox } from './PhotoLightbox'
import { PhotoRulesReminder } from './PhotoRulesReminder'

interface ProfileGalleryProps {
  /** Propriétaire de la galerie affichée */
  userId: string
  /** true = c'est ma galerie (ajout / remplacement / suppression / choix de la photo de profil) */
  editable?: boolean
  /** Titre de la section */
  title?: string
  /** Photo de profil actuelle (`profiles.avatar_url`) : affichée en premier */
  avatarUrl?: string | null
  /** Appelé quand la photo de profil change (choix, première photo, suppression, remplacement) */
  onAvatarChange?: (avatarUrl: string | null) => void
  /** Appelé après un ajout, un remplacement ou une suppression de photo */
  onPhotosChange?: () => void
}

interface PendingUpload {
  key: string
  previewUrl: string
}

/** Photo de profil de repli après suppression : la plus ancienne restante (même règle que la base). */
const oldestPhoto = (list: GalleryPhoto[]) =>
  [...list].sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt))[0]

/**
 * Galerie de photos d'un profil.
 * - Mode lecture : visible par tous les membres connectés.
 * - Mode édition : ajouter (aperçu immédiat), remplacer, supprimer (15 photos maximum)
 *   et choisir la photo de profil. La première photo ajoutée devient la photo de profil.
 */
export function ProfileGallery({
  userId,
  editable = false,
  title,
  avatarUrl,
  onAvatarChange,
  onPhotosChange,
}: ProfileGalleryProps) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()

  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [uploads, setUploads] = useState<PendingUpload[]>([])
  const [replacingId, setReplacingId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyMessage, setBusyMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [menuPhotoId, setMenuPhotoId] = useState<string | null>(null)
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)

  const addInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const replaceTargetRef = useRef<string | null>(null)
  // Aperçus locaux (URL.createObjectURL) libérés à la fermeture de la page
  const previewUrlsRef = useRef<Set<string>>(new Set())
  // Dernières valeurs des props, pour les traitements asynchrones
  const avatarUrlRef = useRef(avatarUrl)
  const onAvatarChangeRef = useRef(onAvatarChange)
  useEffect(() => {
    avatarUrlRef.current = avatarUrl
    onAvatarChangeRef.current = onAvatarChange
  })

  const createPreview = (file: Blob) => {
    const url = URL.createObjectURL(file)
    previewUrlsRef.current.add(url)
    return url
  }
  const releasePreview = (url: string) => {
    URL.revokeObjectURL(url)
    previewUrlsRef.current.delete(url)
  }

  useEffect(() => {
    const previews = previewUrlsRef.current
    return () => previews.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const loadPhotos = useCallback(async () => {
    try {
      const list = await fetchGalleryPhotos(supabase, userId)
      setPhotos(list)
      setLoadError(null)
    } catch (err) {
      setLoadError(toFriendlyPhotoError(err))
    } finally {
      setIsLoading(false)
    }
  }, [supabase, userId])

  useEffect(() => {
    let cancelled = false
    fetchGalleryPhotos(supabase, userId)
      .then((list) => {
        if (cancelled) return
        setPhotos(list)
        setLoadError(null)
      })
      .catch((err) => {
        console.error('[ProfileGallery] Échec chargement photos:', err)
        if (!cancelled) setLoadError(toFriendlyPhotoError(err))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    // Nettoyage silencieux des anciens fichiers de l'utilisateur (sa propre galerie)
    if (editable) void flushPhotoCleanup(supabase)

    return () => {
      cancelled = true
    }
  }, [supabase, userId, editable])

  // La photo de profil est toujours affichée en premier
  const orderedPhotos = useMemo(() => {
    const index = photos.findIndex((p) => isProfilePhoto(p, avatarUrl))
    return index <= 0 ? photos : [photos[index], ...photos.slice(0, index), ...photos.slice(index + 1)]
  }, [photos, avatarUrl])

  const isBusy = busyMessage !== null
  const isFull = photos.length + uploads.length >= GALLERY_MAX_PHOTOS
  const showAddTile = editable && !isFull

  const flashNotice = (message: string) => {
    setNotice(message)
    setTimeout(() => setNotice((current) => (current === message ? null : current)), 2500)
  }

  const handleAddFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setActionError(null)

    const remaining = GALLERY_MAX_PHOTOS - photos.length - uploads.length
    const files = Array.from(fileList).slice(0, Math.max(remaining, 0))
    if (files.length === 0) {
      setActionError(`Limite atteinte : ${GALLERY_MAX_PHOTOS} photos maximum.`)
      return
    }

    // Aperçu immédiat de chaque photo pendant son envoi
    const pending = files.map((file) => ({ key: crypto.randomUUID(), file, previewUrl: createPreview(file) }))
    setUploads((prev) => [...pending.map(({ key, previewUrl }) => ({ key, previewUrl })), ...prev])

    // Par défaut, la première photo ajoutée à une galerie vide devient la photo de profil
    let needsDefaultAvatar = !avatarUrlRef.current && photos.length === 0
    let lastError: unknown = null

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i]
      setBusyMessage(pending.length > 1 ? `Envoi de la photo ${i + 1} / ${pending.length}…` : 'Envoi de la photo…')
      try {
        const row = await addGalleryPhoto(supabase, item.file)
        // Affichage sans rechargement : l'aperçu local sert de miniature
        const photo = { ...toGalleryPhoto(supabase, row), thumbUrl: item.previewUrl }
        setPhotos((prev) => [photo, ...prev.filter((p) => p.id !== photo.id)])

        // Première photo ajoutée : elle devient la photo de profil
        if (needsDefaultAvatar) {
          needsDefaultAvatar = false
          const url = await ensureDefaultProfilePhoto(supabase, userId, photo).catch(() => null)
          if (url) onAvatarChangeRef.current?.(url)
        }
      } catch (err) {
        lastError = err
        releasePreview(item.previewUrl)
      } finally {
        setUploads((prev) => prev.filter((u) => u.key !== item.key))
      }
    }

    setBusyMessage(null)
    if (lastError) {
      setActionError(toFriendlyPhotoError(lastError))
    } else if (fileList.length > files.length) {
      setActionError(`Seules ${files.length} photo(s) ont été ajoutées : limite de ${GALLERY_MAX_PHOTOS} atteinte.`)
    }
    onPhotosChange?.()
  }

  const handleReplaceFile = async (file: File | undefined) => {
    const photoId = replaceTargetRef.current
    replaceTargetRef.current = null
    const previous = photos.find((p) => p.id === photoId)
    if (!file || !photoId || !previous) return
    setActionError(null)

    const wasProfilePhoto = isProfilePhoto(previous, avatarUrlRef.current)
    const previewUrl = createPreview(file)
    setReplacingId(photoId)
    setPhotos((prev) => prev.map((p) => (p.id === photoId ? { ...p, thumbUrl: previewUrl } : p)))

    try {
      setBusyMessage('Remplacement de la photo…')
      const row = await replaceGalleryPhoto(supabase, photoId, file)
      const updated = { ...toGalleryPhoto(supabase, row), thumbUrl: previewUrl }
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? updated : p)))
      // La base fait suivre la photo de profil vers le nouveau fichier
      if (wasProfilePhoto) {
        onAvatarChangeRef.current?.(await fetchAvatarUrl(supabase, userId).catch(() => updated.fullUrl))
      }
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
      releasePreview(previewUrl)
      setPhotos((prev) => prev.map((p) => (p.id === photoId ? previous : p)))
    } finally {
      setBusyMessage(null)
      setReplacingId(null)
    }
  }

  const handleDelete = async (photoId: string) => {
    setMenuPhotoId(null)
    if (!window.confirm('Supprimer définitivement cette photo ?')) return
    setActionError(null)

    const target = photos.find((p) => p.id === photoId)
    const wasProfilePhoto = target ? isProfilePhoto(target, avatarUrlRef.current) : false

    try {
      setBusyMessage('Suppression…')
      await deleteGalleryPhoto(supabase, photoId)
      const remaining = photos.filter((p) => p.id !== photoId)
      setPhotos((prev) => prev.filter((p) => p.id !== photoId))
      // La base désigne une nouvelle photo de profil (la plus ancienne restante)
      if (wasProfilePhoto) {
        const fallback = oldestPhoto(remaining)?.fullUrl ?? null
        onAvatarChangeRef.current?.(await fetchAvatarUrl(supabase, userId).catch(() => fallback))
      }
      onPhotosChange?.()
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
      await loadPhotos()
    } finally {
      setBusyMessage(null)
    }
  }

  const handleSetProfilePhoto = async (photo: GalleryPhoto) => {
    setMenuPhotoId(null)
    setActionError(null)
    try {
      setBusyMessage(t('photos.setAsProfile'))
      const url = await setProfilePhoto(supabase, userId, photo, avatarUrlRef.current)
      onAvatarChangeRef.current?.(url)
      flashNotice(t('photos.profileUpdated'))
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
    } finally {
      setBusyMessage(null)
    }
  }

  const startReplace = (photoId: string) => {
    setMenuPhotoId(null)
    replaceTargetRef.current = photoId
    replaceInputRef.current?.click()
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] flex items-center gap-1.5">
          <Images className="w-3.5 h-3.5 text-[var(--app-primary)]" />
          <span>{title ?? (editable ? 'Ma galerie' : 'Galerie')}</span>
        </h3>
        {editable && (
          <span className="text-[11px] font-semibold text-[var(--app-text-muted)]">
            {photos.length} / {GALLERY_MAX_PHOTOS}
          </span>
        )}
      </div>

      {editable && (
        <>
          <PhotoRulesReminder />
          <input
            ref={addInputRef}
            type="file"
            accept={PHOTO_ACCEPT_ATTR}
            multiple
            className="hidden"
            onChange={(e) => {
              void handleAddFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept={PHOTO_ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              void handleReplaceFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </>
      )}

      {busyMessage && (
        <div className="flex items-center gap-2 text-xs text-[var(--app-text-secondary)] bg-[var(--app-surface-subtle)] border border-[var(--app-border)] rounded-2xl px-3 py-2">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--app-primary)]" />
          <span>{busyMessage}</span>
        </div>
      )}

      {notice && !busyMessage && (
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl px-3 py-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {actionError && (
        <div className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-2xl px-3 py-2">
          {actionError}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="aspect-square rounded-2xl bg-[var(--app-surface-subtle)] animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <div className="bg-[var(--app-surface-subtle)] border border-[var(--app-border)] rounded-2xl p-4 flex flex-col gap-2">
          <p className="text-xs font-semibold text-[var(--app-text-secondary)]">
            Impossible de charger la galerie
          </p>
          <p className="text-[11px] text-[var(--app-text-muted)]">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true)
              void loadPhotos()
            }}
            className="self-start text-xs text-[var(--app-primary)] font-bold cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      ) : editable && photos.length === 0 && uploads.length === 0 ? (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => addInputRef.current?.click()}
          className="w-full py-7 rounded-2xl border-2 border-dashed border-[var(--app-primary)]/40 hover:border-[var(--app-primary)] bg-[var(--app-primary-subtle)] hover:bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Ajouter des photos à votre galerie"
        >
          <ImagePlus className="w-7 h-7" />
          <span className="text-sm font-bold">Ajouter des photos</span>
          <span className="text-[11px] text-[var(--app-text-muted)] font-medium">
            Jusqu’à {GALLERY_MAX_PHOTOS} photos · visibles par tous les membres
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {showAddTile && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => addInputRef.current?.click()}
              className="aspect-square rounded-2xl border-2 border-dashed border-[var(--app-border)] hover:border-[var(--app-primary)] text-[var(--app-text-muted)] hover:text-[var(--app-primary)] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Ajouter des photos"
            >
              <ImagePlus className="w-6 h-6" />
              <span className="text-[10px] font-bold">Ajouter</span>
            </button>
          )}

          {/* Photos en cours d'envoi : aperçu immédiat */}
          {uploads.map((upload) => (
            <div
              key={upload.key}
              className="relative aspect-square rounded-2xl overflow-hidden bg-[var(--app-surface-subtle)]"
              aria-label={t('photos.uploading')}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) */}
              <img src={upload.previewUrl} alt="" className="w-full h-full object-cover" />
              <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-white" />
              </span>
            </div>
          ))}

          {orderedPhotos.map((photo, index) => {
            const isCurrentProfile = editable && isProfilePhoto(photo, avatarUrl)
            // Menu ancré à gauche sur la première colonne pour rester dans l'écran
            const column = ((showAddTile ? 1 : 0) + uploads.length + index) % 3
            return (
              <div
                key={photo.id}
                className={`relative aspect-square rounded-2xl overflow-hidden bg-[var(--app-surface-subtle)] group ${
                  isCurrentProfile ? 'ring-2 ring-[var(--app-primary)] ring-offset-2 ring-offset-[var(--app-bg)]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => setViewerIndex(index)}
                  className="w-full h-full cursor-zoom-in"
                  aria-label={`Agrandir la photo ${index + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL publique Storage ou aperçu local */}
                  <img
                    src={photo.thumbUrl}
                    alt={`Photo ${index + 1}`}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform group-hover:scale-105"
                  />
                </button>

                {replacingId === photo.id && (
                  <span className="absolute inset-0 bg-black/45 flex items-center justify-center pointer-events-none">
                    <Loader2 className="w-6 h-6 animate-spin text-white" />
                  </span>
                )}

                {isCurrentProfile && (
                  <span className="absolute bottom-1.5 left-1.5 right-1.5 inline-flex items-center justify-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-sm pointer-events-none">
                    <Star className="w-2.5 h-2.5 shrink-0 fill-amber-300 text-amber-300" />
                    <span className="truncate">{t('photos.profileBadge')}</span>
                  </span>
                )}

                {editable && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setMenuPhotoId(menuPhotoId === photo.id ? null : photo.id)}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer disabled:opacity-50"
                      aria-label="Options de la photo"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>

                    {menuPhotoId === photo.id && (
                      <div
                        className={`absolute top-10 ${column === 0 ? 'left-1.5' : 'right-1.5'} z-10 w-48 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl overflow-hidden text-xs`}
                      >
                        {!isCurrentProfile && (
                          <button
                            type="button"
                            onClick={() => void handleSetProfilePhoto(photo)}
                            className="w-full px-3 py-2 flex items-center gap-2 text-start leading-tight hover:bg-[var(--app-surface-subtle)] text-[var(--app-text-primary)] font-semibold cursor-pointer"
                          >
                            <UserRound className="w-3.5 h-3.5 shrink-0 text-[var(--app-primary)]" />
                            {t('photos.setAsProfile')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startReplace(photo.id)}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-[var(--app-surface-subtle)] text-[var(--app-text-primary)] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Remplacer
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(photo.id)}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-red-950/40 text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Supprimer
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )
          })}

          {!editable && photos.length === 0 && (
            <p className="col-span-3 text-xs text-[var(--app-text-muted)] bg-[var(--app-surface-subtle)] border border-[var(--app-border)] rounded-2xl p-3 text-center">
              Aucune photo dans la galerie pour le moment.
            </p>
          )}
        </div>
      )}

      {editable && !isLoading && !loadError && (
        <div className="space-y-1 px-1">
          <p className="text-[11px] text-[var(--app-text-secondary)] flex items-start gap-1.5">
            <Star className="w-3 h-3 mt-0.5 shrink-0 fill-amber-300 text-amber-300" />
            <span>{t('photos.profileHint')}</span>
          </p>
          <p className="text-[10px] text-[var(--app-text-muted)]">
            JPEG, PNG ou WebP · 5 Mo maximum par photo · visibles par tous les membres Karea.
          </p>
        </div>
      )}

      <PhotoLightbox
        photos={orderedPhotos}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onIndexChange={setViewerIndex}
      />
    </section>
  )
}
