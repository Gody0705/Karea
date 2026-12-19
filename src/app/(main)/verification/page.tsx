'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useMyVerification } from '@/lib/hooks/useMyVerification'
import { pendingVerificationText, requestAutoVerification, verificationReason } from '@/lib/verification'
import { SelfieCamera } from '@/components/verification/SelfieCamera'
import type { MessageKey } from '@/lib/i18n/translate'

const TIPS: MessageKey[] = ['verification.tipLook', 'verification.tipLight', 'verification.tipAlone']

/** Selfie de vérification pris en direct avec la caméra (aucun import depuis la galerie). */
export default function VerificationSelfiePage() {
  const { t, locale, dir } = useI18n()
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { verification, isLoading, refresh } = useMyVerification()

  const [userId, setUserId] = useState<string | null>(null)
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [isAutoChecking, setIsAutoChecking] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null))
  }, [supabase])

  // Les hommes ne sont jamais concernés par la vérification
  useEffect(() => {
    if (verification && !verification.applicable) router.replace('/discover')
  }, [verification, router])

  // Selfie enregistré : analyse automatique côté serveur (quelques secondes). Quel que soit son
  // résultat, même en cas de panne, on relit le statut : validé, refusé avec motif, ou en attente.
  const handleUploaded = async () => {
    setIsAutoChecking(true)
    await requestAutoVerification()
    await refresh()
    setIsAutoChecking(false)
    setJustSubmitted(true)
  }

  if (isLoading || !verification?.applicable) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--app-primary)]" />
      </div>
    )
  }

  const { status, has_photo: hasPhoto } = verification
  const reason = verificationReason(verification, t)
  const needsAction = !isAutoChecking && (status === 'not_submitted' || status === 'rejected')
  const canSubmit = needsAction && hasPhoto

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
        {isAutoChecking && (
          <div data-testid="verification-auto-checking">
            <StatusPanel
              icon={Loader2}
              tone="text-[var(--app-primary)] animate-spin"
              title={t('verification.autoCheckingTitle')}
              text={t('verification.autoCheckingText')}
            />
          </div>
        )}

        {!isAutoChecking && status === 'verified' && (
          <StatusPanel icon={BadgeCheck} tone="text-sky-500" title={t('verification.status.verified')} text={t('verification.verifiedText')} />
        )}

        {!isAutoChecking && status === 'pending' && (
          <StatusPanel
            icon={justSubmitted ? CheckCircle2 : Clock}
            tone={justSubmitted ? 'text-emerald-500' : 'text-amber-500'}
            title={justSubmitted ? t('verification.submittedTitle') : t('verification.status.pending')}
            text={pendingVerificationText(verification, t)}
          />
        )}

        {/* Pas encore vérifiée : pourquoi, puis les deux étapes (photo de profil, selfie en direct) */}
        {needsAction && (
          <section className="p-5 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-sm space-y-4" data-testid="verification-intro">
            <div className="space-y-2">
              <h2 className="flex items-start gap-2 text-lg font-extrabold leading-snug">
                <ShieldCheck className="w-6 h-6 shrink-0 text-[var(--app-primary)]" />
                {t('verification.bannerTitle')}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('verification.why')}</p>
            </div>
            <ol className="space-y-2">
              <Step index={1} done={hasPhoto} label={t('verification.stepPhoto')} />
              <Step index={2} done={false} label={t('verification.stepSelfie')} />
            </ol>
          </section>
        )}

        {needsAction && !hasPhoto && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('verification.needPhoto')}</p>
            <Link
              href="/onboarding"
              className="w-full min-h-14 py-4 rounded-2xl bg-[var(--app-primary)] text-white text-base font-bold flex items-center justify-center gap-2.5 shadow-md touch-manipulation"
              data-testid="verification-add-photo"
            >
              <ImagePlus className="w-5 h-5" />
              {t('verification.addPhotoCta')}
            </Link>
          </div>
        )}

        {canSubmit && (
          <>
            <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('verification.pageSubtitle')}</p>

            {status === 'rejected' && (
              <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 space-y-1" data-testid="verification-rejected" data-reason={verification.reason_code ?? 'manual'}>
                <p className="text-xs font-bold text-red-500">
                  {verification.reason_code === 'profile_photo_changed' ? t('verification.reverifyTitle') : t('verification.rejectedText')}
                </p>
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

            <SelfieCamera userId={userId} onUploaded={handleUploaded} />

            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--app-text-muted)]">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {t('verification.privacyNote')}
            </p>
          </>
        )}

        {/* En attendant la vérification, la messagerie reste ouverte */}
        {needsAction && (
          <div className="space-y-2 text-center">
            <Link
              href="/discover"
              className="w-full py-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-sm font-bold flex items-center justify-center gap-2"
              data-testid="verification-later"
            >
              {t('verification.later')}
            </Link>
            <p className="text-[11px] text-[var(--app-text-muted)]">{t('verification.laterHint')}</p>
          </div>
        )}

        {!isAutoChecking && status === 'pending' && (
          <Link
            href="/messages"
            className="w-full py-3.5 rounded-2xl bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md"
          >
            <MessageCircle className="w-4 h-4" />
            {t('verification.goToMessages')}
          </Link>
        )}

        {!isAutoChecking && (status === 'verified' || status === 'pending') && (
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

function Step({ index, done, label }: { index: number; done: boolean; label: string }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      <span
        className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-extrabold ${
          done ? 'bg-emerald-500/15 text-emerald-500' : 'bg-[var(--app-primary-subtle)] text-[var(--app-primary)]'
        }`}
      >
        {done ? <CheckCircle2 className="w-4 h-4" /> : index}
      </span>
      <span className={done ? 'text-[var(--app-text-muted)] line-through' : 'font-semibold text-[var(--app-text-primary)]'}>{label}</span>
    </li>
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
