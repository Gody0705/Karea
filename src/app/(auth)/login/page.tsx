'use client'

import React, { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { AuthHeader } from '@/components/auth/AuthHeader'
import { GoogleButton } from '@/components/auth/GoogleButton'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { useI18n } from '@/components/i18n/I18nProvider'
import { Mail, Lock, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { FORGOT_PASSWORD_PATH, RESET_EMAIL_HANDOFF_KEY } from '@/lib/auth/passwordReset'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()
  const { t } = useI18n()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  useEffect(() => {
    const message = searchParams.get('message')
    if (message === 'check_email') {
      setInfoMessage(t('login.checkEmail'))
    }
    // Après « Se déconnecter » (src/lib/auth/signOut.ts)
    if (message === 'signed_out') {
      setInfoMessage(t('login.signedOut'))
    }
    if (message === 'signed_out_partial') {
      setErrorMessage(t('login.signedOutPartial'))
    }
    // Session fermée depuis un autre appareil (« Se déconnecter de tous les appareils »)
    if (message === 'signed_out_elsewhere') {
      setInfoMessage(t('login.signedOutElsewhere'))
    }
    if (searchParams.get('error') === 'auth_failed') {
      setErrorMessage(t('login.authFailed'))
    }
  }, [searchParams, t])

  const [canResendEmail, setCanResendEmail] = useState(false)
  const [isResending, setIsResending] = useState(false)

  // « Mot de passe oublié ? » : l'e-mail déjà tapé est repris sur la page suivante (cet onglet seulement)
  const rememberEmailForReset = () => {
    try {
      if (email.trim()) window.sessionStorage.setItem(RESET_EMAIL_HANDOFF_KEY, email.trim())
      else window.sessionStorage.removeItem(RESET_EMAIL_HANDOFF_KEY)
    } catch {
      // Stockage indisponible (navigation privée) : la personne retape son e-mail
    }
  }

  const handleResendConfirmation = async () => {
    if (!email) {
      setErrorMessage(t('login.enterEmail'))
      return
    }
    setIsResending(true)
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
      })
      if (error) {
        setErrorMessage(error.message)
      } else {
        setInfoMessage(t('login.resent'))
        setErrorMessage(null)
      }
    } catch {
      setErrorMessage(t('login.resendFailed'))
    } finally {
      setIsResending(false)
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setCanResendEmail(false)
    setIsLoading(true)

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        const msg = error.message?.toLowerCase() || ''
        if (msg.includes('invalid login credentials') || msg.includes('invalid grant')) {
          setErrorMessage(t('login.invalidCredentials'))
        } else if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
          setErrorMessage(t('login.emailNotConfirmed'))
          setCanResendEmail(true)
        } else if (msg.includes('failed to fetch') || msg.includes('network')) {
          setErrorMessage(t('login.networkError'))
        } else {
          setErrorMessage(error.message)
        }
        setIsLoading(false)
        return
      }

      if (data?.user) {
        // Vérifier si le profil existe et est complété
        const { data: profile } = await supabase
          .from('profiles')
          .select('is_profile_completed')
          .eq('id', data.user.id)
          .maybeSingle<{ is_profile_completed: boolean }>()

        if (!profile || !profile.is_profile_completed) {
          router.push('/onboarding')
        } else {
          router.push('/discover')
        }
        router.refresh()
      }
    } catch {
      setErrorMessage(t('login.genericError'))
      setIsLoading(false)
    }
  }

  return (
    <div className="relative z-10 w-full">
      <AuthHeader title={t('login.title')} subtitle={t('login.subtitle')} />

      {/* Bouton Google OAuth */}
      <div className="mb-6">
        <GoogleButton text={t('login.google')} />
      </div>

      {/* Séparateur */}
      <div className="relative flex items-center justify-center my-6">
        <div className="border-t border-stone-800 w-full" />
        <span className="bg-[#0D0B0B] px-3 text-xs text-stone-500 uppercase tracking-wider font-medium whitespace-nowrap rtl:tracking-normal">
          {t('auth.orEmail')}
        </span>
        <div className="border-t border-stone-800 w-full" />
      </div>

      {/* Notifications d'information ou d'erreur */}
      {infoMessage && (
        <div className="mb-4 p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{infoMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mb-4 p-3.5 rounded-2xl bg-red-950/50 border border-red-500/30 text-xs text-red-300 flex flex-col gap-2">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
          {canResendEmail && (
            <button
              type="button"
              onClick={handleResendConfirmation}
              disabled={isResending}
              className="text-start text-xs text-[#E05A47] hover:underline font-semibold ps-6 cursor-pointer"
            >
              {isResending ? t('login.resending') : t('login.resend')}
            </button>
          )}
        </div>
      )}

      {/* Formulaire de connexion */}
      <form onSubmit={handleLogin} className="space-y-4">
        <Input
          label={t('auth.emailLabel')}
          type="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          leftIcon={<Mail className="w-4 h-4" />}
        />

        <Input
          label={t('auth.passwordLabel')}
          type="password"
          placeholder={t('login.passwordPlaceholder')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          leftIcon={<Lock className="w-4 h-4" />}
        />

        <div className="flex justify-end -mt-2">
          <Link
            href={FORGOT_PASSWORD_PATH}
            onClick={rememberEmailForReset}
            data-testid="login-forgot-password"
            className="text-xs text-[#E05A47] hover:text-[#F59E0B] font-semibold transition-colors"
          >
            {t('login.forgotPassword')}
          </Link>
        </div>

        <Button type="submit" size="lg" className="w-full mt-2" isLoading={isLoading}>
          {t('common.signIn')}
        </Button>
      </form>

      {/* Lien vers inscription */}
      <p className="text-center text-xs text-stone-400 mt-6">
        {t('login.noAccount')}{' '}
        <Link
          href="/register/gender"
          className="text-[#E05A47] hover:text-[#F59E0B] font-semibold transition-colors"
        >
          {t('login.createAccount')}
        </Link>
      </p>
    </div>
  )
}

export default function LoginPage() {
  const { t } = useI18n()

  return (
    <main className="min-h-screen bg-[#0D0B0B] text-stone-100 flex flex-col justify-center p-6 max-w-md mx-auto relative overflow-hidden">
      {/* Halos lumineux chaleureux */}
      <div className="absolute -top-32 -left-32 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-72 h-72 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

      <Suspense
        fallback={
          <div className="flex flex-col items-center justify-center py-20 text-stone-400 gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#E05A47]" />
            <span className="text-xs">{t('login.loadingPage')}</span>
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  )
}
