'use client'

import React, { useCallback, useEffect } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { GalleryPhoto } from '@/lib/photos/profilePhotos'

interface PhotoLightboxProps {
  photos: GalleryPhoto[]
  index: number | null
  onClose: () => void
  onIndexChange: (index: number) => void
}

/** Affichage plein écran d'une photo de galerie, avec navigation précédente / suivante. */
export function PhotoLightbox({ photos, index, onClose, onIndexChange }: PhotoLightboxProps) {
  const isOpen = index !== null && index >= 0 && index < photos.length

  const goPrev = useCallback(() => {
    if (index === null || photos.length === 0) return
    onIndexChange((index - 1 + photos.length) % photos.length)
  }, [index, photos.length, onIndexChange])

  const goNext = useCallback(() => {
    if (index === null || photos.length === 0) return
    onIndexChange((index + 1) % photos.length)
  }, [index, photos.length, onIndexChange])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose, goPrev, goNext])

  if (!isOpen || index === null) return null
  const photo = photos[index]

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Photo en plein écran"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- URL signée temporaire, pas d'optimisation serveur */}
      <img
        src={photo.fullUrl}
        alt="Photo de la galerie"
        className="max-w-full max-h-full object-contain select-none"
        onClick={(e) => e.stopPropagation()}
        draggable={false}
      />

      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 border border-white/20 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
        aria-label="Fermer"
      >
        <X className="w-5 h-5" />
      </button>

      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goPrev()
            }}
            className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 border border-white/20 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
            aria-label="Photo précédente"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goNext()
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 border border-white/20 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
            aria-label="Photo suivante"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <span className="absolute bottom-5 left-1/2 -translate-x-1/2 text-xs text-white/80 bg-black/50 px-3 py-1 rounded-full">
            {index + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  )
}
