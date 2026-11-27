'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  RotateCcw,
  Send,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useMyVerification } from '@/lib/hooks/useMyVerification'
import { submitVerificationSelfie } from '@/lib/verification'
import type { MessageKey } from '@/lib/i18n/translate'

type CameraState = 'idle' | 'starting' | 'live' | 'captured'

const MAX_SELFIE_SIDE = 1280
const TIPS: MessageKey[] = ['verification.tipLook', 'verification.tipLight', 'verification.tipAlone']

/** Selfie de vérification pris en direct avec la caméra (aucun import depuis la galerie). */
export default function VerificationSelfiePage() {
  const { t, locale, dir } = useI18n()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { verification, isLoading, refresh } = useMyVerification()

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [selfie, setSelfie] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [justSubmitted, setJustSubmitted] = useState(false)

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null))
  }, [supabase])

  // Les hommes ne sont jamais concernés par la vérification
  useEffect(() => {
    if (verification && !verification.applicable) router.replace('/discover')
  }, [verification, router])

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
      setSelfie(null)
      setCameraState('idle')
      setJustSubmitted(true)
      await refresh()
    } catch (err) {
      console.error('[verification] Envoi du selfie impossible :', err)
      setError(t('verification.submitError'))
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoading || !verification?.applicable) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--app-primary)]" />
      </div>
    )
  }

  const { status, has_photo: hasPhoto, rejection_reason: reason } = verification
  const canSubmit = (status === 'not_submitted' || status === 'rejected') && hasPhoto

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col pb-10 transition-colors duration-200"
    >
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center gap-3">
        <Link
          href="/profile"
          aria-label={t('verification.backToProfile')}
          className="w-10 h-10 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-secondary)] flex items-center justify-center"
        >
          <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
        </Link>
        <h1 className="text-lg font-extrabold tracking-tight rtl:tracking-normal">{t('verification.pageTitle')}</h1>
      </header>

      <div className="p-5 space-y-5 flex-1">
        {status === 'verified' && (
          <StatusPanel icon={BadgeCheck} tone="text-sky-500" title={t('verification.status.verified')} text={t('verification.verifiedText')} />
        )}

        {status === 'pending' && (
          <StatusPanel
            icon={justSubmitted ? CheckCircle2 : Clock}
            tone={justSubmitted ? 'text-emerald-500' : 'text-amber-500'}
            title={justSubmitted ? t('verification.submittedTitle') : t('verification.status.pending')}
            text={t('verification.pendingText')}
          />
        )}

        {(status === 'not_submitted' || status === 'rejected') && !hasPhoto && (
          <div className="space-y-4">
            <StatusPanel icon={ImagePlus} tone="text-[var(--app-primary)]" title={t('verification.cardTitle')} text={t('verification.needPhoto')} />
            <Link
              href="/profile"
              className="w-full py-3.5 rounded-2xl bg-[var(--app-primary)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md"
            >
              <ImagePlus className="w-4 h-4" />
              {t('verification.addPhotoCta')}
            </Link>
          </div>
        )}

        {canSubmit && (
          <>
            <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('verification.pageSubtitle')}</p>

            {status === 'rejected' && (
              <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 space-y-1">
                <p className="text-xs font-bold text-red-500">{t('verification.rejectedText')}</p>
                {reason && (
                  <p className="text-xs text-[var(--app-text-primary)] whitespace-pre-line">
                    <span className="font-semibold">{t('verification.reasonLabel')} — </span>
                    {reason}
                  </p>
                )}
              </div>
            )}

            <div className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] space-y-2">
              <p className="text-xs font-bold text-[var(--app-text-primary)]">{t('verification.tipsTitle')}</p>
              <ul className="space-y-1.5">
                {TIPS.map((tip) => (
                  <li key={tip} className="flex items-start gap-2 text-xs text-[var(--app-text-secondary)]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
                    {t(tip)}
                  </li>
                ))}
              </ul>
            </div>

            {/* Zone caméra */}
            <div className="relative w-full aspect-[3/4] rounded-3xl overflow-hidden bg-black border border-[var(--app-border)] shadow-lg">
              {cameraState === 'live' && (
                <>
                  {/* Aperçu en miroir pour un cadrage naturel ; l'image envoyée n'est pas inversée */}
                  <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
                  <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-[62%] aspect-[3/4] rounded-[50%] border-[3px] border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  </div>
                  <p className="absolute top-4 inset-x-4 text-center text-xs font-semibold text-white drop-shadow">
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
                  {cameraState === 'starting' ? (
                    <Loader2 className="w-10 h-10 animate-spin" />
                  ) : (
                    <Camera className="w-12 h-12" />
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {(cameraState === 'idle' || cameraState === 'starting') && (
              <button
                type="button"
                onClick={startCamera}
                disabled={cameraState === 'starting'}
                className="w-full py-3.5 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-4 h-4" />
                {t('verification.openCamera')}
              </button>
            )}

            {cameraState === 'live' && (
              <button
                type="button"
                onClick={capture}
                className="w-full py-3.5 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {t('verification.capture')}
              </button>
            )}

            {cameraState === 'captured' && (
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={retake}
                  disabled={isSubmitting}
                  className="flex-1 py-3.5 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t('verification.retake')}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={isSubmitting || !userId}
                  className="flex-[1.4] py-3.5 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 rtl:-scale-x-100" />}
                  {isSubmitting ? t('verification.sending') : t('verification.submit')}
                </button>
              </div>
            )}

            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--app-text-muted)]">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {t('verification.privacyNote')}
            </p>
          </>
        )}

        {(status === 'verified' || status === 'pending') && (
          <Link
            href="/profile"
            className="w-full py-3.5 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-sm font-bold flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            {t('verification.backToProfile')}
          </Link>
        )}
      </div>
    </main>
  )
}

function StatusPanel({ icon: Icon, tone, title, text }: { icon: typeof Clock; tone: string; title: string; text: string }) {
  return (
    <div className="p-6 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] text-center space-y-3 shadow-sm">
      <Icon className={`w-12 h-12 mx-auto ${tone}`} />
      <h2 className="text-lg font-extrabold">{title}</h2>
      <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{text}</p>
    </div>
  )
}
