'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Camera, Loader2, RotateCcw, Send } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { submitVerificationSelfie } from '@/lib/verification'

type CameraState = 'idle' | 'starting' | 'live' | 'captured'

const MAX_SELFIE_SIDE = 1280

export const BIG_PRIMARY_BUTTON =
  'w-full min-h-14 px-5 py-4 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-base font-bold flex items-center justify-center gap-2.5 shadow-md active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 touch-manipulation'
export const BIG_SECONDARY_BUTTON =
  'w-full min-h-14 px-5 py-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-base font-bold flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 touch-manipulation'

interface SelfieCameraProps {
  userId: string | null
  /** Selfie enregistré : la page enchaîne (analyse automatique, relecture du statut). */
  onUploaded: () => void
  /** Cadre moins haut, pour l'écran d'inscription */
  compact?: boolean
}

/** Selfie de vérification pris en direct avec la caméra (aucun import depuis la galerie). */
export function SelfieCamera({ userId, onUploaded, compact = false }: SelfieCameraProps) {
  const { t } = useI18n()
  const supabase = useMemo(() => createClient(), [])

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [selfie, setSelfie] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  useEffect(() => stopCamera, [stopCamera])

  useEffect(() => {
    if (!selfie) return
    return () => URL.revokeObjectURL(selfie.url)
  }, [selfie])

  useEffect(() => {
    const video = videoRef.current
    if (cameraState === 'live' && video && streamRef.current) {
      video.srcObject = streamRef.current
      video.play().catch(() => {})
    }
  }, [cameraState])

  const startCamera = async () => {
    setError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t('verification.cameraUnavailable'))
      return
    }

    setCameraState('starting')
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      })
      setCameraState('live')
    } catch (err) {
      setCameraState('idle')
      const name = err instanceof DOMException ? err.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') setError(t('verification.cameraDenied'))
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') setError(t('verification.cameraUnavailable'))
      else setError(t('verification.cameraError'))
    }
  }

  const capture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return

    const scale = Math.min(1, MAX_SELFIE_SIDE / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError(t('verification.cameraError'))
          return
        }
        stopCamera()
        setSelfie({ blob, url: URL.createObjectURL(blob) })
        setCameraState('captured')
      },
      'image/jpeg',
      0.9
    )
  }

  const retake = () => {
    setSelfie(null)
    void startCamera()
  }

  const submit = async () => {
    if (!selfie || !userId) return
    setIsSubmitting(true)
    setError(null)
    try {
      await submitVerificationSelfie(supabase, userId, selfie.blob)
    } catch (err) {
      console.error('[verification] Envoi du selfie impossible :', err)
      setError(t('verification.submitError'))
      setIsSubmitting(false)
      return
    }

    setSelfie(null)
    setCameraState('idle')
    setIsSubmitting(false)
    onUploaded()
  }

  return (
    <div className="space-y-4" data-testid="selfie-camera">
      <div
        className={`relative w-full rounded-3xl overflow-hidden bg-black border border-[var(--app-border)] shadow-lg ${
          compact ? 'aspect-[4/5] max-h-[52vh] mx-auto' : 'aspect-[3/4]'
        }`}
      >
        {cameraState === 'live' && (
          <>
            {/* Aperçu en miroir pour un cadrage naturel ; l'image envoyée n'est pas inversée */}
            <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
            <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-[62%] aspect-[3/4] rounded-[50%] border-[3px] border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
            <p className="absolute top-4 inset-x-4 text-center text-sm font-semibold text-white drop-shadow pointer-events-none">
              {t('verification.guide')}
            </p>
          </>
        )}

        {cameraState === 'captured' && selfie && (
          // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob) du selfie capturé
          <img src={selfie.url} alt={t('verification.pageTitle')} className="absolute inset-0 w-full h-full object-cover" />
        )}

        {(cameraState === 'idle' || cameraState === 'starting') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/70">
            {cameraState === 'starting' ? <Loader2 className="w-12 h-12 animate-spin" /> : <Camera className="w-14 h-14" />}
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-500 flex items-start gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(cameraState === 'idle' || cameraState === 'starting') && (
        <button
          type="button"
          onClick={startCamera}
          disabled={cameraState === 'starting'}
          className={BIG_PRIMARY_BUTTON}
          data-testid="selfie-open-camera"
        >
          <Camera className="w-5 h-5" />
          {t('verification.openCamera')}
        </button>
      )}

      {cameraState === 'live' && (
        <button type="button" onClick={capture} className={BIG_PRIMARY_BUTTON} data-testid="selfie-capture">
          <Camera className="w-5 h-5" />
          {t('verification.capture')}
        </button>
      )}

      {cameraState === 'captured' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={submit}
            disabled={isSubmitting || !userId}
            className={BIG_PRIMARY_BUTTON}
            data-testid="selfie-submit"
          >
            {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5 rtl:-scale-x-100" />}
            {isSubmitting ? t('verification.sending') : t('verification.submit')}
          </button>
          <button type="button" onClick={retake} disabled={isSubmitting} className={BIG_SECONDARY_BUTTON} data-testid="selfie-retake">
            <RotateCcw className="w-5 h-5" />
            {t('verification.retake')}
          </button>
        </div>
      )}
    </div>
  )
}
