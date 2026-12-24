'use client'

import React, { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowLeft, Loader2, Mail, MailCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AuthHeader } from '@/components/auth/AuthHeader'
import { AuthPageShell } from '@/components/auth/AuthPageShell'
import { GoogleButton } from '@/components/auth/GoogleButton'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { useI18n } from '@/components/i18n/I18nProvider'
import {
  NEW_PASSWORD_PATH,
  PASSWORD_RESET_RESEND_SECONDS,
  RESET_EMAIL_HANDOFF_KEY,
  isPlausibleEmail,
  isResetNetworkError,
  normalizeEmail,
} from '@/lib/auth/passwordReset'

const noSubscription = () => () => {}

/** E-mail tapé sur la page de connexion juste avant de toucher « Mot de passe oublié ? ». */
function readHandoffEmail(): string {
  try {
    return window.sessionStorage.getItem(RESET_EMAIL_HANDOFF_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * « Mot de passe oublié » : envoie le lien de réinitialisation (Supabase resetPasswordForEmail).
 * Le message affiché est toujours le même, que l'adresse ait un compte ou non.
 */
export default function ForgotPasswordPage() {
  const { t } = useI18n()
  const handoffEmail = useSyncExternalStore(noSubscription, readHandoffEmail, () => '')
  const [typedEmail, setTypedEmail] = useState<string | null>(null)
  const email = typedEmail ?? handoffEmail

  const [isSending, setIsSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  // Attente avant un nouvel envoi pour la même adresse (Supabase bloque de toute façon côté serveur)
  const [cooldown, setCooldown] = useState<{ email: string; until: number } | null>(null)
  const [now, setNow] = useState(0)

  useEffect(() => {
    if (!cooldown) return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= cooldown.until) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const address = normalizeEmail(email)
  const secondsLeft =
    cooldown && cooldown.email === address ? Math.max(0, Math.ceil((cooldown.until - now) / 1000)) : 0
  const waiting = secondsLeft > 0

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (isSending || waiting) return

    if (!isPlausibleEmail(address)) {
      setErrorMessage(t('password.invalidEmail'))
      return
    }

    setErrorMessage(null)
    setIsSending(true)
    try {
      const supabase = createClient()
      const { error } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}${NEW_PASSWORD_PATH}`,
      })
      if (error && isResetNetworkError(error)) {
        setErrorMessage(t('password.networkError'))
        return
      }
      // Toute autre réponse (compte inconnu, envoi trop rapproché, panne d'envoi) : même message, rien n'est révélé
      const start = Date.now()
      setNow(start)
      setCooldown({ email: address, until: start + PASSWORD_RESET_RESEND_SECONDS * 1000 })
      setSent(true)
    } catch (error) {
      if (isResetNetworkError(error)) {
        setErrorMessage(t('password.networkError'))
      } else {
        const start = Date.now()
        setNow(start)
        setCooldown({ email: address, until: start + PASSWORD_RESET_RESEND_SECONDS * 1000 })
        setSent(true)
      }
    } finally {
      setIsSending(false)
    }
  }

  const buttonLabel = isSending
    ? t('password.sending')
    : !sent
      ? t('password.send')
      : waiting
        ? t('password.resendIn', { seconds: secondsLeft })
        : t('password.resend')

  return (
    <AuthPageShell>
      <AuthHeader title={t('password.forgotTitle')} subtitle={t('password.forgotSubtitle')} />

      {sent && (
        <div
          role="status"
          data-testid="forgot-sent"
          className="mb-4 p-3.5 rounded-2xl bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2.5"
        >
          <MailCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{t('password.sent')}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="forgot-error"
          className="mb-4 p-3.5 rounded-2xl bg-red-950/50 border border-red-500/30 text-xs text-red-300 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          label={t('auth.emailLabel')}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          onChange={(event) => {
            setTypedEmail(event.target.value)
            setErrorMessage(null)
          }}
          required
          leftIcon={<Mail className="w-4 h-4" />}
          data-testid="forgot-email"
        />

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={isSending || waiting}
          leftIcon={isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
          data-testid="forgot-submit"
        >
          <span className="tabular-nums">{buttonLabel}</span>
        </Button>
      </form>

      {/* Comptes créés avec Google : pas de mot de passe Karea */}
      <div
        data-testid="forgot-google"
        className="mt-8 p-4 rounded-2xl border border-stone-800 bg-stone-900/40 space-y-3"
      >
        <div>
          <p className="text-sm font-semibold text-stone-100">{t('password.googleTitle')}</p>
          <p className="text-xs text-stone-400 mt-1 leading-relaxed">{t('password.googleText')}</p>
        </div>
        <GoogleButton text={t('login.google')} />
      </div>

      <p className="text-center mt-6">
        <Link
          href="/login"
          data-testid="forgot-back"
          className="inline-flex items-center gap-1.5 text-xs text-[#E05A47] hover:text-[#F59E0B] font-semibold transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          {t('password.backToLogin')}
        </Link>
      </p>
    </AuthPageShell>
  )
}
