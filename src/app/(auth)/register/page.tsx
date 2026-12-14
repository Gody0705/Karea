'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { AuthHeader } from '@/components/auth/AuthHeader'
import { GoogleButton } from '@/components/auth/GoogleButton'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { useI18n } from '@/components/i18n/I18nProvider'
import { Mail, Lock, Calendar, AlertCircle } from 'lucide-react'
import { isAtLeast18YearsOld, getMaxBirthdateAllowed, calculateAge } from '@/lib/utils/age'
import { readSignupGender, SIGNUP_GENDER_METADATA_KEY } from '@/lib/auth/signupGender'
import { isThisDeviceBanned } from '@/lib/device'

const COUNTRIES = [
  ['CD', '🇨🇩'],
  ['CI', '🇨🇮'],
  ['SN', '🇸🇳'],
  ['CM', '🇨🇲'],
  ['FR', '🇫🇷'],
  ['US', '🇺🇸'],
  ['BE', '🇧🇪'],
  ['CA', '🇨🇦'],
  ['CG', '🇨🇬'],
  ['GA', '🇬🇦'],
  ['BJ', '🇧🇯'],
  ['TG', '🇹🇬'],
  ['ML', '🇲🇱'],
  ['GN', '🇬🇳'],
  ['BF', '🇧🇫'],
] as const

export default function RegisterPage() {
  const router = useRouter()
  const supabase = createClient()
  const { t } = useI18n()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [birthdate, setBirthdate] = useState('')
  const [country, setCountry] = useState('CD')

  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [ageError, setAgeError] = useState<string | null>(null)

  // Validation de l'âge en temps réel à la modification de la date
  const handleBirthdateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedDate = e.target.value
    setBirthdate(selectedDate)

    if (selectedDate) {
      if (!isAtLeast18YearsOld(selectedDate)) {
        const calculatedAge = calculateAge(selectedDate)
        setAgeError(t('register.ageErrorDetected', { age: calculatedAge >= 0 ? calculatedAge : 0 }))
      } else {
        setAgeError(null)
      }
    } else {
      setAgeError(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    // 1. Validation de l'âge (18 ans minimum)
    if (!birthdate || !isAtLeast18YearsOld(birthdate)) {
      setAgeError(t('register.ageError'))
      return
    }

    // 2. Vérification des mots de passe
    if (password.length < 6) {
      setErrorMessage(t('register.passwordTooShort'))
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage(t('register.passwordMismatch'))
      return
    }

    setIsLoading(true)

    try {
      // Appareil bloqué lors d'un bannissement : pas de nouveau compte depuis ce navigateur
      if (await isThisDeviceBanned(supabase)) {
        setErrorMessage(t('auth.deviceBlocked'))
        setIsLoading(false)
        return
      }

      const redirectOrigin =
        typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

      // Genre choisi avant l'inscription : copié dans le compte pour être retrouvé
      // même si le lien de confirmation est ouvert dans un autre navigateur.
      const signupGender = readSignupGender()

      // Inscription Supabase avec stockage de la date de naissance dans les métadonnées
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${redirectOrigin}/auth/callback`,
          data: {
            birthdate: birthdate,
            country: country,
            ...(signupGender && { [SIGNUP_GENDER_METADATA_KEY]: signupGender }),
          },
        },
      })

      if (error) {
        if (error.message.includes('already registered')) {
          setErrorMessage(t('register.emailTaken'))
        } else {
          setErrorMessage(error.message)
        }
        setIsLoading(false)
        return
      }

      // Si l'utilisateur est créé et connecté immédiatement (confirmation email désactivée ou session active)
      if (data?.session) {
        router.push('/onboarding')
      } else {
        // Si confirmation d'email requise par le projet Supabase
        router.push('/login?message=check_email')
      }
    } catch {
      setErrorMessage(t('register.unexpectedError'))
      setIsLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#0D0B0B] text-stone-100 flex flex-col justify-center p-6 max-w-md mx-auto relative overflow-hidden">
      {/* Halos lumineux chaleureux */}
      <div className="absolute -top-32 -right-32 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -left-32 w-72 h-72 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full">
        <AuthHeader title={t('register.title')} subtitle={t('register.subtitle')} />

        {/* Bouton Google OAuth */}
        <div className="mb-6">
          <GoogleButton text={t('register.google')} />
        </div>

        {/* Séparateur */}
        <div className="relative flex items-center justify-center my-6">
          <div className="border-t border-stone-800 w-full" />
          <span className="bg-[#0D0B0B] px-3 text-xs text-stone-500 uppercase tracking-wider font-medium whitespace-nowrap rtl:tracking-normal">
            {t('auth.orEmail')}
          </span>
          <div className="border-t border-stone-800 w-full" />
        </div>

        {/* Formulaire d'inscription */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-red-950/50 border border-red-500/30 text-xs text-red-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <Input
            label={t('auth.emailLabel')}
            type="email"
            placeholder={t('auth.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            leftIcon={<Mail className="w-4 h-4" />}
          />

          {/* Date de naissance avec contrainte stricte des 18 ans */}
          <div className="space-y-1">
            <Input
              label={t('register.birthdateLabel')}
              type="date"
              max={getMaxBirthdateAllowed()}
              value={birthdate}
              onChange={handleBirthdateChange}
              required
              error={ageError || undefined}
              hint={!ageError ? t('register.birthdateHint') : undefined}
              leftIcon={<Calendar className="w-4 h-4" />}
            />
          </div>

          {/* Pays de résidence pour tarification locale */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-300">
              {t('register.countryLabel')}
            </label>
            <div className="relative">
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl bg-stone-900 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-[#E05A47] appearance-none cursor-pointer"
              >
                {COUNTRIES.map(([code, flag]) => (
                  <option key={code} value={code}>
                    {flag} {t(`countries.${code}`)}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[10px] text-stone-400">{t('register.countryHint')}</p>
          </div>

          <Input
            label={t('auth.passwordLabel')}
            type="password"
            placeholder={t('register.passwordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            leftIcon={<Lock className="w-4 h-4" />}
          />

          <Input
            label={t('register.confirmLabel')}
            type="password"
            placeholder={t('register.confirmPlaceholder')}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            leftIcon={<Lock className="w-4 h-4" />}
          />

          <Button
            type="submit"
            size="lg"
            className="w-full mt-2"
            isLoading={isLoading}
            disabled={!!ageError}
          >
            {t('register.submit')}
          </Button>
        </form>

        {/* Acceptation des conditions */}
        <p className="text-center text-[10px] text-stone-500 mt-4 leading-relaxed">
          {t.rich('register.legal', {
            terms: (chunk) => (
              <Link href="/legal#cgu" className="underline hover:text-stone-300">
                {chunk}
              </Link>
            ),
            privacy: (chunk) => (
              <Link href="/legal#confidentialite" className="underline hover:text-stone-300">
                {chunk}
              </Link>
            ),
          })}
        </p>

        {/* Lien de redirection vers connexion */}
        <p className="text-center text-xs text-stone-400 mt-6">
          {t('register.haveAccount')}{' '}
          <Link
            href="/login"
            className="text-[#E05A47] hover:text-[#F59E0B] font-semibold transition-colors"
          >
            {t('common.signIn')}
          </Link>
        </p>
      </div>
    </main>
  )
}
