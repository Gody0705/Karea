'use client'

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Loader2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { AVATAR_CROP_ASPECT, type CropArea } from '@/lib/photos/imageProcessing'

interface AvatarCropperProps {
  file: File
  isSaving?: boolean
  error?: string | null
  onCancel: () => void
  onConfirm: (crop: CropArea) => void
}

const MAX_ZOOM = 4

interface View {
  zoom: number
  x: number
  y: number
}

/**
 * Recadrage de la photo de profil (portrait 4:5) : glisser pour cadrer, pincer / molette /
 * curseur pour zoomer. Le cercle indique la partie visible dans les avatars ronds.
 */
export function AvatarCropper({ file, isSaving = false, error, onCancel, onConfirm }: AvatarCropperProps) {
  const { t } = useI18n()
  const frameRef = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [frame, setFrame] = useState<{ w: number; h: number } | null>(null)
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 })

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)

  // Aperçu local du fichier choisi (libéré à la fermeture)
  useEffect(() => {
    let cancelled = false
    const url = URL.createObjectURL(file)
    void Promise.resolve().then(() => {
      if (!cancelled) setSrc(url)
    })
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file])

  // Taille du cadre (suit la taille de l'écran ; première mesure envoyée dès l'observation)
  useLayoutEffect(() => {
    const el = frameRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect()
      setFrame({ w: rect.width, h: rect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Échelle minimale : l'image couvre toujours tout le cadre
  const coverScale = natural && frame ? Math.max(frame.w / natural.w, frame.h / natural.h) : 1

  const clampView = useCallback(
    (next: View): View => {
      if (!natural || !frame) return next
      const zoom = Math.min(MAX_ZOOM, Math.max(1, next.zoom))
      const scale = coverScale * zoom
      const maxX = Math.max(0, (natural.w * scale - frame.w) / 2)
      const maxY = Math.max(0, (natural.h * scale - frame.h) / 2)
      return { zoom, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) }
    },
    [natural, frame, coverScale]
  )

  const setZoom = (zoom: number) => setView((v) => clampView({ ...v, zoom }))

  const handlePointerDown = (e: React.PointerEvent) => {
    if (isSaving) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom }
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    const previous = pointers.current.get(e.pointerId)
    if (!previous) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const zoom = pinch.current.zoom * (distance / Math.max(1, pinch.current.distance))
      setView((v) => clampView({ ...v, zoom }))
      return
    }
    const dx = e.clientX - previous.x
    const dy = e.clientY - previous.y
    setView((v) => clampView({ ...v, x: v.x + dx, y: v.y + dy }))
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  const handleWheel = (e: React.WheelEvent) => {
    if (isSaving) return
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
    setView((v) => clampView({ ...v, zoom: v.zoom * factor }))
  }

  const confirm = () => {
    if (!natural || !frame) return
    const scale = coverScale * view.zoom
    const left = (frame.w - natural.w * scale) / 2 + view.x
    const top = (frame.h - natural.h * scale) / 2 + view.y
    onConfirm({ x: -left / scale, y: -top / scale, width: frame.w / scale, height: frame.h / scale })
  }

  const scale = coverScale * view.zoom
  const ready = Boolean(src && natural && frame)

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t('photos.cropTitle')}
    >
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer disabled:opacity-40"
          aria-label={t('photos.cancel')}
        >
          <X className="h-5 w-5" />
        </button>
        <h2 className="text-sm font-bold">{t('photos.cropTitle')}</h2>
        <span className="w-10" />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden px-6">
        <div
          ref={frameRef}
          className="relative w-[min(80vw,340px,48vh)] touch-none select-none overflow-hidden rounded-3xl bg-white/5 cursor-grab active:cursor-grabbing"
          style={{ aspectRatio: `${AVATAR_CROP_ASPECT}` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          data-testid="avatar-crop-frame"
        >
          {src && (
            // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) avant envoi
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
              style={
                natural
                  ? {
                      width: natural.w * scale,
                      height: natural.h * scale,
                      transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))`,
                    }
                  : { opacity: 0 }
              }
            />
          )}

          {/* Repère : partie visible dans les avatars ronds */}
          <span className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-full -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/60" />
          <span className="pointer-events-none absolute inset-0 rounded-3xl ring-2 ring-inset ring-white/80" />

          {(!ready || isSaving) && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40">
              <Loader2 className="h-8 w-8 animate-spin" />
            </span>
          )}
        </div>

        <p className="max-w-xs text-center text-xs text-white/60">{t('photos.cropHint')}</p>

        <label className="flex w-[min(80vw,340px,48vh)] items-center gap-3">
          <ZoomOut className="h-4 w-4 shrink-0 text-white/60" />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!ready || isSaving}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-[var(--app-primary)]"
            aria-label={t('photos.zoom')}
          />
          <ZoomIn className="h-4 w-4 shrink-0 text-white/60" />
        </label>

        {error && <p className="max-w-xs text-center text-xs font-semibold text-red-300">{error}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 px-6 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="rounded-2xl border border-white/20 bg-white/5 py-3 text-sm font-bold hover:bg-white/10 cursor-pointer disabled:opacity-40"
        >
          {t('photos.cancel')}
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={!ready || isSaving}
          className="flex items-center justify-center gap-2 rounded-2xl bg-white py-3 text-sm font-bold text-black hover:bg-white/90 cursor-pointer disabled:opacity-50"
        >
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSaving ? t('photos.saving') : t('photos.save')}
        </button>
      </div>
    </div>
  )
}
