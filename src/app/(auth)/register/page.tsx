'use client'

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { AuthHeader } from '@/components/auth/AuthHeader'
import { GoogleButton } from '@/components/auth/GoogleButton'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { useI18n } from '@/components/i18n/I18nProvider'
import { Mail, Lock, Calendar, AlertCircle, UserPlus, ChevronDown } from 'lucide-react'
import { isAtLeast18YearsOld, getMaxBirthdateAllowed, calculateAge } from '@/lib/utils/age'
import { readSignupGender, SIGNUP_GENDER_METADATA_KEY } from '@/lib/auth/signupGender'
import { isThisDeviceBanned } from '@/lib/device'
import {
  INVITE_CODE_METADATA_KEY,
  inviteCodeFromLocation,
  normalizeInviteCode,
  readPendingInviteCode,
  savePendingInviteCode,
} from '@/lib/referral'
import { savePendingTermsAcceptance, termsAcceptanceMetadata } from '@/lib/legal/consent'
import { TermsCheckbox } from '@/components/legal/TermsCheckbox'
import { CountryFilterSheet } from '@/components/gallery/CountryFilterSheet'
import { CountryFlag } from '@/components/gallery/CountryFlag'
import { countryName } from '@/lib/utils/country'
import type { MessageKey } from '@/lib/i18n/translate'
import {
  DEFAULT_SIGNUP_COUNTRY,
  SIGNUP_COUNTRY_METADATA_KEY,
  fetchDetectedCountry,
  readPendingSignupCountry,
  savePendingSignupCountry,
} from '@/lib/auth/signupCountry'

// Valeurs gardées dans ce navigateur (genre choisi, code d'invitation) : lues seulement côté navigateur
const noSubscribe = () => () => {}
const readInitialInviteCode = () => inviteCodeFromLocation() || readPendingInviteCode()

export default function RegisterPage() {
  const router = useRouter()
  const supabase = createClient()
  const { t, locale } = useI18n()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [birthdate, setBirthdate] = useState('')
  // Pays de résidence : choisi ici, sinon celui déjà choisi dans ce navigateur, sinon celui de la connexion,
  // sinon la RD Congo. Il sert aux deux inscriptions (Google et e-mail).
  const pendingCountry = useSyncExternalStore(noSubscribe, readPendingSignupCountry, () => null)
  const [detectedCountry, setDetectedCountry] = useState<string | null>(null)
  const [chosenCountry, setChosenCountry] = useState<string | null>(null)
  const [isCountrySheetOpen, setIsCountrySheetOpen] = useState(false)
  const country = chosenCountry ?? pendingCountry ?? detectedCountry ?? DEFAULT_SIGNUP_COUNTRY

  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [ageError, setAgeError] = useState<string | null>(null)

  // Code d'invitation (femmes et hommes) : rempli tout seul avec le lien d'une marraine ou d'un parrain, facultatif.
  // Le serveur ne le lit qu'une fois, à la création du profil (parrainage_femmes.sql, parrainage_hommes.sql).
  const signupGender = useSyncExternalStore(noSubscribe, readSignupGender, () => null)
  const initialInviteCode = useSyncExternalStore(noSubscribe, readInitialInviteCode, () => '')
  const [inviteInput, setInviteInput] = useState<string | null>(null)
  const inviteValue = inviteInput ?? initialInviteCode
  const [inviteError, setInviteError] = useState<string | null>(null)
  // La case du code est en haut de la page : en cas d'erreur, on y ramène la personne
  const inviteInputRef = useRef<HTMLInputElement>(null)

  // Case obligatoire « 18 ans ou plus + conditions + confidentialité » (Google et e-mail)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [termsError, setTermsError] = useState<string | null>(null)
  const termsRef = useRef<HTMLInputElement>(null)

  /** false (et message sous la case) tant que la case n'est pas cochée. */
  const requireTerms = (): boolean => {
    if (acceptedTerms) return true
    setTermsError(t('common.acceptRequired'))
    termsRef.current?.focus()
    termsRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    return false
  }

  // Pays de la connexion : proposé en premier dans la liste (et choisi si rien d'autre ne l'est)
  useEffect(() => {
    let active = true
    void fetchDetectedCountry().then((code) => {
      if (active) setDetectedCountry(code)
    })
    return () => {
      active = false
    }
  }, [])

  const chooseCountry = (code: string | null) => {
    if (!code) return
    setChosenCountry(code)
    // Gardé pour l'inscription Google (écrit sur le profil à sa création)
    savePendingSignupCountry(code)
  }

  // Lien « /register?code=XXXXXX » : le code est gardé (inscription Google comprise)
  useEffect(() => {
    const fromLink = inviteCodeFromLocation()
    if (fromLink) savePendingInviteCode(fromLink)
  }, [])

  const handleInviteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.toUpperCase()
    setInviteInput(value)
    setInviteError(null)
    // Gardé pour l'inscription Google aussi (le code est joint au compte avant la création du profil)
    savePendingInviteCode(value)
  }

  /** null : code vide ou valide ; sinon le message d'erreur à afficher. */
  const checkInviteCode = async (): Promise<string | null> => {
    if (!inviteValue.trim()) return null
    const code = normalizeInviteCode(inviteValue)
    if (!code) return t('register.inviteInvalid')
    // Homme : code d'un homme ; femme : code d'une femme vérifiée ou d'un homme (règle du serveur)
    const { data, error } = await supabase.rpc('check_signup_invite_code', { p_code: code, p_gender: signupGender })
    // Vérification impossible (réseau) : on laisse passer, le serveur ignore un code inconnu
    if (error) return null
    return data ? null : t('register.inviteInvalid')
  }

  const handleInviteBlur = async () => {
    setInviteError(await checkInviteCode())
  }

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

    // 0. Case des conditions cochée
    if (!requireTerms()) return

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
      // Code d'invitation tapé mais inconnu : on le dit avant de créer le compte
      const inviteProblem = await checkInviteCode()
      if (inviteProblem) {
        setInviteError(inviteProblem)
        setIsLoading(false)
        inviteInputRef.current?.focus()
        return
      }
      const inviteCode = normalizeInviteCode(inviteValue)

      // Appareil bloqué lors d'un bannissement : pas de nouveau compte depuis ce navigateur
      if (await isThisDeviceBanned(supabase)) {
        setErrorMessage(t('auth.deviceBlocked'))
        setIsLoading(false)
        return
      }

      const redirectOrigin =
        typeof window !== 'undefined' ? window.location.origin : process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

      // Genre choisi avant l'inscription : copié dans le compte pour être retrouvé
      // même si le lien de confirmation est ouvert dans un autre navigateur (valeur lue plus haut).

      // Inscription Supabase avec stockage de la date de naissance dans les métadonnées
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${redirectOrigin}/auth/callback`,
          data: {
            birthdate: birthdate,
            [SIGNUP_COUNTRY_METADATA_KEY]: country,
            ...(signupGender && { [SIGNUP_GENDER_METADATA_KEY]: signupGender }),
            // Lu une seule fois par le serveur, à la création du profil
            ...(inviteCode && { [INVITE_CODE_METADATA_KEY]: inviteCode }),
            // Trace de la case cochée (date + version des textes)
            ...termsAcceptanceMetadata(),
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

        {/* Code d'invitation d'une marraine ou d'un parrain : facultatif, saisi seulement à l'inscription.
            Placé avant le bouton Google pour servir aux deux inscriptions (Google et e-mail) :
            pré-rempli si le code est connu (lien ou /installer), sinon tapé à la main (iPhone : l'appli
            installée ne voit pas le stockage de Safari). */}
        <div className="mb-6" data-testid="register-invite">
          <Input
            ref={inviteInputRef}
            label={t('register.inviteLabel')}
            aria-label={t('register.inviteLabel')}
            type="text"
            dir="ltr"
            placeholder={t('register.invitePlaceholder')}
            value={inviteValue}
            onChange={handleInviteChange}
            onBlur={() => void handleInviteBlur()}
            maxLength={16}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            error={inviteError || undefined}
            hint={!inviteError ? t(signupGender === 'male' ? 'register.inviteHintMale' : 'register.inviteHint') : undefined}
            leftIcon={<UserPlus className="w-4 h-4" />}
            className="font-mono tracking-[0.12em]"
            data-testid="register-invite-input"
          />
        </div>

        {/* Pays de résidence : vaut pour Google et pour l'e-mail, donc placé avant les deux.
            Liste de tous les pays avec recherche ; le pays de la connexion est proposé en premier. */}
        <div className="mb-5 space-y-1.5" data-testid="register-country">
          <span id="register-country-label" className="block text-xs font-semibold text-stone-300">
            {t('register.countryLabel')}
          </span>
          <button
            type="button"
            onClick={() => setIsCountrySheetOpen(true)}
            aria-labelledby="register-country-label"
            aria-haspopup="dialog"
            className="flex w-full items-center gap-3 px-4 py-3 rounded-2xl bg-stone-900 border border-stone-800 text-stone-200 text-sm text-start focus:outline-none focus:border-[#E05A47] cursor-pointer touch-manipulation"
            data-testid="register-country-button"
            data-country={country}
          >
            <CountryFlag code={country} round className="h-5 w-5" />
            <span className="min-w-0 flex-1 truncate">{countryName(country, locale, (key) => t(key as MessageKey))}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" />
          </button>
          <p className="text-[10px] text-stone-400">{t('register.countryHint')}</p>
        </div>
        {isCountrySheetOpen && (
          // Thème sombre de l'appli, comme cette page
          <div data-theme="black-orange">
            <CountryFilterSheet
              variant="signup"
              value={country}
              detected={detectedCountry}
              onSelect={chooseCountry}
              onClose={() => setIsCountrySheetOpen(false)}
            />
          </div>
        )}

        {/* Case obligatoire : vaut pour Google et pour l'e-mail, donc placée avant les deux */}
        <div className="mb-5">
          <TermsCheckbox
            ref={termsRef}
            checked={acceptedTerms}
            onChange={(checked) => {
              setAcceptedTerms(checked)
              if (checked) setTermsError(null)
            }}
            error={termsError}
            tone="dark"
          />
        </div>

        {/* Bouton Google OAuth */}
        <div className="mb-6">
          <GoogleButton
            text={t('register.google')}
            onBeforeStart={() => {
              if (!requireTerms()) return false
              // Gardés le temps de passer par Google, puis écrits au début de l'onboarding
              savePendingTermsAcceptance()
              savePendingSignupCountry(country)
              return true
            }}
          />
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
