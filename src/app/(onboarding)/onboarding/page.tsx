'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useI18n } from '@/components/i18n/I18nProvider'
import { clearSignupGender, getPendingSignupGender, type SignupGender } from '@/lib/auth/signupGender'
import { Sparkles, User, AlertCircle, ArrowRight, ShieldAlert, Check, Lock } from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/** Pseudo par défaut unique, attribué UNIQUEMENT si le champ est laissé vide. */
const getDefaultFirstName = (user: SupabaseUser) => `User_${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

function buildProfile(
  user: SupabaseUser,
  gender: SignupGender,
  firstName: string
): Database['public']['Tables']['profiles']['Insert'] {
  return {
    id: user.id,
    first_name: firstName,
    gender,
    country: (user.user_metadata?.country as string) || 'CD',
    is_profile_completed: true,
    status: 'online',
    last_seen_at: new Date().toISOString(),
  }
}

export default function OnboardingPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [selectedGender, setSelectedGender] = useState<SignupGender | null>(null)
  // Genre choisi avant l'inscription et déjà enregistré automatiquement : il ne reste que le pseudo
  const [savedGender, setSavedGender] = useState<SignupGender | null>(null)
  // Genre choisi avant l'inscription : l'écran d'information réservé aux femmes a déjà été vu
  const [choseBeforeSignup, setChoseBeforeSignup] = useState(false)
  const [username, setUsername] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    let isRedirecting = false

    const redirect = (path: string) => {
      isRedirecting = true
      router.push(path)
    }

    async function checkExistingProfile() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!isMounted) return

        if (!user) {
          redirect('/login')
          return
        }

        setCurrentUser(user)

        // Vérifier si l'utilisateur a déjà choisi son genre
        const { data: profile } = await supabase
          .from('profiles')
          .select('gender, first_name')
          .eq('id', user.id)
          .maybeSingle<{ gender: string | null; first_name: string | null }>()

        if (!isMounted) return

        if (profile?.gender) {
          // Genre déjà configuré (et verrouillé) : accès direct à la galerie
          clearSignupGender()
          redirect('/discover')
          return
        }

        // Pré-remplir le pseudo si déjà renseigné dans le profil ou métadonnées
        let prefilledName = ''
        if (profile?.first_name && !profile.first_name.startsWith('User_')) {
          prefilledName = profile.first_name
        } else if (user.user_metadata?.full_name || user.user_metadata?.name) {
          prefilledName = user.user_metadata.full_name || user.user_metadata.name
        }
        setUsername(prefilledName)

        // Genre choisi avant l'inscription : enregistré tout de suite, sans le redemander
        const pendingGender = getPendingSignupGender(user)
        if (!pendingGender) return

        setChoseBeforeSignup(true)
        const { data: created, error } = await supabase
          .from('profiles')
          // Ne crée le profil que s'il n'existe pas : un genre déjà enregistré n'est jamais modifié
          .upsert(buildProfile(user, pendingGender, prefilledName.trim() || getDefaultFirstName(user)), {
            onConflict: 'id',
            ignoreDuplicates: true,
          })
          .select('gender')

        if (!isMounted) return

        if (error) {
          // Repli : l'écran complet, avec le genre pré-sélectionné
          console.error('[onboarding] Enregistrement automatique du genre impossible :', error.message)
          setSelectedGender(pendingGender)
          return
        }

        clearSignupGender()
        if (!created?.length) {
          // Profil créé entre-temps (autre onglet) : son genre est déjà verrouillé
          redirect('/discover')
          return
        }
        setSavedGender(pendingGender)
      } catch {
        // En cas d'erreur de chargement
      } finally {
        if (isMounted && !isRedirecting) {
          setIsLoading(false)
        }
      }
    }

    checkExistingProfile()

    return () => {
      isMounted = false
    }
  }, [router, supabase])

  const handleCompleteOnboarding = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!currentUser) return

    const gender = savedGender ?? selectedGender
    if (!gender) {
      setErrorMessage(t('onboarding.selectGender'))
      return
    }

    setIsSubmitting(true)
    setErrorMessage(null)

    // Récupération prioritaire et fiable du pseudo saisi
    const form = e.currentTarget
    const formData = new FormData(form)
    const formVal = (formData.get('username') as string) ?? username
    const trimmedUsername = formVal.trim()

    // Attribution d'un pseudo par défaut unique UNIQUEMENT si le champ est vide
    const finalFirstName = trimmedUsername.length > 0 ? trimmedUsername : getDefaultFirstName(currentUser)

    try {
      const { error } = savedGender
        ? // Profil déjà créé avec le genre choisi avant l'inscription : seul le pseudo change
          await supabase.from('profiles').update({ first_name: finalFirstName }).eq('id', currentUser.id)
        : await supabase.from('profiles').upsert(buildProfile(currentUser, gender, finalFirstName))

      if (error) {
        setErrorMessage(error.message || t('onboarding.saveError'))
        setIsSubmitting(false)
        return
      }

      clearSignupGender()
      // Femme : écran d'information qui lui est réservé (si elle ne l'a pas déjà vu en choisissant son genre
      // avant l'inscription), puis l'écran de vérification par selfie. Homme : directement la galerie.
      router.push(gender !== 'female' ? '/discover' : choseBeforeSignup ? '/verification' : '/onboarding/women')
      router.refresh()
    } catch {
      setErrorMessage(t('onboarding.saveFailed'))
      setIsSubmitting(false)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0D0B0B] text-stone-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#E05A47] border-t-transparent animate-spin" />
          <p className="text-xs text-stone-400">{t('onboarding.loading')}</p>
        </div>
      </div>
    )
  }

  const defaultSuggestedName = currentUser ? getDefaultFirstName(currentUser) : 'User_123456'

  return (
    <main className="min-h-screen bg-[#0D0B0B] text-stone-100 flex flex-col justify-center p-6 max-w-md mx-auto relative overflow-hidden">
      {/* Halos lumineux d'ambiance */}
      <div className="absolute -top-24 -left-24 w-64 h-64 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full space-y-6">
        {/* En-tête */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-900 border border-stone-800 text-stone-300 text-xs font-semibold mb-1">
            <Sparkles className="w-3.5 h-3.5 text-[#E05A47]" />
            <span>{t('onboarding.badge')}</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight rtl:tracking-normal">{t('onboarding.title')}</h1>
          <p className="text-xs text-stone-400 max-w-xs mx-auto">
            {savedGender ? t('onboarding.nameSubtitle') : t('onboarding.subtitle')}
          </p>
        </div>

        {/* Message d'erreur éventuel */}
        {errorMessage && (
          <div className="p-3.5 rounded-2xl bg-red-950/50 border border-red-500/30 text-xs text-red-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleCompleteOnboarding} className="space-y-6">
          {savedGender ? (
            /* Genre choisi avant l'inscription : déjà enregistré et verrouillé, simple rappel */
            <div className="space-y-3">
              <p className="block text-xs font-bold text-stone-300 uppercase tracking-wider rtl:tracking-normal">
                {t('onboarding.genderLabel')}
              </p>
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-stone-900/80 border border-stone-800">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center text-2xl ${
                    savedGender === 'female' ? 'bg-rose-500/20' : 'bg-blue-500/20'
                  }`}
                >
                  {savedGender === 'female' ? '👩' : '👨'}
                </div>
                <span className="flex-1 text-sm font-bold text-stone-100">
                  {t(savedGender === 'female' ? 'onboarding.female' : 'onboarding.male')}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-800 px-2.5 py-1 text-[11px] font-semibold text-stone-300">
                  <Lock className="w-3 h-3" />
                  {t('onboarding.locked')}
                </span>
              </div>
            </div>
          ) : (
          /* Sélection du Genre (Obligatoire) */
          <div className="space-y-3">
            <label className="block text-xs font-bold text-stone-300 uppercase tracking-wider rtl:tracking-normal">
              {t('onboarding.genderLabel')} <span className="text-[#E05A47]">*</span>
            </label>

            <div className="grid grid-cols-2 gap-3">
              {/* Option Femme */}
              <button
                type="button"
                onClick={() => setSelectedGender('female')}
                className={`relative p-5 rounded-2xl border text-center transition-all duration-200 cursor-pointer flex flex-col items-center gap-3 ${
                  selectedGender === 'female'
                    ? 'bg-gradient-to-b from-rose-950/40 to-stone-900 border-rose-500 text-white shadow-lg shadow-rose-950/50 scale-[1.02]'
                    : 'bg-stone-900/80 border-stone-800 text-stone-400 hover:border-stone-700 hover:text-stone-200'
                }`}
              >
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl transition-transform ${
                    selectedGender === 'female'
                      ? 'bg-rose-500/20 scale-110'
                      : 'bg-stone-800'
                  }`}
                >
                  👩
                </div>
                <div>
                  <span className="block text-sm font-bold text-stone-100">{t('onboarding.female')}</span>
                  <span className="block text-[11px] text-stone-400 mt-0.5">
                    {t('onboarding.femaleHint')}
                  </span>
                </div>

                {selectedGender === 'female' && (
                  <div className="absolute top-2.5 end-2.5 w-5 h-5 rounded-full bg-rose-500 flex items-center justify-center shadow">
                    <Check className="w-3 h-3 text-white stroke-[3]" />
                  </div>
                )}
              </button>

              {/* Option Homme */}
              <button
                type="button"
                onClick={() => setSelectedGender('male')}
                className={`relative p-5 rounded-2xl border text-center transition-all duration-200 cursor-pointer flex flex-col items-center gap-3 ${
                  selectedGender === 'male'
                    ? 'bg-gradient-to-b from-blue-950/40 to-stone-900 border-blue-500 text-white shadow-lg shadow-blue-950/50 scale-[1.02]'
                    : 'bg-stone-900/80 border-stone-800 text-stone-400 hover:border-stone-700 hover:text-stone-200'
                }`}
              >
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl transition-transform ${
                    selectedGender === 'male'
                      ? 'bg-blue-500/20 scale-110'
                      : 'bg-stone-800'
                  }`}
                >
                  👨
                </div>
                <div>
                  <span className="block text-sm font-bold text-stone-100">{t('onboarding.male')}</span>
                  <span className="block text-[11px] text-stone-400 mt-0.5">
                    {t('onboarding.maleHint')}
                  </span>
                </div>

                {selectedGender === 'male' && (
                  <div className="absolute top-2.5 end-2.5 w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center shadow">
                    <Check className="w-3 h-3 text-white stroke-[3]" />
                  </div>
                )}
              </button>
            </div>

            {/* Avertissement de verrouillage */}
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/20 flex items-start gap-2.5 text-[11px] text-amber-300/90">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{t.rich('onboarding.lockWarning', { b: (chunk) => <strong>{chunk}</strong> })}</span>
            </div>
          </div>
          )}

          {/* Pseudo ou Prénom (Facultatif) */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-stone-300 uppercase tracking-wider rtl:tracking-normal">
                {t('onboarding.usernameLabel')}
              </label>
              <span className="text-[11px] text-stone-500 font-medium">{t('onboarding.optional')}</span>
            </div>

            <Input
              id="username"
              name="username"
              type="text"
              placeholder={t('onboarding.usernamePlaceholder', { name: defaultSuggestedName })}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              leftIcon={<User className="w-4 h-4 text-stone-400" />}
            />
            <p className="text-[11px] text-stone-500">{t('onboarding.usernameHint')}</p>
          </div>

          {/* Bouton de confirmation */}
          <Button
            type="submit"
            size="lg"
            className="w-full mt-4 flex items-center justify-center gap-2 group"
            disabled={!(savedGender ?? selectedGender) || isSubmitting}
            isLoading={isSubmitting}
          >
            <span>{t('onboarding.submit')}</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform rtl:rotate-180 rtl:group-hover:-translate-x-1" />
          </Button>
        </form>
      </div>
    </main>
  )
}
