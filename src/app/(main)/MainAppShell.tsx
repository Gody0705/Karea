'use client'

import React, { useEffect, useState, useMemo, useRef, useCallback, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { IncomingCallModal } from '@/components/video/IncomingCallModal'
import { VideoCallRoom } from '@/components/video/VideoCallRoom'
import { CallEndNotice, announceCallEnd } from '@/components/video/CallEndNotice'
import { fetchAgoraToken } from '@/lib/agora/token'
import { PresenceProvider } from '@/contexts/PresenceContext'
import { subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { AccountGuard } from '@/components/account/AccountGuard'
import { WelcomeMessagesReceiver } from '@/components/messaging/WelcomeMessagesReceiver'
import { VerificationApprovedNotice } from '@/components/verification/VerificationApprovedNotice'
import { PostCallReportPrompt } from '@/components/reports/PostCallReportPrompt'
import { CallRatingPrompt } from '@/components/rating/CallRatingPrompt'
import { PushBridge } from '@/components/push/PushBridge'
import { WelcomeBonusPrompt } from '@/components/welcome/WelcomeBonusPrompt'
import { CreatorCharterNotice } from '@/components/legal/CreatorCharterNotice'
import { AnnouncementNotice } from '@/components/announcements/AnnouncementNotice'
import { InstallTracker } from '@/components/install/InstallTracker'
import { LOGIN_PATH_SIGNED_OUT_ELSEWHERE, isSigningOut } from '@/lib/auth/signOut'
import { getSessionUser, readMyProfile, scheduleSessionCheck } from '@/lib/auth/currentAccount'
import {
  fetchOnboardingVerification,
  isOnboardingPostponed,
  markOnboardingChecked,
  nextOnboardingStep,
  wasOnboardingChecked,
} from '@/lib/onboarding/steps'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { PUBLIC_PROFILE_COLUMNS, fetchMyProfile, type PublicProfile } from '@/lib/profile/publicProfile'
import type { Profile, CallSession } from '@/types/database'

const noopSubscribe = () => () => {}

interface GlobalActiveCall {
  session: CallSession
  partner: PublicProfile
  token: string
  tokenExpiresAt: string
  appId: string
  channelName: string
  isCaller: boolean
}

interface GlobalIncomingCall {
  session: CallSession
  caller: PublicProfile
}

export function MainAppShell({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null)
  const [incomingCall, setIncomingCall] = useState<GlobalIncomingCall | null>(null)
  const [activeCall, setActiveCall] = useState<GlobalActiveCall | null>(null)
  // Inscription guidée pas terminée (prénom, photo, selfie) : les pages attendent le contrôle.
  // Contrôle déjà passé dans cet onglet : les pages s'affichent tout de suite, le contrôle se refait en arrière-plan.
  const [onboardingGate, setOnboardingGate] = useState<'checking' | 'ok' | 'redirecting'>('checking')
  const alreadyChecked = useSyncExternalStore(noopSubscribe, wasOnboardingChecked, () => false)
  const showPages = onboardingGate === 'ok' || (onboardingGate === 'checking' && alreadyChecked)

  const activeCallRef = useRef<GlobalActiveCall | null>(null)
  activeCallRef.current = activeCall

  const incomingCallRef = useRef<GlobalIncomingCall | null>(null)
  incomingCallRef.current = incomingCall

  // 1. Initialisation utilisateur et battement de présence (Heartbeat last_seen_at)
  useEffect(() => {
    let isMounted = true
    let heartbeatInterval: ReturnType<typeof setInterval> | null = null
    let handleVisibilityChange: (() => void) | null = null

    async function initUser() {
      // Session lue sur le téléphone (sans aller-retour au serveur) : la vérification par le serveur est lancée
      // plus tard (1 bis), le proxy l'a déjà faite pour cette page
      const user = await getSessionUser(supabase)

      if (!isMounted) return

      if (!user) {
        setOnboardingGate('ok')
        return
      }

      setCurrentUser(user)

      // Lecture partagée : la Galerie qui en a besoin en même temps attend la même réponse
      const { data: profile, error: profileError } = await readMyProfile(supabase, user.id)

      if (!isMounted) return

      if (profile) {
        setCurrentProfile(profile)
      }

      // Inscription guidée : une étape manque (compte sans prénom, sans photo, selfie pas fait…) → on y retourne.
      // En cas d'erreur de lecture, on laisse passer : un souci réseau ne doit jamais bloquer l'application.
      if (!profileError) {
        try {
          const verification = profile ? await fetchOnboardingVerification(supabase, profile) : null
          if (!isMounted) return
          const step = nextOnboardingStep(profile, verification, isOnboardingPostponed(user.id, profile?.gender))
          if (step !== 'done') {
            markOnboardingChecked(null)
            setOnboardingGate('redirecting')
            router.replace('/onboarding')
            return
          }
          markOnboardingChecked(user.id)
        } catch (err) {
          console.warn('[onboarding] Contrôle impossible, accès laissé ouvert :', err)
        }
      }
      setOnboardingGate('ok')

      // Battement de présence immédiat
      const pingPresence = async () => {
        // Déconnexion en cours sur ce téléphone : ne pas se remettre « en ligne »
        if (isSigningOut()) return
        try {
          await supabase
            .from('profiles')
            .update({
              last_seen_at: new Date().toISOString(),
              status: 'online',
              ...(activeCallRef.current ? {} : { in_call: false }),
            })
            .eq('id', user.id)
        } catch {
          // Ignorer
        }
      }

      pingPresence()

      if (!isMounted) return

      // Battement toutes les 20 secondes
      heartbeatInterval = setInterval(pingPresence, 20000)

      handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          pingPresence()
        }
      }
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    initUser()

    return () => {
      isMounted = false
      if (heartbeatInterval) clearInterval(heartbeatInterval)
      if (handleVisibilityChange) {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [supabase, router])

  // 1 bis. Session fermée depuis un autre appareil (« Se déconnecter de tous les appareils ») ou expirée :
  // retour à la connexion. Au retour sur l'appli (une fois par minute au plus), on demande au serveur si la
  // session existe encore : si elle a été fermée, Supabase l'efface de ce téléphone (événement SIGNED_OUT).
  // Une déconnexion lancée sur ce téléphone (isSigningOut) suit son propre chemin.
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT' || isSigningOut()) return
      void supabase.removeAllChannels()
      router.replace(LOGIN_PATH_SIGNED_OUT_ELSEWHERE)
    })

    let lastCheckAt = Date.now()
    const checkSessionOnReturn = () => {
      if (document.visibilityState !== 'visible' || isSigningOut()) return
      if (Date.now() - lastCheckAt < 60_000) return
      lastCheckAt = Date.now()
      void supabase.auth.getUser().catch(() => null)
    }
    document.addEventListener('visibilitychange', checkSessionOnReturn)

    // À l'ouverture : la même question au serveur, un peu plus tard pour ne pas retarder le premier affichage
    const cancelSessionCheck = scheduleSessionCheck(supabase, () => !isSigningOut())

    return () => {
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', checkSessionOnReturn)
      cancelSessionCheck()
    }
  }, [supabase, router])

  // 1 ter. Ma photo de profil change : profil global à jour (écran d'appel…)
  useEffect(
    () =>
      subscribeAvatarChanges((userId, avatarUrl) => {
        setCurrentProfile((prev) => (prev && prev.id === userId ? { ...prev, avatar_url: avatarUrl } : prev))
      }),
    []
  )

  // 2. Écoute globale des appels entrants (Realtime + Polling de sécurité)
  useEffect(() => {
    if (!currentUser) return

    // A. Écoute Realtime
    const channel = supabase
      .channel(`global_presence_calls_${currentUser.id}`)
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

          // Appel sonnant pour moi
          if (
            session.receiver_id === currentUser.id &&
            session.status === 'ringing' &&
            !activeCallRef.current
          ) {
            const { data: callerProfile } = await supabase
              .from('profiles')
              .select(PUBLIC_PROFILE_COLUMNS)
              .eq('id', session.caller_id)
              .maybeSingle<PublicProfile>()

            if (callerProfile) {
              setIncomingCall({ session, caller: callerProfile })
            }
          }

          // Appel annulé / manqué / terminé
          if (
            session.receiver_id === currentUser.id &&
            ['ended', 'rejected', 'missed', 'busy'].includes(session.status)
          ) {
            setIncomingCall((curr) => (curr?.session.id === session.id ? null : curr))
          }

          // Appel en cours terminé
          if (
            activeCallRef.current &&
            activeCallRef.current.session.id === session.id &&
            ['ended', 'rejected', 'missed', 'busy'].includes(session.status)
          ) {
            // Terminé par l'autre ou par le serveur : « L'appel est terminé. » (un seul message par appel)
            announceCallEnd({ sessionId: session.id, reason: 'ended' })
            setActiveCall(null)
          }
        }
      )
      .subscribe()

    // B. Polling de sécurité toutes les 2 secondes au cas où un paquet Realtime est différé
    //    (et tout de suite à l'ouverture : appli ouverte depuis la notification d'un appel)
    const checkRingingCalls = async () => {
      if (activeCallRef.current || incomingCallRef.current) return

      try {
        const { data: ringingSessions } = await supabase
          .from('call_sessions')
          .select('*')
          .eq('receiver_id', currentUser.id)
          .eq('status', 'ringing')
          .order('created_at', { ascending: false })
          .limit(1)

        if (ringingSessions && ringingSessions.length > 0) {
          const session = ringingSessions[0] as CallSession
          const { data: callerProfile } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .eq('id', session.caller_id)
            .maybeSingle<PublicProfile>()

          if (callerProfile && !activeCallRef.current && !incomingCallRef.current) {
            setIncomingCall({ session, caller: callerProfile })
          }
        }
      } catch {
        // Ignorer
      }
    }
    void checkRingingCalls()
    const pollRingingCalls = setInterval(checkRingingCalls, 2000)

    return () => {
      supabase.removeChannel(channel)
      clearInterval(pollRingingCalls)
    }
  }, [currentUser, supabase])

  // 3. Accepter un appel entrant
  const handleAcceptCall = useCallback(async () => {
    if (!incomingCall || !currentUser) return

    const { session, caller } = incomingCall
    setIncomingCall(null)

    try {
      // S'assurer que le profil est disponible
      let profile = currentProfile
      if (!profile) {
        const { data: fetchedProfile } = await fetchMyProfile(supabase, currentUser.id)
        profile = fetchedProfile
      }

      const { data: sessionData, error: acceptError } = await supabase.rpc(
        'accept_direct_call',
        {
          p_session_id: session.id,
        }
      )

      if (acceptError || !sessionData) {
        throw new Error(acceptError?.message || 'Cet appel n’est plus disponible.')
      }

      const activeSession = sessionData as CallSession
      const channelName = activeSession.channel_name || `karea_${activeSession.id}`
      const agoraData = await fetchAgoraToken(supabase, channelName)

      setActiveCall({
        session: activeSession,
        partner: caller,
        token: agoraData.token,
        tokenExpiresAt: agoraData.expiresAt,
        appId: agoraData.appId,
        channelName,
        isCaller: false,
      })
    } catch (err: any) {
      console.error('Erreur acceptation appel global:', err)
    }
  }, [incomingCall, currentUser, currentProfile, supabase])

  // 4. Refuser un appel entrant
  const handleRejectCall = useCallback(async () => {
    if (!incomingCall) return
    const sessionId = incomingCall.session.id
    setIncomingCall(null)

    try {
      await supabase.rpc('end_direct_call', {
        p_session_id: sessionId,
        p_reason: 'rejected',
      })
    } catch (err) {
      console.warn('Erreur rejet appel global:', err)
    }
  }, [incomingCall, supabase])

  // 5. Terminer un appel en cours : il est aussi marqué terminé dans la base (durée exacte,
  //    ligne « Appel vidéo » dans la conversation), comme le fait déjà la Galerie pour l'appelant.
  const handleEndCall = useCallback(() => {
    const sessionId = activeCallRef.current?.session.id
    setActiveCall(null)
    if (sessionId) {
      supabase
        .rpc('end_direct_call', { p_session_id: sessionId, p_reason: 'ended' })
        .then(({ error }) => {
          if (error) console.warn('Fin d’appel non enregistrée :', error.message)
        })
    }
  }, [supabase])

  return (
    <PresenceProvider userId={currentUser?.id ?? null}>
      {showPages ? (
        children
      ) : (
        <div className="min-h-dvh bg-[var(--app-bg)] flex items-center justify-center" data-testid="onboarding-gate">
          <Loader2 className="w-10 h-10 animate-spin text-[var(--app-primary)]" />
        </div>
      )}

      {/* Compte suspendu / banni / averti par l'équipe */}
      <AccountGuard userId={currentUser?.id ?? null} />

      {/* Femmes : message dès que l'équipe valide le selfie de vérification */}
      <VerificationApprovedNotice userId={currentUser?.id ?? null} />

      {/* Fin d'appel décidée par l'autre ou par le serveur : message clair quelques secondes */}
      <CallEndNotice />

      {/* Après un appel : proposition de signaler la personne */}
      <PostCallReportPrompt userId={currentUser?.id ?? null} />

      {/* Hommes, après un appel vidéo : noter la femme (cachée si un nouvel appel arrive) */}
      <CallRatingPrompt userId={currentUser?.id ?? null} gender={currentProfile?.gender} suspended={!!activeCall || !!incomingCall} />

      {/* Femmes déjà inscrites : « Nos règles évoluent » une seule fois (information, ne bloque rien) */}
      <CreatorCharterNotice userId={currentUser?.id ?? null} gender={currentProfile?.gender} ready={onboardingGate === 'ok' && !!currentUser} suspended={!!activeCall || !!incomingCall} />

      {/* Femmes : fenêtre de bienvenue une seule fois quand le bonus de bienvenue est versé */}
      <WelcomeBonusPrompt userId={currentUser?.id ?? null} gender={currentProfile?.gender} ready={onboardingGate === 'ok' && !!currentUser} suspended={!!activeCall || !!incomingCall} />

      {/* Annonce de l'équipe Karea (Admin › Annonces) : une fenêtre une seule fois par compte, femmes et hommes */}
      <AnnouncementNotice userId={currentUser?.id ?? null} ready={onboardingGate === 'ok' && !!currentUser} suspended={!!activeCall || !!incomingCall} />

      {/* Notifications : appareil enregistré, notification touchée, fenêtre « Active les notifications » */}
      <PushBridge userId={currentUser?.id ?? null} ready={onboardingGate === 'ok' && !!currentUser} suspended={!!activeCall || !!incomingCall} />

      {/* Nouvel homme : messages d'accueil de femmes en ligne, par vagues (décidé par le serveur, rien d'affiché) */}
      <WelcomeMessagesReceiver userId={currentUser?.id ?? null} gender={currentProfile?.gender} ready={onboardingGate === 'ok' && !!currentUser} />

      {/* Admin › Vue d'ensemble : Karea installé sur cet appareil (une fois par compte et par appareil, rien d'affiché) */}
      <InstallTracker userId={currentUser?.id ?? null} ready={onboardingGate === 'ok' && !!currentUser} />

      {/* Visioconférence globale si acceptée depuis n'importe quelle page */}
      {activeCall && currentProfile && currentUser && (
        <VideoCallRoom
          session={activeCall.session}
          partner={activeCall.partner}
          currentProfile={currentProfile}
          isCaller={activeCall.isCaller}
          token={activeCall.token}
          tokenExpiresAt={activeCall.tokenExpiresAt}
          appId={activeCall.appId}
          channelName={activeCall.channelName}
          currentUserId={currentUser.id}
          onEndCall={handleEndCall}
        />
      )}

      {/* Modal d'appel entrant global avec 10s de compte à rebours pour Hasard */}
      {incomingCall && !activeCall && (
        <IncomingCallModal
          session={incomingCall.session}
          caller={incomingCall.caller}
          onAccept={handleAcceptCall}
          onReject={handleRejectCall}
        />
      )}
    </PresenceProvider>
  )
}
