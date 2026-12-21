'use client'

import React, { useEffect, useState } from 'react'
import { Check, CheckCheck, EyeOff, ImageOff, Play, X } from 'lucide-react'
import type { Message } from '@/types/database'
import { useI18n } from '@/components/i18n/I18nProvider'

interface MessageMediaProps {
  message: Message
  isMe: boolean
  time: string
  /** Lien signé (null pendant le chargement) */
  url: string | null
  /** Photo ou vidéo reçue déjà dévoilée (« Voir ») */
  revealed: boolean
  onReveal: (messageId: string) => void
  /** Le lien ne marche plus (expiré) : en demander un nouveau */
  onUrlError: (path: string) => void
}

const formatDuration = (seconds: number | null | undefined) => {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Bulle photo / vidéo. Reçue : floutée (photo) ou masquée (vidéo, rien n'est chargé) jusqu'à « Voir ». */
export function MessageMedia({ message, isMe, time, url, revealed, onReveal, onUrlError }: MessageMediaProps) {
  const { t } = useI18n()
  const isVideo = message.message_type === 'video'
  const hidden = !isMe && !revealed
  const [viewerOpen, setViewerOpen] = useState(false)
  // Lien qui n'a pas marché (un nouveau lien efface l'erreur)
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const broken = !!url && brokenUrl === url

  // Proportions connues avant le chargement : la bulle ne saute pas
  const w = Number(message.media_width) || 0
  const h = Number(message.media_height) || 0
  const ratio = w > 0 && h > 0 ? Math.min(Math.max(w / h, 0.5), 1.8) : isVideo ? 9 / 16 : 4 / 5

  useEffect(() => {
    if (!viewerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setViewerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewerOpen])

  const handleError = () => {
    if (message.media_path && url && !broken) {
      setBrokenUrl(url)
      onUrlError(message.media_path)
    }
  }

  return (
    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`} data-testid="chat-media" data-media-type={message.message_type}>
      <div
        className={`relative overflow-hidden rounded-2xl border shadow-md bg-black/80 ${
          isMe ? 'border-transparent rounded-br-xs' : 'border-[var(--app-border)] rounded-bl-xs'
        }`}
        style={{ width: ratio >= 1 ? 240 : Math.round(240 * Math.max(ratio, 0.62)), aspectRatio: String(ratio), maxHeight: 340 }}
      >
        {/* Vidéo reçue pas encore dévoilée : rien n'est chargé */}
        {isVideo && hidden ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-stone-800 to-stone-950 text-white/80">
            <Play className="w-8 h-8 opacity-70" />
            <span className="text-[11px] font-semibold">
              {t('chat.hiddenVideo')} · {formatDuration(message.media_duration_seconds)}
            </span>
          </div>
        ) : url && !broken ? (
          isVideo ? (
            <video
              src={url}
              controls
              playsInline
              preload="metadata"
              className="absolute inset-0 w-full h-full object-contain bg-black"
              onError={handleError}
              data-testid="chat-media-video"
            />
          ) : (
            <button
              type="button"
              onClick={() => !hidden && setViewerOpen(true)}
              className="absolute inset-0 w-full h-full cursor-pointer"
              aria-label={t('chat.openPhoto')}
              tabIndex={hidden ? -1 : 0}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt=""
                draggable={false}
                onError={handleError}
                className={`w-full h-full object-cover transition-[filter,transform] duration-300 ${hidden ? 'blur-2xl scale-110' : ''}`}
                data-testid="chat-media-image"
                data-blurred={hidden ? 'true' : 'false'}
              />
            </button>
          )
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[var(--app-surface)]">
            {broken ? (
              <span className="flex flex-col items-center gap-1 text-[10px] text-[var(--app-text-muted)]">
                <ImageOff className="w-5 h-5" />
                {t('chat.unavailable')}
              </span>
            ) : (
              <span className="w-6 h-6 rounded-full border-2 border-[var(--app-text-muted)] border-t-transparent animate-spin" />
            )}
          </div>
        )}

        {/* Floutée : bouton « Voir » */}
        {hidden && (
          <div className="absolute inset-0 flex flex-col items-center justify-end gap-2 p-3 bg-black/25">
            {!isVideo && (
              <span className="flex items-center gap-1 text-[10px] font-semibold text-white/85 drop-shadow">
                <EyeOff className="w-3.5 h-3.5" />
                {t('chat.hiddenPhoto')}
              </span>
            )}
            <button
              type="button"
              onClick={() => onReveal(message.id)}
              className="px-5 py-1.5 rounded-full bg-white/90 text-stone-900 text-xs font-bold shadow-lg hover:bg-white active:scale-95 transition-all cursor-pointer"
              data-testid="media-reveal"
            >
              {t('chat.reveal')}
            </button>
          </div>
        )}

        {/* Heure et accusé de lecture, posés sur la photo */}
        <div className="absolute bottom-1.5 right-2 flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] text-white/90 pointer-events-none">
          <span>{time}</span>
          {isMe && (message.is_read ? <CheckCheck className="w-3 h-3" /> : <Check className="w-3 h-3 opacity-70" />)}
        </div>
      </div>

      {/* Photo en plein écran */}
      {viewerOpen && url && (
        <div
          className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewerOpen(false)}
          data-testid="media-viewer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="max-w-full max-h-full object-contain" draggable={false} />
          <button
            type="button"
            onClick={() => setViewerOpen(false)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
            aria-label={t('chat.close')}
            data-testid="media-viewer-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  )
}
