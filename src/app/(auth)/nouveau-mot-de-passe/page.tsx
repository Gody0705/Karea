'use client'

import React, { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, ArrowLeft, CheckCircle2, Link2Off, Loader2, Lock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AuthHeader } from '@/components/auth/AuthHeader'
import { AuthPageShell } from '@/components/auth/AuthPageShell'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import {
  FORGOT_PASSWORD_PATH,
  NEW_PASSWORD_MIN_LENGTH,
  NEW_PASSWORD_PATH,
  classifyNewPasswordError,
  isResetNetworkError,
  type NewPasswordProblem,
} from '@/lib/auth/passwordReset'

type Stage = 'checking' | 'form' | 'expired' | 'saved'

const PROBLEM_MESSAGES: Record<Exclude<NewPasswordProblem, 'link'>, MessageKey> = {
  same: 'password.samePassword',
  weak: 'password.weakPassword',
  network: 'password.networkError',
  generic: 'password.genericError',
}

/**
 * Arrivée par le lien de l'e-mail : /nouveau-mot-de-passe?token_hash=…&type=recovery.
 * Le lien n'est utilisé (verifyOtp) qu'à l'enregistrement : une messagerie qui ouvre le lien toute seule
 * ne peut pas le consommer avant la personne. Sans token_hash (ancien modèle d'e-mail : lien ?code=…,
 * échangé tout seul par le client Supabase), la page vérifie simplement qu'une session est ouverte.
 */
function NewPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t } = useI18n()

  const tokenHash = searchParams.get('token_hash')
  const linkType = searchParams.get('type')
  const hasToken = !!tokenHash && (!linkType || linkType === 'recovery')
  // Lien refusé par Supabase avant d'arriver ici (ancien modèle d'e-mail : ?error=…&error_code=otp_expired)
  const linkRefused = !!(searchParams.get('error') || searchParams.get('error_code'))

  const [stage, setStage] = useState<Stage>(linkRefused ? 'expired' : hasToken ? 'form' : 'checking')
  const tokenUsed = useRef(false)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (hasToken || linkRefused) return
    let cancelled = false
    const supabase = createClient()
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (cancelled) return
        const hashRefused = /(^|[#&])error(_code)?=/.test(window.location.hash)
        // Seulement pendant la vérification : ne change jamais une étape déjà décidée (enregistrement en cours…)
        setStage((current) => (current === 'checking' ? (data.user && !hashRefused ? 'form' : 'expired') : current))
      })
      .catch(() => {
        if (!cancelled) setStage((current) => (current === 'checking' ? 'expired' : current))
      })
    return () => {
      cancelled = true
    }
  }, [hasToken, linkRefused])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (isSaving) return
    setErrorMessage(null)

    if (password.length < NEW_PASSWORD_MIN_LENGTH) {
      setErrorMessage(t('password.tooShort', { min: NEW_PASSWORD_MIN_LENGTH }))
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage(t('password.mismatch'))
      return
    }

    setIsSaving(true)
    const supabase = createClient()
    try {
      // 1. Le lien de l'e-mail ouvre la session (une seule fois)
      if (hasToken && tokenHash && !tokenUsed.current) {
        const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
        if (verifyError) {
          if (isResetNetworkError(verifyError)) setErrorMessage(t('password.networkError'))
          else setStage('expired')
          return
        }
        tokenUsed.current = true
        // Lien utilisé : retiré de l'adresse (un rechargement de la page garde la session, sans le lien)
        window.history.replaceState(null, '', NEW_PASSWORD_PATH)
      }

      // 2. Nouveau mot de passe
      const { data, error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        const problem = classifyNewPasswordError(updateError)
        if (problem === 'link') setStage('expired')
        else setErrorMessage(t(PROBLEM_MESSAGES[problem]))
        return
      }

      // 3. Connectée : vers l'accueil (ou la fin de l'inscription si le profil n'est pas terminé)
      setStage('saved')
      let target = '/discover'
      const userId = data.user?.id
      if (userId) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('is_profile_completed')
          .eq('id', userId)
          .maybeSingle<{ is_profile_completed: boolean }>()
        if (!profile || !profile.is_profile_completed) target = '/onboarding'
      }
      router.replace(target)
      router.refresh()
    } catch (error) {
      setErrorMessage(t(isResetNetworkError(error) ? 'password.networkError' : 'password.genericError'))
    } finally {
      setIsSaving(false)
    }
  }

  if (stage === 'checking') {
    return (
      <div data-testid="new-password-checking" className="flex flex-col items-center justify-center py-20 text-stone-400 gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#E05A47]" />
        <span className="text-xs">{t('password.checking')}</span>
      </div>
    )
  }

  if (stage === 'expired') {
    return (
      <>
        <AuthHeader title={t('password.newTitle')} subtitle={t('password.newSubtitle')} />
        <div
          role="alert"
          data-testid="new-password-expired"
          className="p-5 rounded-2xl bg-amber-950/30 border border-amber-500/30 text-center space-y-3"
        >
          <Link2Off className="w-7 h-7 text-amber-400 mx-auto" />
          <h2 className="text-base font-bold text-white">{t('password.expiredTitle')}</h2>
          <p className="text-xs text-stone-300 leading-relaxed">{t('password.expiredText')}</p>
          <Link
            href={FORGOT_PASSWORD_PATH}
            data-testid="new-password-resend"
            style={{ background: 'var(--app-button-gradient)' }}
            className="inline-flex w-full items-center justify-center min-h-[48px] px-5 rounded-2xl text-sm font-semibold text-white border border-white/10 shadow-lg shadow-black/20 hover:opacity-95 active:scale-[0.98] transition-all"
          >
            {t('password.resend')}
          </Link>
        </div>
        <BackToLogin label={t('password.backToLogin')} />
      </>
    )
  }

  if (stage === 'saved') {
    return (
      <div data-testid="new-password-saved" role="status" className="flex flex-col items-center justify-center py-20 text-center gap-3">
        <CheckCircle2 className="w-8 h-8 text-emerald-400" />
        <p className="text-sm text-emerald-300 font-semibold">{t('password.saved')}</p>
        <Loader2 className="w-5 h-5 animate-spin text-stone-500" />
      </div>
    )
  }

  return (
    <>
      <AuthHeader title={t('password.newTitle')} subtitle={t('password.newSubtitle')} />

      {errorMessage && (
        <div
          role="alert"
          data-testid="new-password-error"
          className="mb-4 p-3.5 rounded-2xl bg-red-950/50 border border-red-500/30 text-xs text-red-300 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          label={t('password.newLabel')}
          type="password"
          autoComplete="new-password"
          placeholder={t('password.newPlaceholder', { min: NEW_PASSWORD_MIN_LENGTH })}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
            setErrorMessage(null)
          }}
          minLength={NEW_PASSWORD_MIN_LENGTH}
          required
          leftIcon={<Lock className="w-4 h-4" />}
          data-testid="new-password-input"
        />
        <Input
          label={t('password.confirmLabel')}
          type="password"
          autoComplete="new-password"
          placeholder={t('password.confirmPlaceholder')}
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value)
            setErrorMessage(null)
          }}
          minLength={NEW_PASSWORD_MIN_LENGTH}
          required
          leftIcon={<Lock className="w-4 h-4" />}
          data-testid="new-password-confirm"
        />

        <Button
          type="submit"
          size="lg"
          className="w-full mt-2"
          disabled={isSaving}
          leftIcon={isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
          data-testid="new-password-submit"
        >
          {t('password.save')}
        </Button>
      </form>

      <BackToLogin label={t('password.backToLogin')} />
    </>
  )
}

function BackToLogin({ label }: { label: string }) {
  return (
    <p className="text-center mt-6">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 text-xs text-[#E05A47] hover:text-[#F59E0B] font-semibold transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
        {label}
      </Link>
    </p>
  )
}

export default function NewPasswordPage() {
  const { t } = useI18n()
  return (
    <AuthPageShell>
      <Suspense
        fallback={
          <div className="flex flex-col items-center justify-center py-20 text-stone-400 gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#E05A47]" />
            <span className="text-xs">{t('password.checking')}</span>
          </div>
        }
      >
        <NewPasswordForm />
      </Suspense>
    </AuthPageShell>
  )
}
