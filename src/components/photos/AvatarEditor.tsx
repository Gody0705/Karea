'use client'

import React, { useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { Camera, Check, Images, Loader2, Trash2, Upload, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import {
  fetchGalleryPhotos,
  isProfilePhoto,
  removeProfilePhoto,
  setProfilePhoto,
  toFriendlyPhotoError,
  updateMainPhoto,
  type GalleryPhoto,
} from '@/lib/photos/profilePhotos'
import { PHOTO_ACCEPT_ATTR, validateImageFile, type CropArea } from '@/lib/photos/imageProcessing'
import { AvatarCropper } from './AvatarCropper'
import { PhotoRulesReminder } from './PhotoRulesReminder'
import { DefaultAvatar } from './DefaultAvatar'

interface AvatarEditorProps {
  userId: string
  avatarUrl: string | null
  displayName: string
  /** Nouvelle photo de profil (null = retirée) */
  onAvatarChange: (newUrl: string | null) => void
}

type Panel = 'closed' | 'menu' | 'confirmRemove' | 'gallery'

/**
 * Photo de profil de l'utilisateur connecté, avec un menu :
 * choisir dans sa galerie, importer une nouvelle photo (recadrée) ou la supprimer.
 */
export function AvatarEditor({ userId, avatarUrl, displayName, onAvatarChange }: AvatarEditorProps) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)

  const [panel, setPanel] = useState<Panel>('closed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [cropError, setCropError] = useState<string | null>(null)
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[] | null>(null)
  const [galleryError, setGalleryError] = useState<string | null>(null)

  const close = () => {
    if (!busy) setPanel('closed')
  }

  const openGallery = () => {
    setPanel('gallery')
    setGalleryPhotos(null)
    setGalleryError(null)
    fetchGalleryPhotos(supabase, userId)
      .then((list) => setGalleryPhotos([...list].sort((a, b) => a.position - b.position)))
      .catch((err) => setGalleryError(toFriendlyPhotoError(err)))
  }

  const pickFromGallery = async (photo: GalleryPhoto) => {
    if (isProfilePhoto(photo, avatarUrl)) {
      setPanel('closed')
      return
    }
    setBusy(true)
    setError(null)
    try {
      onAvatarChange(await setProfilePhoto(supabase, userId, photo, avatarUrl))
      setPanel('closed')
    } catch (err) {
      setGalleryError(toFriendlyPhotoError(err))
    } finally {
      setBusy(false)
    }
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      await validateImageFile(file)
      setPanel('closed')
      setCropError(null)
      setCropFile(file)
    } catch (err) {
      setPanel('closed')
      setError(toFriendlyPhotoError(err))
    }
  }

  const saveCrop = async (crop: CropArea) => {
    if (!cropFile) return
    setBusy(true)
    setCropError(null)
    try {
      onAvatarChange(await updateMainPhoto(supabase, userId, cropFile, avatarUrl, crop))
      setCropFile(null)
    } catch (err) {
      setCropError(toFriendlyPhotoError(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await removeProfilePhoto(supabase, userId, avatarUrl)
      onAvatarChange(null)
      setPanel('closed')
    } catch (err) {
      setError(toFriendlyPhotoError(err))
      setPanel('closed')
    } finally {
      setBusy(false)
    }
  }

  const actionClass =
    'w-full flex items-center gap-3 px-4 py-3.5 text-start text-sm font-semibold text-[var(--app-text-primary)] hover:bg-[var(--app-surface-subtle)] cursor-pointer disabled:opacity-50'

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => setPanel('menu')}
        disabled={busy}
        className="relative w-20 h-20 cursor-pointer disabled:cursor-wait"
        aria-label={avatarUrl ? t('photos.changeAvatar') : t('photos.addAvatar')}
        aria-haspopup="dialog"
        data-testid="avatar-editor-button"
      >
        <span className="absolute inset-0 rounded-full border-2 border-[var(--app-primary)] overflow-hidden shadow-md">
          {avatarUrl ? (
            <Image src={avatarUrl} alt={displayName} fill sizes="80px" className="object-cover" />
          ) : (
            <DefaultAvatar label={displayName} />
          )}
          {busy && !cropFile && (
            <span className="absolute inset-0 bg-black/60 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-white" />
            </span>
          )}
        </span>
        <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full border-2 border-[var(--app-surface)] bg-[var(--app-primary)] text-white flex items-center justify-center shadow-md">
          <Camera className="w-3.5 h-3.5" />
        </span>
      </button>

      <button
        type="button"
        onClick={() => setPanel('menu')}
        disabled={busy}
        className="text-[10px] font-bold text-[var(--app-primary)] cursor-pointer disabled:opacity-50"
      >
        {avatarUrl ? t('photos.edit') : t('photos.addAvatarShort')}
      </button>

      {error && <p className="text-[10px] text-red-400 max-w-[160px] text-center leading-tight">{error}</p>}

      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_ACCEPT_ATTR}
        className="hidden"
        data-testid="avatar-file-input"
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {/* Menu (feuille en bas d'écran sur mobile) */}
      {panel !== 'closed' && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center"
          onClick={close}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={panel === 'gallery' ? t('photos.pickTitle') : t('photos.changeAvatar')}
            className="w-full max-w-md bg-[var(--app-surface)] text-[var(--app-text-primary)] border border-[var(--app-border)] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h2 className="text-sm font-extrabold">
                {panel === 'gallery' ? t('photos.pickTitle') : t('photos.changeAvatar')}
              </h2>
              <button
                type="button"
                onClick={close}
                className="w-8 h-8 rounded-full bg-[var(--app-surface-subtle)] flex items-center justify-center cursor-pointer"
                aria-label={t('photos.cancel')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {panel === 'menu' && (
              <PhotoRulesReminder className="mx-4 mb-2" />
            )}

            {panel === 'menu' && (
              <div className="divide-y divide-[var(--app-border-subtle)] pb-2">
                <button type="button" onClick={openGallery} className={actionClass}>
                  <Images className="w-5 h-5 text-[var(--app-primary)]" />
                  {t('photos.chooseFromGallery')}
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className={actionClass}
                >
                  <Upload className="w-5 h-5 text-[var(--app-primary)]" />
                  {t('photos.importNew')}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setPanel('confirmRemove')}
                    className={`${actionClass} !text-red-400`}
                  >
                    <Trash2 className="w-5 h-5" />
                    {t('photos.removeAvatar')}
                  </button>
                )}
              </div>
            )}

            {panel === 'confirmRemove' && (
              <div className="px-4 pb-5 space-y-4">
                <p className="text-xs text-[var(--app-text-secondary)] leading-relaxed">{t('photos.removeConfirm')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPanel('menu')}
                    disabled={busy}
                    className="py-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {t('photos.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove()}
                    disabled={busy}
                    className="py-3 rounded-2xl bg-red-500 hover:bg-red-600 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t('photos.removeShort')}
                  </button>
                </div>
              </div>
            )}

            {panel === 'gallery' && (
              <div className="px-4 pb-5 space-y-3 max-h-[70vh] overflow-y-auto">
                {galleryError && (
                  <p className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-2xl px-3 py-2">
                    {galleryError}
                  </p>
                )}
                {galleryPhotos === null && !galleryError ? (
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="aspect-[4/5] rounded-2xl bg-[var(--app-surface-subtle)] animate-pulse" />
                    ))}
                  </div>
                ) : galleryPhotos && galleryPhotos.length === 0 ? (
                  <div className="space-y-3 text-center py-4">
                    <p className="text-xs text-[var(--app-text-muted)]">{t('photos.galleryEmpty')}</p>
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--app-primary)] text-white text-xs font-bold cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      {t('photos.importNew')}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {galleryPhotos?.map((photo) => {
                      const current = isProfilePhoto(photo, avatarUrl)
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          disabled={busy}
                          onClick={() => void pickFromGallery(photo)}
                          className={`relative aspect-[4/5] rounded-2xl overflow-hidden bg-[var(--app-surface-subtle)] cursor-pointer disabled:opacity-60 ${
                            current ? 'ring-2 ring-[var(--app-primary)] ring-offset-2 ring-offset-[var(--app-surface)]' : ''
                          }`}
                          aria-pressed={current}
                          data-testid="avatar-gallery-option"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- miniature publique Storage */}
                          <img src={photo.thumbUrl} alt="" className="w-full h-full object-cover" />
                          {current && (
                            <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[var(--app-primary)] text-white flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
                {busy && (
                  <p className="flex items-center justify-center gap-2 text-xs text-[var(--app-text-muted)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('photos.saving')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {cropFile && (
        <AvatarCropper
          file={cropFile}
          isSaving={busy}
          error={cropError}
          onCancel={() => {
            if (!busy) setCropFile(null)
          }}
          onConfirm={(crop) => void saveCrop(crop)}
        />
      )}
    </div>
  )
}
