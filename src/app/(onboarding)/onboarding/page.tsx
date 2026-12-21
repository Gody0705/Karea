'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Camera,
  Check,
  Clock,
  ImagePlus,
  Loader2,
  LogOut,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { clearSignupGender, getPendingSignupGender, type SignupGender } from '@/lib/auth/signupGender'
import { attachPendingInviteCode, clearPendingInviteCode } from '@/lib/referral'
import { clearPendingSignupCountry, resolveSignupCountry } from '@/lib/auth/signupCountry'
import { acceptTermsNow, attachPendingTermsAcceptance } from '@/lib/legal/consent'
import { TermsCheckbox } from '@/components/legal/TermsCheckbox'
import { signOutAndGoOffline } from '@/lib/auth/signOut'
import {
  FIRST_NAME_MAX,
  ONBOARDING_PROFILE_COLUMNS,
  fetchOnboardingVerification,
  isValidFirstName,
  markOnboardingChecked,
  nextOnboardingStep,
  numberedSteps,
  postponeOnboarding,
  suggestedFirstName,
  type OnboardingProfile,
  type OnboardingStep,
} from '@/lib/onboarding/steps'
import { publishAvatarChange } from '@/lib/photos/avatarSync'
import { toFriendlyPhotoError, updateMainPhoto } from '@/lib/photos/profilePhotos'
import { PHOTO_ACCEPT_ATTR, validateImageFile, type CropArea } from '@/lib/photos/imageProcessing'
import { AvatarCropper } from '@/components/photos/AvatarCropper'
import { PhotoRulesReminder } from '@/components/photos/PhotoRulesReminder'
import { BIG_PRIMARY_BUTTON, SelfieCamera } from '@/components/verification/SelfieCamera'
import { pendingVerificationText, requestAutoVerification, verificationReason } from '@/lib/verification'
import type { Database, MyVerification } from '@/types/database'

type Client = ReturnType<typeof createClient>

interface OnboardingData {
  user: SupabaseUser
  profile: OnboardingProfile | null
  verification: MyVerification | null
  /** Compte sans profil qui n'a jamais coché la case des conditions (ex. compte Google créé depuis /login) */
  needsTerms: boolean
}

const LATER_BUTTON =
  'w-full min-h-12 py-3 rounded-2xl text-base font-semibold text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] cursor-pointer touch-manipulation disabled:opacity-50'

/** Pseudo provisoire (User_XXXXXX) : l'étape « prénom » le remplace juste après. */
const placeholderFirstName = (user: SupabaseUser) => `User_${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

/** Profil créé au début de l'inscription guidée ; le pays vient de resolveSignupCountry (choix, connexion ou RD Congo). */
function buildProfile(user: SupabaseUser, gender: SignupGender, country: string): Database['public']['Tables']['profiles']['Insert'] {
  return {
    id: user.id,
    first_name: placeholderFirstName(user),
    gender,
    country,
    is_profile_completed: true,
    status: 'online',
    last_seen_at: new Date().toISOString(),
  }
}

async function fetchProfile(supabase: Client, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select(ONBOARDING_PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle<OnboardingProfile>()
  if (error) throw error
  return data
}

/** Compte, profil et (femmes) statut de vérification ; null si personne n'est connecté. */
async function fetchOnboardingData(supabase: Client): Promise<OnboardingData | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  let profile = await fetchProfile(supabase, user.id)

  // Case « 18 ans ou plus + conditions + confidentialité » : obligatoire avant de créer le profil.
  // Cochée sur /register avant Google : écrite maintenant dans le compte ; sinon, demandée ici.
  if (!profile && !(await attachPendingTermsAcceptance(supabase, user))) {
    return { user, profile: null, verification: null, needsTerms: true }
  }

  // Genre choisi avant l'inscription : profil créé tout de suite, sans redemander le genre
  const pendingGender = profile ? null : getPendingSignupGender(user)
  if (pendingGender) {
    // Code d'invitation d'une marraine : joint au compte AVANT la création du profil (seul moment où il est lu)
    if (pendingGender === 'female') await attachPendingInviteCode(supabase, user)
    const { error } = await supabase
      .from('profiles')
      // Ne crée le profil que s'il n'existe pas : un genre déjà enregistré n'est jamais modifié
      .upsert(buildProfile(user, pendingGender, await resolveSignupCountry(user)), { onConflict: 'id', ignoreDuplicates: true })
    if (error) console.error('[onboarding] Enregistrement automatique du genre impossible :', error.message)
    profile = await fetchProfile(supabase, user.id)
  }
  if (profile?.gender) {
    clearSignupGender()
    clearPendingInviteCode()
    clearPendingSignupCountry()
  }

  const verification = await fetchOnboardingVerification(supabase, profile)
  return { user, profile, verification, needsTerms: false }
}

/**
 * Inscription guidée, un écran par étape : prénom, photo de profil, puis selfie de vérification pour
 * les femmes. L'étape se déduit du compte : on reprend toujours là où on s'était arrêté.
 */
export default function OnboardingPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [data, setData] = useState<OnboardingData | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [isAutoChecking, setIsAutoChecking] = useState(false)
  // Selfie envoyé : écran final (vérifiée, ou en attente d'un contrôle) avant d'entrer dans l'application
  const [finished, setFinished] = useState<MyVerification | null>(null)

  const applyResult = useCallback(
    (result: OnboardingData | null) => {
      if (result) setData(result)
      else router.replace('/login')
    },
    [router]
  )

  // Relecture après chaque étape enregistrée (ou « Réessayer »)
  const load = useCallback(async () => {
    try {
      applyResult(await fetchOnboardingData(supabase))
    } catch (err) {
      console.error('[onboarding] Chargement impossible :', err)
      setLoadFailed(true)
    }
  }, [supabase, applyResult])

  useEffect(() => {
    let cancelled = false
    fetchOnboardingData(supabase)
      .then((result) => {
        if (!cancelled) applyResult(result)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('[onboarding] Chargement impossible :', err)
        setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [supabase, applyResult])

  const step: OnboardingStep | null = data ? nextOnboardingStep(data.profile, data.verification) : null

  // Tout est fait : entrée dans l'application
  useEffect(() => {
    if (step === 'done' && !finished && data) {
      markOnboardingChecked(data.user.id)
      router.replace('/discover')
    }
  }, [step, finished, data, router])

  const goLater = () => {
    if (!data?.profile) return
    postponeOnboarding(data.user.id, data.profile.gender)
    markOnboardingChecked(data.user.id)
    router.replace('/discover')
  }

  const enterApp = () => {
    if (data) markOnboardingChecked(data.user.id)
    router.replace('/discover')
  }

  const logout = async () => {
    markOnboardingChecked(null)
    await signOutAndGoOffline(supabase)
    router.replace('/login')
  }

  // Selfie enregistré : analyse automatique côté serveur (quelques secondes), puis relecture du statut
  const handleSelfieUploaded = async () => {
    if (!data) return
    setIsAutoChecking(true)
    await requestAutoVerification()
    try {
      const verification = await fetchOnboardingVerification(supabase, data.profile)
      setData({ ...data, verification })
      if (verification && (verification.status === 'verified' || verification.status === 'pending')) setFinished(verification)
    } catch (err) {
      console.error('[onboarding] Relecture du statut impossible :', err)
      setFinished({ ...(data.verification as MyVerification), status: 'pending' })
    } finally {
      setIsAutoChecking(false)
    }
  }

  if (loadFailed) {
    return (
      <Screen locale={locale} dir={dir}>
        <div className="flex-1 flex flex-col items-center justify-center gap-6 text-center">
          <AlertCircle className="w-14 h-14 text-red-500" />
          <p className="text-lg font-bold">{t('onboarding.loadError')}</p>
          <button
            type="button"
            onClick={() => {
              setLoadFailed(false)
              void load()
            }}
            className={BIG_PRIMARY_BUTTON}
            data-testid="onboarding-retry"
          >
            <RefreshCw className="w-5 h-5" />
            {t('onboarding.retry')}
          </button>
        </div>
      </Screen>
    )
  }

  if (!data || !step || (step === 'done' && !finished)) {
    return (
      <Screen locale={locale} dir={dir}>
        <div className="flex-1 flex items-center justify-center" data-testid="onboarding-loading">
          <Loader2 className="w-10 h-10 animate-spin text-[var(--app-primary)]" />
        </div>
      </Screen>
    )
  }

  if (finished) {
    const verified = finished.status === 'verified'
    return (
      <Screen locale={locale} dir={dir}>
        <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center" data-testid="onboarding-finished" data-status={finished.status}>
          <span
            className={`w-24 h-24 rounded-full flex items-center justify-center ${
              verified ? 'bg-sky-500/15 text-sky-500' : 'bg-amber-500/15 text-amber-500'
            }`}
          >
            {verified ? <BadgeCheck className="w-14 h-14" /> : <Clock className="w-14 h-14" />}
          </span>
          <h1 className="text-3xl font-extrabold">{t(verified ? 'onboarding.doneVerifiedTitle' : 'onboarding.donePendingTitle')}</h1>
          <p className="text-base leading-relaxed text-[var(--app-text-secondary)]">
            {verified ? t('onboarding.doneVerifiedText') : pendingVerificationText(finished, t)}
          </p>
        </div>
        <button type="button" onClick={enterApp} className={BIG_PRIMARY_BUTTON} data-testid="onboarding-start">
          {t('onboarding.start')}
          <ArrowRight className="w-5 h-5 rtl:rotate-180" />
        </button>
      </Screen>
    )
  }

  // Avant tout : la case obligatoire (compte qui ne l'a jamais cochée)
  if (data.needsTerms) {
    return (
      <Screen locale={locale} dir={dir}>
        <header className="flex items-center justify-end pb-6">
          <button
            type="button"
            onClick={logout}
            aria-label={t('onboarding.logout')}
            title={t('onboarding.logout')}
            className="w-11 h-11 shrink-0 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-muted)] flex items-center justify-center cursor-pointer"
            data-testid="onboarding-logout"
          >
            <LogOut className="w-5 h-5 rtl:-scale-x-100" />
          </button>
        </header>
        <TermsStep supabase={supabase} onAccepted={load} />
      </Screen>
    )
  }

  const gender = data.profile?.gender ?? null
  const steps = numberedSteps(gender)
  const position = steps.indexOf(step) + 1

  return (
    <Screen locale={locale} dir={dir}>
      <header className="flex items-center gap-4 pb-6">
        <div className="flex-1 space-y-2">
          {position > 0 && (
            <>
              <p className="text-sm font-bold text-[var(--app-text-secondary)]" data-testid="onboarding-progress">
                {t('onboarding.stepOf', { current: position, total: steps.length })}
              </p>
              <div className="flex gap-1.5" aria-hidden="true">
                {steps.map((s, i) => (
                  <span
                    key={s}
                    className={`h-2 flex-1 rounded-full ${i < position ? 'bg-[var(--app-primary)]' : 'bg-[var(--app-border)]'}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={logout}
          aria-label={t('onboarding.logout')}
          title={t('onboarding.logout')}
          className="w-11 h-11 shrink-0 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-muted)] flex items-center justify-center cursor-pointer"
          data-testid="onboarding-logout"
        >
          <LogOut className="w-5 h-5 rtl:-scale-x-100" />
        </button>
      </header>

      {step === 'gender' && (
        <GenderStep
          supabase={supabase}
          user={data.user}
          onSaved={(chosen) => (chosen === 'female' ? router.push('/onboarding/women') : load())}
        />
      )}
      {step === 'name' && <NameStep key="name" supabase={supabase} user={data.user} onSaved={load} />}
      {step === 'photo' && data.profile && (
        <PhotoStep key="photo" supabase={supabase} userId={data.user.id} profile={data.profile} onSaved={load} onLater={goLater} />
      )}
      {step === 'selfie' && data.verification && (
        <SelfieStep
          key="selfie"
          userId={data.user.id}
          verification={data.verification}
          isAutoChecking={isAutoChecking}
          onUploaded={handleSelfieUploaded}
          onLater={goLater}
        />
      )}
    </Screen>
  )
}

function Screen({ locale, dir, children }: { locale: string; dir: 'ltr' | 'rtl'; children: React.ReactNode }) {
  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-dvh w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col px-5 pt-5 pb-8"
    >
      {children}
    </main>
  )
}

function StepTitle({ icon: Icon, title, hint }: { icon: typeof Camera; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center text-center gap-3 pb-6 [@media(max-height:700px)]:pb-4">
      {/* Petits écrans : l'icône décorative laisse la place aux boutons */}
      <span className="[@media(max-height:700px)]:hidden w-16 h-16 rounded-full bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center">
        <Icon className="w-8 h-8" />
      </span>
      <h1 className="text-3xl font-extrabold tracking-tight rtl:tracking-normal">{title}</h1>
      {hint && <p className="text-base text-[var(--app-text-secondary)]">{hint}</p>}
    </div>
  )
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="flex items-start gap-2 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-500">
      <AlertCircle className="w-5 h-5 shrink-0" />
      <span>{message}</span>
    </p>
  )
}

/** Tout premier écran pour un compte qui n'a jamais coché la case des conditions (ex. Google depuis /login). */
function TermsStep({ supabase, onAccepted }: { supabase: Client; onAccepted: () => unknown }) {
  const { t } = useI18n()
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const save = async () => {
    if (!checked) {
      setError(t('common.acceptRequired'))
      return
    }
    setIsSaving(true)
    setError(null)
    if (!(await acceptTermsNow(supabase))) {
      setError(t('onboarding.saveFailed'))
      setIsSaving(false)
      return
    }
    await onAccepted()
  }

  return (
    <div className="flex-1 flex flex-col" data-testid="onboarding-step-terms">
      <StepTitle icon={ScrollText} title={t('onboarding.termsTitle')} hint={t('onboarding.termsHint')} />
      <TermsCheckbox
        checked={checked}
        onChange={(value) => {
          setChecked(value)
          if (value) setError(null)
        }}
        error={error}
        tone="app"
      />
      <div className="mt-auto pt-6">
        <button type="button" onClick={() => void save()} disabled={isSaving} className={BIG_PRIMARY_BUTTON} data-testid="onboarding-terms-next">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
          {t('common.continue')}
          <ArrowRight className="w-5 h-5 rtl:rotate-180" />
        </button>
      </div>
    </div>
  )
}

/** Avant les étapes : genre, seulement si le compte n'en a pas encore (inscription Google, ancien compte…). */
function GenderStep({
  supabase,
  user,
  onSaved,
}: {
  supabase: Client
  user: SupabaseUser
  onSaved: (gender: SignupGender) => unknown
}) {
  const { t } = useI18n()
  const [gender, setGender] = useState<SignupGender | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!gender) return
    setIsSaving(true)
    setError(null)
    // Code d'invitation d'une marraine : joint au compte AVANT la création du profil (seul moment où il est lu)
    if (gender === 'female') await attachPendingInviteCode(supabase, user)
    const { error: saveError } = await supabase
      .from('profiles')
      .upsert(buildProfile(user, gender, await resolveSignupCountry(user)), { onConflict: 'id', ignoreDuplicates: true })
    if (saveError) {
      setError(t('onboarding.saveFailed'))
      setIsSaving(false)
      return
    }
    clearSignupGender()
    clearPendingInviteCode()
    clearPendingSignupCountry()
    await onSaved(gender)
  }

  const options: { value: SignupGender; emoji: string; label: string; selected: string }[] = [
    { value: 'female', emoji: '👩', label: t('onboarding.female'), selected: 'border-rose-500 bg-rose-500/10' },
    { value: 'male', emoji: '👨', label: t('onboarding.male'), selected: 'border-blue-500 bg-blue-500/10' },
  ]

  return (
    <div className="flex-1 flex flex-col" data-testid="onboarding-step-gender">
      <StepTitle icon={UserRound} title={t('onboarding.genderTitle')} />
      <div className="grid grid-cols-2 gap-3">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setGender(option.value)}
            aria-pressed={gender === option.value}
            className={`relative min-h-36 rounded-3xl border-2 flex flex-col items-center justify-center gap-3 cursor-pointer touch-manipulation transition-colors ${
              gender === option.value ? option.selected : 'border-[var(--app-border)] bg-[var(--app-surface)]'
            }`}
            data-testid={`onboarding-gender-${option.value}`}
          >
            <span className="text-5xl" aria-hidden="true">
              {option.emoji}
            </span>
            <span className="text-lg font-bold">{option.label}</span>
            {gender === option.value && (
              <span className="absolute top-3 end-3 w-6 h-6 rounded-full bg-[var(--app-primary)] text-white flex items-center justify-center">
                <Check className="w-4 h-4 stroke-[3]" />
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="mt-4 flex items-start gap-2 text-sm text-amber-500">
        <ShieldAlert className="w-5 h-5 shrink-0" />
        <span>{t('onboarding.genderLocked')}</span>
      </p>

      <div className="mt-auto pt-8 space-y-3">
        <ErrorLine message={error} />
        <button
          type="button"
          onClick={save}
          disabled={!gender || isSaving}
          className={BIG_PRIMARY_BUTTON}
          data-testid="onboarding-next"
        >
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
          {t('onboarding.next')}
          {!isSaving && <ArrowRight className="w-5 h-5 rtl:rotate-180" />}
        </button>
      </div>
    </div>
  )
}

/** Étape 1 : prénom (obligatoire) */
function NameStep({ supabase, user, onSaved }: { supabase: Client; user: SupabaseUser; onSaved: () => Promise<void> }) {
  const { t } = useI18n()
  const [name, setName] = useState(() => suggestedFirstName(user))
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const value = name.trim().replace(/\s+/g, ' ')
    if (!isValidFirstName(value)) {
      setError(t('onboarding.nameInvalid'))
      return
    }
    setIsSaving(true)
    setError(null)
    const { error: saveError } = await supabase
      .from('profiles')
      .update({ first_name: value, updated_at: new Date().toISOString() })
      .eq('id', user.id)
    if (saveError) {
      setError(t('onboarding.saveFailed'))
      setIsSaving(false)
      return
    }
    await onSaved()
  }

  return (
    <form onSubmit={save} className="flex-1 flex flex-col" data-testid="onboarding-step-name" noValidate>
      <StepTitle icon={UserRound} title={t('onboarding.nameTitle')} hint={t('onboarding.nameHint')} />
      <label htmlFor="onboarding-first-name" className="sr-only">
        {t('onboarding.nameTitle')}
      </label>
      <input
        id="onboarding-first-name"
        name="first_name"
        type="text"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          if (error) setError(null)
        }}
        placeholder={t('onboarding.namePlaceholder')}
        maxLength={FIRST_NAME_MAX}
        autoComplete="given-name"
        autoCapitalize="words"
        enterKeyHint="next"
        className="w-full h-16 px-5 rounded-2xl bg-[var(--app-input-bg)] border-2 border-[var(--app-input-border)] focus:border-[var(--app-primary)] outline-none text-xl font-semibold text-center text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] placeholder:font-normal"
        data-testid="onboarding-name-input"
      />

      {/* Bouton juste sous le champ : reste visible au-dessus du clavier du téléphone */}
      <div className="pt-5 space-y-3">
        <ErrorLine message={error} />
        <button type="submit" disabled={isSaving || name.trim() === ''} className={BIG_PRIMARY_BUTTON} data-testid="onboarding-next">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
          {t('onboarding.next')}
          {!isSaving && <ArrowRight className="w-5 h-5 rtl:rotate-180" />}
        </button>
      </div>
    </form>
  )
}

/** Étape 2 : photo de profil (choisie dans le téléphone ou prise sur le moment, puis recadrée) */
function PhotoStep({
  supabase,
  userId,
  profile,
  onSaved,
  onLater,
}: {
  supabase: Client
  userId: string
  profile: OnboardingProfile
  onSaved: () => Promise<void>
  onLater: () => void
}) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cropError, setCropError] = useState<string | null>(null)

  const choose = () => inputRef.current?.click()

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      await validateImageFile(file)
      setCropError(null)
      setCropFile(file)
    } catch (err) {
      setError(toFriendlyPhotoError(err))
    }
  }

  const saveCrop = async (crop: CropArea) => {
    if (!cropFile) return
    setIsSaving(true)
    setCropError(null)
    try {
      const url = await updateMainPhoto(supabase, userId, cropFile, profile.avatar_url, crop)
      publishAvatarChange(userId, url)
      setCropFile(null)
      await onSaved()
    } catch (err) {
      setCropError(toFriendlyPhotoError(err))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col" data-testid="onboarding-step-photo">
      <StepTitle icon={ImagePlus} title={t('onboarding.photoTitle')} hint={t('onboarding.photoHint')} />

      <button
        type="button"
        onClick={choose}
        disabled={isSaving}
        aria-label={t('onboarding.photoPick')}
        className="mx-auto w-44 h-44 rounded-full border-4 border-dashed border-[var(--app-primary)] bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center cursor-pointer touch-manipulation"
        data-testid="onboarding-photo-circle"
      >
        <Camera className="w-16 h-16" />
      </button>

      <PhotoRulesReminder className="mx-auto mt-6 max-w-xs" />

      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
        data-testid="onboarding-photo-input"
      />

      <div className="mt-auto pt-8 space-y-3">
        <ErrorLine message={error} />
        <button type="button" onClick={choose} disabled={isSaving} className={BIG_PRIMARY_BUTTON} data-testid="onboarding-photo-pick">
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className="w-5 h-5" />}
          {t('onboarding.photoPick')}
        </button>
        <button type="button" onClick={onLater} disabled={isSaving} className={LATER_BUTTON} data-testid="onboarding-later">
          {t('verification.later')}
        </button>
      </div>

      {cropFile && (
        <AvatarCropper
          file={cropFile}
          isSaving={isSaving}
          error={cropError}
          onCancel={() => {
            if (!isSaving) setCropFile(null)
          }}
          onConfirm={saveCrop}
        />
      )}
    </div>
  )
}

/** Étape 3 (femmes) : selfie de vérification en direct */
function SelfieStep({
  userId,
  verification,
  isAutoChecking,
  onUploaded,
  onLater,
}: {
  userId: string
  verification: MyVerification
  isAutoChecking: boolean
  onUploaded: () => void
  onLater: () => void
}) {
  const { t } = useI18n()
  const reason = verificationReason(verification, t)

  if (isAutoChecking) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-5 text-center" data-testid="onboarding-auto-checking">
        <Loader2 className="w-16 h-16 animate-spin text-[var(--app-primary)]" />
        <h1 className="text-2xl font-extrabold">{t('verification.autoCheckingTitle')}</h1>
        <p className="text-base text-[var(--app-text-secondary)]">{t('verification.autoCheckingText')}</p>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col" data-testid="onboarding-step-selfie">
      <StepTitle icon={Camera} title={t('onboarding.selfieTitle')} hint={t('onboarding.selfieHint')} />

      {verification.status === 'rejected' && (
        <div
          className="mb-4 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 space-y-1"
          data-testid="onboarding-selfie-rejected"
        >
          <p className="text-sm font-bold text-red-500">
            {verification.reason_code === 'profile_photo_changed' ? t('verification.reverifyTitle') : t('verification.rejectedText')}
          </p>
          {reason && <p className="text-sm text-[var(--app-text-primary)] whitespace-pre-line">{reason}</p>}
        </div>
      )}

      <SelfieCamera userId={userId} onUploaded={onUploaded} compact />

      <div className="pt-3">
        <button type="button" onClick={onLater} className={LATER_BUTTON} data-testid="onboarding-later">
          {t('verification.later')}
        </button>
      </div>
    </div>
  )
}
