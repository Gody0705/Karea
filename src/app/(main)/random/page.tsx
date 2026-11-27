'use client'

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { BottomNav } from '@/components/navigation/BottomNav'
import { SignOutButton } from '@/components/auth/SignOutButton'
import { VideoCallRoom } from '@/components/video/VideoCallRoom'
import { fetchAgoraToken } from '@/lib/agora/token'
import { useTheme } from '@/contexts/ThemeContext'
import {
  Globe,
  Sparkles,
  Zap,
  Radio,
  Coins,
  ShieldCheck,
  RotateCcw,
  ArrowLeft,
  HeartHandshake,
} from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Profile, CallSession } from '@/types/database'
import { useI18n } from '@/components/i18n/I18nProvider'
import { VerificationBanner } from '@/components/verification/VerificationBanner'
import { getVerificationErrorCode, needsVerification } from '@/lib/verification'

interface ActiveCallState {
  session: CallSession
  partner: Profile
  isCaller: boolean
  token: string
  appId: string
  channelName: string
}

export default function RandomCallPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // État de recherche Hasard
  const [isSearching, setIsSearching] = useState(false)
  const [searchElapsedSeconds, setSearchElapsedSeconds] = useState(0)

  // Option de pause / discrétion pour la réception Hasard
  const [isAvailableForRandom, setIsAvailableForRandom] = useState(true)
  const [isUpdatingAvailability, setIsUpdatingAvailability] = useState(false)

  // Visioconférence active
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null)

  // Écran de fin d'appel Hasard
  const [showEndScreen, setShowEndScreen] = useState(false)

  // Références pour la gestion du cycle de recherche
  const isSearchingRef = useRef(false)
  isSearchingRef.current = isSearching

  const searchTimerRef = useRef<NodeJS.Timeout | null>(null)
  const currentRingingSessionIdRef = useRef<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 4500)
  }, [])

  // 1. Initialisation utilisateur et profil
  useEffect(() => {
    let isMounted = true

    async function initUser() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!isMounted) return

        if (!user) {
          router.push('/login')
          return
        }

        setCurrentUser(user)

        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle<Profile>()

        if (isMounted && profile) {
          setMyProfile(profile)
          setIsAvailableForRandom(profile.is_available_for_random !== false)

          // Marquer immédiatement comme actif en ligne et disponible
          supabase
            .from('profiles')
            .update({
              status: 'online',
              in_call: false,
              last_seen_at: new Date().toISOString(),
            })
            .eq('id', user.id)
            .then(() => {})
        }
      } catch (err) {
        console.error('Erreur chargement profil Hasard:', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    initUser()

    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // 2. Synchronisation en temps réel du solde et profil
  useEffect(() => {
    if (!currentUser) return

    const channel = supabase
      .channel(`random_profile_${currentUser.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${currentUser.id}`,
        },
        (payload: any) => {
          if (payload.new) {
            setMyProfile(payload.new as Profile)
            setIsAvailableForRandom(payload.new.is_available_for_random !== false)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentUser, supabase])

  // 3. Écoute de l'appel pour le lanceur (quand l'autre personne accepte)
  useEffect(() => {
    if (!currentUser) return

    const channel = supabase
      .channel(`random_calls_caller_listener_${currentUser.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'call_sessions',
        },
        async (payload) => {
          const session = payload.new as CallSession
          if (!session) return

          // Si la personne appelée a accepté l'appel Hasard en cours de sonnerie
          if (
            isSearchingRef.current &&
            currentRingingSessionIdRef.current === session.id &&
            session.status === 'in_progress'
          ) {
            console.log('HASARD : 5. Appel accepté ! Démarrage de la visioconférence')

            // Récupérer le profil du partenaire
            const partnerId =
              session.caller_id === currentUser.id ? session.receiver_id : session.caller_id

            const { data: partnerProfile } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', partnerId)
              .maybeSingle<Profile>()

            if (partnerProfile) {
              try {
                const channelName = session.channel_name || `karea_${session.id}`
                const agora = await fetchAgoraToken(supabase, channelName)

                // Arrêter la recherche et lancer la salle d'appel
                setIsSearching(false)
                currentRingingSessionIdRef.current = null
                setActiveCall({
                  session,
                  partner: partnerProfile,
                  token: agora.token,
                  appId: agora.appId,
                  channelName,
                  isCaller: session.caller_id === currentUser.id,
                })
              } catch (tokenErr) {
                console.error('Erreur token Agora Hasard:', tokenErr)
                showToast('Erreur lors de la connexion vidéo.')
                setIsSearching(false)
              }
            }
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentUser, supabase, showToast])

  // 4. Option de pause de disponibilité
  const handleToggleAvailability = async () => {
    if (!currentUser || isUpdatingAvailability) return

    const nextState = !isAvailableForRandom
    setIsUpdatingAvailability(true)
    setIsAvailableForRandom(nextState)

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_available_for_random: nextState, updated_at: new Date().toISOString() })
        .eq('id', currentUser.id)

      if (error) {
        setIsAvailableForRandom(!nextState)
        showToast('Erreur lors de la mise à jour.')
      } else {
        showToast(
          nextState
            ? 'Vous recevez les appels Hasard.'
            : 'Vous êtes en pause pour les appels Hasard.'
        )
      }
    } catch {
      setIsAvailableForRandom(!nextState)
      showToast('Une erreur inattendue est survenue.')
    } finally {
      setIsUpdatingAvailability(false)
    }
  }

  // 5. Recherche récursive de n'importe quelle personne du genre opposé en ligne
  const searchStartTimeRef = useRef<number>(0)

  const performSearch = useCallback(async () => {
    if (!isSearchingRef.current) return

    const now = Date.now()
    const elapsedSeconds = Math.floor((now - searchStartTimeRef.current) / 1000)

    // Limite absolue de 30 secondes
    if (elapsedSeconds >= 30) {
      console.log('HASARD : 6. Fin de recherche (délai 30s écoulé sans correspondante)')
      isSearchingRef.current = false
      setIsSearching(false)
      currentRingingSessionIdRef.current = null
      showToast('Aucune personne disponible pour le moment, réessaie dans un instant.')
      return
    }

    console.log('HASARD : 2. Lancement recherche personne du genre opposé en ligne...')

    try {
      const { data, error } = await supabase.rpc('find_random_match')
      console.log('HASARD : résultat find_random_match =', { data, error })

      if (error) {
        console.error('HASARD : Erreur SQL find_random_match:', error.message)
        if (getVerificationErrorCode(error.message) === 'self') {
          isSearchingRef.current = false
          setIsSearching(false)
          showToast(t('verification.callBlockedSelf'))
          return
        }
        showToast(`Erreur Hasard: ${error.message}`)
        if (isSearchingRef.current) {
          setTimeout(performSearch, 3000)
        }
        return
      }

      const result = data as {
        success: boolean
        reason?: string
        online_count?: number
        online_women_count?: number
        target_gender?: string
        required_tokens?: number
        session?: CallSession
        partner?: Profile
      }

      const count = result.online_count ?? result.online_women_count ?? 0
      console.log(`HASARD : ${count} personne(s) détectée(s) pour Hasard`)

      // Cas : profil femme pas encore vérifié
      if (!result.success && result.reason === 'verification_required') {
        isSearchingRef.current = false
        setIsSearching(false)
        showToast(t('verification.callBlockedSelf'))
        return
      }

      // Cas : solde insuffisant
      if (!result.success && result.reason === 'insufficient_balance') {
        isSearchingRef.current = false
        setIsSearching(false)
        showToast('Solde insuffisant : il vous faut au moins 3 tokens pour lancer Hasard.')
        return
      }

      // Cas : personne disponible pour l'instant -> continuer à scruter
      if (!result.success || !result.session || !result.partner) {
        if (isSearchingRef.current) {
          showToast(`Recherche en cours (${count} profil(s) détecté(s))...`)
          setTimeout(performSearch, 2000)
        }
        return
      }

      // Cas : personne trouvée ! Lancer l'écran d'appel vidéo existant immédiatement
      const matchedSession = result.session
      const matchedPartner = result.partner
      currentRingingSessionIdRef.current = matchedSession.id

      showToast(`Profil trouvé ! Connexion avec ${matchedPartner.first_name || 'votre correspondant'}...`)
      console.log(
        `HASARD : 3. Personne trouvée : ${matchedPartner.first_name || 'Utilisateur'} (${matchedPartner.id}), lancement de l'appel vidéo`
      )

      try {
        const channelName = matchedSession.channel_name || `karea_${matchedSession.id}`
        const agoraData = await fetchAgoraToken(supabase, channelName)

        isSearchingRef.current = false
        setIsSearching(false)
        setActiveCall({
          session: matchedSession,
          partner: matchedPartner,
          isCaller: true,
          token: agoraData.token,
          appId: agoraData.appId,
          channelName,
        })
      } catch (tokenErr: any) {
        console.error('Erreur token Agora Hasard:', tokenErr)
        showToast('Erreur connexion vidéo : ' + (tokenErr?.message || 'Token invalide'))
        isSearchingRef.current = false
        setIsSearching(false)
      }
    } catch (searchErr) {
      console.error('Erreur recherche Hasard:', searchErr)
      if (isSearchingRef.current) {
        setTimeout(performSearch, 2000)
      }
    }
  }, [supabase, showToast, t])

  // 6. Clic sur COMMENCER (Accessible à l'homme ET à la femme)
  const handleStart = () => {
    console.log('HASARD : clic sur Commencer')

    if (!myProfile || !currentUser) {
      console.warn('HASARD : Profil ou utilisateur non chargé')
      showToast('Chargement de votre profil en cours, réessayez dans un instant...')
      return
    }

    // Annuler si déjà en recherche
    if (isSearchingRef.current || isSearching) {
      console.log('HASARD : Annulation manuelle de la recherche par l’utilisateur')
      isSearchingRef.current = false
      setIsSearching(false)
      if (currentRingingSessionIdRef.current) {
        supabase.rpc('end_direct_call', {
          p_session_id: currentRingingSessionIdRef.current,
          p_reason: 'cancelled',
        })
        currentRingingSessionIdRef.current = null
      }
      return
    }

    // Une femme doit avoir un profil vérifié pour passer des appels
    if (needsVerification(myProfile)) {
      showToast(t('verification.callBlockedSelf'))
      return
    }

    // Si l'utilisateur est un homme, vérifier le solde (minimum 3 tokens)
    if (myProfile.gender === 'male') {
      const currentBalance = Math.floor(Number(myProfile.token_balance ?? 0))
      if (currentBalance < 3) {
        console.log('HASARD : Solde insuffisant, redirection vers /recharge')
        router.push('/recharge')
        return
      }
    } else {
      console.log('HASARD : 1. Appel lancé par une femme (aucun token requis)')
    }

    // Démarrer la recherche
    setShowEndScreen(false)
    isSearchingRef.current = true
    setIsSearching(true)
    setSearchElapsedSeconds(0)
    searchStartTimeRef.current = Date.now()

    if (searchTimerRef.current) clearInterval(searchTimerRef.current)
    searchTimerRef.current = setInterval(() => {
      setSearchElapsedSeconds((prev) => {
        if (prev >= 30) {
          if (searchTimerRef.current) clearInterval(searchTimerRef.current)
          return 30
        }
        return prev + 1
      })
    }, 1000)

    performSearch()
  }

  // Nettoyage chrono
  useEffect(() => {
    if (!isSearching && searchTimerRef.current) {
      clearInterval(searchTimerRef.current)
      searchTimerRef.current = null
    }
  }, [isSearching])

  // 7. Fin d'appel
  const handleEndCall = () => {
    console.log('HASARD : 7. Fin de l’appel Hasard, affichage Suivant / Retour')
    setActiveCall(null)
    setShowEndScreen(true)
  }

  // 8. Boutons écran de fin
  const handleNextFromEndScreen = () => {
    setShowEndScreen(false)
    handleStart()
  }

  const handleBackFromEndScreen = () => {
    setShowEndScreen(false)
    setIsSearching(false)
  }

  // Si un appel vidéo est actif
  if (activeCall && myProfile && currentUser) {
    return (
      <VideoCallRoom
        session={activeCall.session}
        partner={activeCall.partner}
        currentProfile={myProfile}
        isCaller={activeCall.isCaller}
        token={activeCall.token}
        appId={activeCall.appId}
        channelName={activeCall.channelName}
        currentUserId={currentUser.id}
        onEndCall={handleEndCall}
      />
    )
  }

  const { currentTheme } = useTheme()
  const isMan = myProfile?.gender === 'male'
  const isWoman = myProfile?.gender === 'female'
  const targetLabel = isMan ? 'une fille en ligne' : 'un homme en ligne'
  const currentTokens = Math.floor(Number(myProfile?.token_balance ?? 0))

  return (
    <main className="h-dvh h-screen max-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col justify-between relative overflow-hidden pb-16 transition-colors duration-200">
      {/* Halos lumineux adaptés au thème */}
      <div className="absolute top-1/4 -left-24 w-80 h-80 bg-[var(--app-halo-1)] rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/3 -right-24 w-80 h-80 bg-[var(--app-halo-2)] rounded-full blur-3xl pointer-events-none" />

      {/* Toast de notification */}
      {toastMessage && (
        <div className="fixed top-4 inset-x-4 max-w-sm mx-auto z-50 animate-in fade-in slide-in-from-top duration-300">
          <div className="p-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-primary)] text-[var(--app-text-primary)] text-xs flex items-center justify-between shadow-2xl backdrop-blur-md">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] ml-2 text-sm font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* En-tête */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center justify-between transition-colors duration-200">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-2xl flex items-center justify-center text-white shadow"
            style={{ backgroundImage: currentTheme.buttonGradient }}
          >
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-[var(--app-text-primary)]">
              Salon Hasard
            </h1>
            <p className="text-[10px] text-[var(--app-text-muted)] font-medium">
              Rencontres vidéo directes et instantanées
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Solde de tokens si homme */}
          {isMan && (
            <button
              type="button"
              onClick={() => router.push('/recharge')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-primary)] text-xs font-mono font-bold shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 text-[var(--app-primary)]" />
              <span>{currentTokens}</span>
              <span className="text-[10px] font-sans font-bold">+</span>
            </button>
          )}

          <SignOutButton />
        </div>
      </header>

      {/* Rappel de vérification (femmes non vérifiées uniquement) */}
      {needsVerification(myProfile) && <VerificationBanner className="mx-4 mt-3" />}

      {/* Contenu central */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center my-auto py-8">
        {/* ÉCRAN DE FIN D'APPEL (Suivant / Retour) */}
        {showEndScreen ? (
          <div className="w-full max-w-sm bg-[var(--app-surface)] border border-[var(--app-border)] p-6 rounded-3xl backdrop-blur-xl shadow-2xl flex flex-col items-center text-center space-y-6 animate-in zoom-in-95 duration-300">
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl"
              style={{ backgroundImage: currentTheme.buttonGradient }}
            >
              <HeartHandshake className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-black text-[var(--app-text-primary)]">Appel Hasard terminé</h2>
              <p className="text-xs text-[var(--app-text-muted)]">
                Vous avez terminé votre échange vidéo. Que souhaitez-vous faire ?
              </p>
            </div>

            <div className="w-full flex flex-col gap-3">
              <button
                type="button"
                onClick={handleNextFromEndScreen}
                className="w-full py-3.5 px-4 rounded-2xl text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xl hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
                style={{ backgroundImage: currentTheme.buttonGradient }}
              >
                <Zap className="w-4 h-4" />
                <span>Suivant (Nouvelle rencontre)</span>
              </button>

              <button
                type="button"
                onClick={handleBackFromEndScreen}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--app-surface-subtle)] border border-[var(--app-border)] text-[var(--app-text-primary)] hover:bg-[var(--app-surface-hover)] font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Retour au salon Hasard</span>
              </button>
            </div>
          </div>
        ) : (
          /* RADAR & BOUTON COMMENCER (Pour Hommes ET Femmes) */
          <>
            <div className="relative mb-8 flex items-center justify-center">
              <div
                className={`absolute w-72 h-72 rounded-full border border-[var(--app-primary)]/20 ${
                  isSearching ? 'animate-ping duration-1000' : ''
                }`}
              />
              <div
                className={`absolute w-56 h-56 rounded-full border border-[var(--app-primary)]/30 ${
                  isSearching ? 'animate-pulse' : ''
                }`}
              />
              <div className="absolute w-44 h-44 rounded-full bg-[var(--app-primary-subtle)] blur-xl pointer-events-none" />

              {/* Bouton COMMENCER */}
              <button
                type="button"
                onClick={handleStart}
                className={`relative z-10 w-36 h-36 rounded-full text-white flex flex-col items-center justify-center shadow-2xl transition-all duration-300 active:scale-95 cursor-pointer border-4 border-white/20 group hover:scale-105 ${
                  isSearching ? 'ring-8 ring-[var(--app-primary)]/30' : ''
                }`}
                style={{ backgroundImage: currentTheme.buttonGradient }}
              >
                {isSearching ? (
                  <>
                    <Radio className="w-9 h-9 animate-spin text-white mb-1.5" />
                    <span className="text-xs font-black uppercase tracking-wider">
                      {30 - searchElapsedSeconds}s
                    </span>
                    <span className="text-[9px] text-white/80 font-bold uppercase">
                      Recherche...
                    </span>
                  </>
                ) : (
                  <>
                    <Zap className="w-9 h-9 text-white mb-1.5 group-hover:scale-110 transition-transform" />
                    <span className="text-sm font-black uppercase tracking-wider">
                      Commencer
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Explications */}
            <div className="space-y-3 max-w-xs">
              <h2 className="text-lg font-bold text-[var(--app-text-primary)] tracking-tight">
                {isSearching
                  ? `Recherche d’${targetLabel}...`
                  : 'Prêt pour une rencontre surprise ?'}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">
                {isSearching
                  ? 'Mise en relation avec une personne en ligne. L’appel se connecte dès qu’elle décroche.'
                  : `Appuie sur Commencer pour être connecté instantanément en vidéo avec ${targetLabel}.`}
              </p>

              {/* Tarif / gains */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--app-surface)] border border-[var(--app-border)] text-[11px] text-[var(--app-text-secondary)] font-semibold shadow-sm">
                <Sparkles className="w-3.5 h-3.5 text-[var(--app-primary)]" />
                <span>
                  {isMan
                    ? '3 tokens pour démarrer • 15 tokens/min'
                    : 'Appels gratuits • Gains : 1 token intro + 6/min'}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      <BottomNav />
    </main>
  )
}
