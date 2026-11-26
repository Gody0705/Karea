'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Images, Loader2, MoreVertical, RefreshCw, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  addGalleryPhoto,
  deleteGalleryPhoto,
  fetchGalleryPhotos,
  flushPhotoCleanup,
  replaceGalleryPhoto,
  toFriendlyPhotoError,
  type GalleryPhoto,
} from '@/lib/photos/profilePhotos'
import { GALLERY_MAX_PHOTOS, PHOTO_ACCEPT_ATTR } from '@/lib/photos/imageProcessing'
import { PhotoLightbox } from './PhotoLightbox'

interface ProfileGalleryProps {
  /** Propriétaire de la galerie affichée */
  userId: string
  /** true = c'est ma galerie (ajout / remplacement / suppression) */
  editable?: boolean
  /** Titre de la section */
  title?: string
}

/**
 * Galerie de photos d'un profil.
 * - Mode lecture : visible par tous les membres connectés.
 * - Mode édition : ajouter, remplacer, supprimer (15 photos maximum).
 */
export function ProfileGallery({ userId, editable = false, title }: ProfileGalleryProps) {
  const supabase = useMemo(() => createClient(), [])

  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyMessage, setBusyMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [menuPhotoId, setMenuPhotoId] = useState<string | null>(null)
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)

  const addInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const replaceTargetRef = useRef<string | null>(null)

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
        if (!cancelled) {
          setPhotos(list)
          setLoadError(null)
        }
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

  const isBusy = busyMessage !== null
  const isFull = photos.length >= GALLERY_MAX_PHOTOS

  const handleAddFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setActionError(null)

    const remaining = GALLERY_MAX_PHOTOS - photos.length
    const files = Array.from(fileList).slice(0, Math.max(remaining, 0))
    if (files.length === 0) {
      setActionError(`Limite atteinte : ${GALLERY_MAX_PHOTOS} photos maximum.`)
      return
    }

    try {
      for (let i = 0; i < files.length; i++) {
        setBusyMessage(files.length > 1 ? `Envoi de la photo ${i + 1} / ${files.length}…` : 'Envoi de la photo…')
        await addGalleryPhoto(supabase, files[i])
      }
      if (fileList.length > files.length) {
        setActionError(`Seules ${files.length} photo(s) ont été ajoutées : limite de ${GALLERY_MAX_PHOTOS} atteinte.`)
      }
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
    } finally {
      setBusyMessage(null)
      await loadPhotos()
    }
  }

  const handleReplaceFile = async (file: File | undefined) => {
    const photoId = replaceTargetRef.current
    replaceTargetRef.current = null
    if (!file || !photoId) return
    setActionError(null)

    try {
      setBusyMessage('Remplacement de la photo…')
      await replaceGalleryPhoto(supabase, photoId, file)
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
    } finally {
      setBusyMessage(null)
      await loadPhotos()
    }
  }

  const handleDelete = async (photoId: string) => {
    setMenuPhotoId(null)
    if (!window.confirm('Supprimer définitivement cette photo ?')) return
    setActionError(null)

    try {
      setBusyMessage('Suppression…')
      await deleteGalleryPhoto(supabase, photoId)
      setPhotos((prev) => prev.filter((p) => p.id !== photoId))
    } catch (err) {
      setActionError(toFriendlyPhotoError(err))
      await loadPhotos()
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
      ) : editable && photos.length === 0 ? (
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
            Jusqu'à {GALLERY_MAX_PHOTOS} photos · visibles par tous les membres
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {editable && !isFull && (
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

          {photos.map((photo, index) => (
            <div key={photo.id} className="relative aspect-square rounded-2xl overflow-hidden bg-[var(--app-surface-subtle)] group">
              <button
                type="button"
                onClick={() => setViewerIndex(index)}
                className="w-full h-full cursor-zoom-in"
                aria-label={`Agrandir la photo ${index + 1}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire, pas d'optimisation serveur */}
                <img
                  src={photo.thumbUrl}
                  alt={`Photo ${index + 1}`}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                />
              </button>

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
                    <div className="absolute top-10 right-1.5 z-10 w-36 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl overflow-hidden text-xs">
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
          ))}

          {!editable && photos.length === 0 && (
            <p className="col-span-3 text-xs text-[var(--app-text-muted)] bg-[var(--app-surface-subtle)] border border-[var(--app-border)] rounded-2xl p-3 text-center">
              Aucune photo dans la galerie pour le moment.
            </p>
          )}
        </div>
      )}

      {editable && !isLoading && !loadError && (
        <p className="text-[10px] text-[var(--app-text-muted)] px-1">
          JPEG, PNG ou WebP · 5 Mo maximum par photo · visibles par tous les membres Karea.
        </p>
      )}

      <PhotoLightbox
        photos={photos}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onIndexChange={setViewerIndex}
      />
    </section>
  )
}
