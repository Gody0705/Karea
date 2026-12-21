'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Loader2, Paperclip, Video, X } from 'lucide-react'
import type { createClient } from '@/lib/supabase/client'
import type { Message, MessageMediaStatus } from '@/types/database'
import { useI18n } from '@/components/i18n/I18nProvider'
import {
  MediaError,
  blockedReasonError,
  fetchMediaStatus,
  insertMediaMessage,
  prepareMedia,
  uploadMedia,
  type MediaKind,
  type PreparedMedia,
} from '@/lib/messaging/media'

interface MediaComposerProps {
  supabase: ReturnType<typeof createClient>
  conversationId: string
  currentUserId: string
  partnerId: string
  partnerName: string
  disabled?: boolean
  onSent: (message: Message) => void
  /** Message poli à afficher au-dessus de la saisie */
  onNotice: (text: string | null) => void
}

/** Bouton 📎 : choisir une photo ou une vidéo, aperçu, envoi avec progression. */
export function MediaComposer({
  supabase,
  conversationId,
  currentUserId,
  partnerId,
  partnerName,
  disabled,
  onSent,
  onNotice,
}: MediaComposerProps) {
  const { t } = useI18n()
  const [menuOpen, setMenuOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [status, setStatus] = useState<MessageMediaStatus | null>(null)
  const [media, setMedia] = useState<PreparedMedia | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [sheetError, setSheetError] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const say = (err: unknown) => (err instanceof MediaError ? t(err.key, err.vars) : t('chat.mediaError'))

  // L'aperçu local est libéré quand il n'est plus affiché
  useEffect(() => {
    if (!media) return
    const url = media.previewUrl
    return () => URL.revokeObjectURL(url)
  }, [media])

  useEffect(() => () => abortRef.current?.abort(), [])

  const openMenu = async () => {
    if (disabled || checking) return
    if (menuOpen) return setMenuOpen(false)
    setChecking(true)
    onNotice(null)
    try {
      const fresh = await fetchMediaStatus(supabase, conversationId)
      setStatus(fresh)
      if (!fresh.allowed) onNotice(say(blockedReasonError(fresh)))
      else setMenuOpen(true)
    } catch (err) {
      onNotice(say(err))
    } finally {
      setChecking(false)
    }
  }

  const pick = (kind: MediaKind) => {
    setMenuOpen(false)
    ;(kind === 'image' ? photoInputRef : videoInputRef).current?.click()
  }

  const onFile = async (kind: MediaKind, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // même fichier choisi deux fois : l'événement repart
    setMenuOpen(false)
    if (!file || !status) return
    setPreparing(true)
    onNotice(null)
    try {
      setSheetError(null)
      setMedia(await prepareMedia(file, kind, status))
    } catch (err) {
      onNotice(say(err))
    } finally {
      setPreparing(false)
    }
  }

  const closeSheet = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setMedia(null)
    setProgress(null)
    setSheetError(null)
  }

  const send = async () => {
    if (!media || !status || progress !== null) return
    const controller = new AbortController()
    abortRef.current = controller
    setSheetError(null)
    setProgress(0)
    try {
      const path = await uploadMedia(supabase, media, status, conversationId, currentUserId, setProgress, controller.signal)
      const saved = await insertMediaMessage(supabase, media, path, conversationId, currentUserId, partnerId)
      abortRef.current = null
      setMedia(null)
      setProgress(null)
      onSent(saved)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      let text = say(err)
      // Refusé par les règles : on relit l'état pour dire pourquoi (limite du jour, stockage plein…)
      if (err instanceof MediaError && err.refused) {
        try {
          const fresh = await fetchMediaStatus(supabase, conversationId)
          setStatus(fresh)
          if (!fresh.allowed) text = say(blockedReasonError(fresh))
        } catch {
          // On garde le message général
        }
      }
      setSheetError(text)
      setProgress(null)
    }
  }

  const busy = checking || preparing

  return (
    <>
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={openMenu}
          disabled={disabled || busy}
          className="w-8 h-8 rounded-xl text-[var(--app-text-secondary)] hover:text-[var(--app-primary)] flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label={t('chat.attach')}
          title={t('chat.attach')}
          aria-expanded={menuOpen}
          data-testid="chat-attach"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
        </button>

        {menuOpen && (
          <>
            <button type="button" className="fixed inset-0 z-30 cursor-default" aria-hidden tabIndex={-1} onClick={() => setMenuOpen(false)} />
            <div className="absolute bottom-11 left-0 z-40 w-40 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => pick('image')}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--app-text-primary)] hover:bg-[var(--app-bg)] cursor-pointer"
                data-testid="chat-attach-photo"
              >
                <ImageIcon className="w-4 h-4 text-sky-400" />
                {t('chat.photo')}
              </button>
              <button
                type="button"
                onClick={() => pick('video')}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--app-text-primary)] hover:bg-[var(--app-bg)] cursor-pointer"
                data-testid="chat-attach-video"
              >
                <Video className="w-4 h-4 text-rose-400" />
                {t('chat.video')}
                {status && <span className="ms-auto text-[10px] font-normal text-[var(--app-text-muted)]">{status.video_max_seconds} s</span>}
              </button>
            </div>
          </>
        )}

        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => onFile('image', e)}
          data-testid="chat-photo-input"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="hidden"
          onChange={(e) => onFile('video', e)}
          data-testid="chat-video-input"
        />
      </div>

      {/* Aperçu avant l'envoi */}
      {media && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-sm" role="dialog" aria-modal="true" data-testid="chat-media-preview">
          <div className="w-full max-w-md rounded-t-3xl bg-[var(--app-surface)] border-t border-[var(--app-border)] p-4 space-y-3 safe-area-bottom">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--app-text-primary)]">
                {media.kind === 'image' ? t('chat.previewPhoto') : t('chat.previewVideo')}
              </h3>
              <button
                type="button"
                onClick={closeSheet}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                aria-label={t('chat.close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-black flex items-center justify-center max-h-[55vh]">
              {media.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.previewUrl} alt="" className="max-h-[55vh] w-auto object-contain" />
              ) : (
                <video src={media.previewUrl} controls playsInline className="max-h-[55vh] w-full object-contain" />
              )}
            </div>

            <p className="text-[11px] text-[var(--app-text-muted)]">{t('chat.blurNote', { name: partnerName })}</p>

            {sheetError && (
              <p className="text-[11px] font-semibold text-rose-400" role="alert" data-testid="chat-media-error">
                {sheetError}
              </p>
            )}

            {progress !== null && (
              <div className="space-y-1" data-testid="chat-media-progress">
                <div className="h-1.5 rounded-full bg-[var(--app-bg)] overflow-hidden">
                  <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%`, background: 'var(--app-button-gradient)' }} />
                </div>
                <p className="text-[10px] text-[var(--app-text-muted)]">{t('chat.uploading', { percent: Math.round(progress * 100) })}</p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={closeSheet}
                className="flex-1 py-2.5 rounded-xl border border-[var(--app-border)] text-xs font-semibold text-[var(--app-text-secondary)] cursor-pointer"
                data-testid="chat-media-cancel"
              >
                {t('chat.cancel')}
              </button>
              <button
                type="button"
                onClick={send}
                disabled={progress !== null}
                style={{ background: 'var(--app-button-gradient)' }}
                className="flex-1 py-2.5 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                data-testid="chat-media-send"
              >
                {progress !== null && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('chat.send')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
