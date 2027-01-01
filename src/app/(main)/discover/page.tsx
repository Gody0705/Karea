'use client'

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { GalleryProfileCard } from '@/components/gallery/GalleryProfileCard'
import { InfiniteGalleryGrid } from '@/components/gallery/InfiniteGalleryGrid'
import { PinnedGalleryHeader } from '@/components/gallery/PinnedGalleryHeader'
import { CountryFilterSheet } from '@/components/gallery/CountryFilterSheet'
import { CountryFlag } from '@/components/gallery/CountryFlag'
import { VideoCallRoom } from '@/components/video/VideoCallRoom'
import { BottomNav } from '@/components/navigation/BottomNav'
import { fetchAgoraToken } from '@/lib/agora/token'
import { Users, X, Loader2, Heart, Earth } from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Profile, CallSession } from '@/types/database'
import { PUBLIC_PROFILE_COLUMNS, mergeProfileUpdate, pickPublicFields, type PublicProfile } from '@/lib/profile/publicProfile'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { VerificationBanner } from '@/components/verification/VerificationBanner'
import { InstallBanner } from '@/components/install/InstallBanner'
import { FreeCallBanner } from '@/components/gallery/FreeCallBanner'
import { useMyFreeCall } from '@/lib/hooks/useMyFreeCall'
import { isFreeCallWomanLimitError, isInsufficientBalanceError } from '@/lib/newMen'
import { getVerificationErrorCode, isListedInGallery, needsVerification } from '@/lib/verification'
import { fetchCoverPhotoUrls } from '@/lib/photos/profilePhotos'
import { subscribeAvatarChanges, withAvatar } from '@/lib/photos/avatarSync'
import { profileHref, rememberOpenedFromDiscover } from '@/lib/profile/navigation'
import { isAccountRestricted, isAccountRestrictedError } from '@/lib/account'
import { isCallsDisabledError } from '@/lib/femaleLevels'
import { announceCallEnd } from '@/components/video/CallEndNotice'
import { countryName, toCountryCode } from '@/lib/utils/country'
import { getSessionUser, knownGender, readMyProfile } from '@/lib/auth/currentAccount'

interface ActiveCallState {
  session: CallSession
  partner: PublicProfile
  isCaller: boolean
  token: string
  tokenExpiresAt: string
  appId: string
  channelName: string
}

interface IncomingCallState {
  session: CallSession
  caller: PublicProfile
}

type GallerySubTab = 'popular' | 'following'

// Pays choisi avec le globe : gardé pendant la visite (retour depuis un profil, etc.)
const COUNTRY_FILTER_KEY = 'karea:gallery-country'

function readCountryFilter(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return toCountryCode(window.sessionStorage.getItem(COUNTRY_FILTER_KEY))
  } catch {
    return null
  }
}

function saveCountryFilter(code: string | null) {
  try {
    if (code) window.sessionStorage.setItem(COUNTRY_FILTER_KEY, code)
    else window.sessionStorage.removeItem(COUNTRY_FILTER_KEY)
  } catch {
    // Stockage indisponible (navigation privée) : le filtre reste pour cette page seulement
  }
}

// Tri intelligent : En ligne et libre en premier, puis Occupé, puis Hors ligne
function sortProfilesByPresence(list: PublicProfile[], onlineIds: Set<string> | null): PublicProfile[] {
  const getWeight = (p: PublicProfile) => {
    if (isProfileOnline(p, onlineIds)) return 1
    if (isProfileOccupied(p, onlineIds)) return 2
    return 3
  }

  return [...list].sort((a, b) => {
    const weightA = getWeight(a)
    const weightB = getWeight(b)

    if (weightA !== weightB) {
      return weightA - weightB
    }

    const timeA = new Date(a.last_seen_at || a.created_at || 0).getTime()
    const timeB = new Date(b.last_seen_at || b.created_at || 0).getTime()
    return timeB - timeA
  })
}

export default function DiscoverGalleryPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [profiles, setProfiles] = useState<PublicProfile[]>([])
  const [followedUserIds, setFollowedUserIds] = useState<Set<string>>(new Set())
  const [countryFilter, setCountryFilter] = useState<string | null>(readCountryFilter)
  const [isCountrySheetOpen, setIsCountrySheetOpen] = useState(false)
  const [chosenSubTab, setActiveSubTab] = useState<GallerySubTab>('popular')
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  // Photo de repli (première photo de galerie) des profils sans photo de profil
  const [coverUrls, setCoverUrls] = useState<Map<string, string>>(() => new Map())
  // Appel demandé depuis une page profil (/discover?call=<id>)
  const [pendingCallId, setPendingCallId] = useState<string | null>(null)

  // Gestion des appels vidéo
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null)
  const [incomingCall, setIncomingCall] = useState<IncomingCallState | null>(null)
  const [isCalling, setIsCalling] = useState(false)

  const activeCallRef = useRef<ActiveCallState | null>(null)
  activeCallRef.current = activeCall

  // Nettoyage des appels (reset_my_call_state) puis passage « en ligne » : lancés à l'ouverture sans retarder la
  // liste. Un appel lancé d'ici les attend toujours (le nettoyage termine tous mes appels en cours).
  const callStateReadyRef = useRef<Promise<void>>(Promise.resolve())

  // Référence toujours à jour de l'utilisateur (évite la valeur figée à null dans les écouteurs)
  const currentUserRef = useRef<SupabaseUser | null>(null)
  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

  // Minute d'appel offerte d'un nouvel homme (décidée par le serveur) : bandeau et appel sans tokens
  const { freeCall, refresh: refreshFreeCall } = useMyFreeCall(myProfile?.gender === 'male')

  // Présence temps réel : identifiants des utilisateurs actuellement connectés
  const onlineIds = useOnlineIds()
  const onlineIdsRef = useRef<Set<string> | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current))
    }, 4500)
  }, [])

  // Tri intelligent : En ligne et libre en premier, puis Occupé, puis Hors ligne
  const sortProfiles = useCallback(
    (list: PublicProfile[]): PublicProfile[] => sortProfilesByPresence(list, onlineIdsRef.current),
    []
  )

  // Garder la présence accessible dans les écouteurs (Realtime, intervalles)
  useEffect(() => {
    onlineIdsRef.current = onlineIds
  }, [onlineIds])

  // Tri à l'affichage : se met à jour dès qu'un utilisateur se connecte ou se déconnecte
  // (les comptes suspendus ou bannis n'apparaissent pas dans la galerie)
  const sortedProfiles = useMemo(
    () => sortProfilesByPresence(profiles.filter((p) => !isAccountRestricted(p)), onlineIds),
    [profiles, onlineIds]
  )

  // 1. Initialisation de la session, présence et profils suivis
  useEffect(() => {
    let isMounted = true

    async function initSessionAndPresence() {
      try {
        // Session lue sur le téléphone (partagée avec la coquille, sans aller-retour au serveur)
        const user = await getSessionUser(supabase)

        if (!isMounted) return

        if (!user) {
          router.push('/login')
          return
        }

        setCurrentUser(user)

        // Profils du genre opposé (hors profil personnel), colonnes permises seulement (jamais solde, gains ni
        // date de naissance). Promise.resolve : la requête part tout de suite (une requête Supabase ne part
        // qu'au moment où on l'attend)
        const listFor = (gender: NonNullable<Profile['gender']>) =>
          Promise.resolve(
            supabase
              .from('profiles')
              .select(PUBLIC_PROFILE_COLUMNS)
              .eq('gender', gender === 'male' ? 'female' : 'male')
              .neq('id', user.id)
          )

        // En même temps : mon profil à jour (lecture partagée avec la coquille si elle est en cours), les profils
        // suivis (onglet « Suivis » : un homme suit des femmes vérifiées, une femme suit des hommes, règle de la
        // base : suivre_hommes_femmes_verifiees.sql puis suivre_femmes_hommes.sql) et, si mon sexe est déjà connu
        // (profil lu par la coquille), la liste des profils
        const profileRead = readMyProfile(supabase, user.id)
        const followsRead = Promise.resolve(supabase.from('follows').select('following_id').eq('follower_id', user.id))
        const earlyGender = knownGender(user.id)
        const earlyList = earlyGender ? listFor(earlyGender) : null

        const { data: profile } = await profileRead

        if (!isMounted) return

        // Si le genre n'a pas encore été choisi, redirection vers l'onboarding
        if (!profile?.gender) {
          router.push('/onboarding')
          return
        }

        setMyProfile(profile)

        const requestedCall = new URLSearchParams(window.location.search).get('call')
        if (requestedCall) {
          setPendingCallId(requestedCall)
          router.replace('/discover', { scroll: false })
        }

        // Nettoyage des appels orphelins éventuels puis passage à online (même ordre qu'avant), sans retarder la
        // liste ; un appel lancé depuis la Galerie attend qu'ils soient terminés (handleCallClick)
        callStateReadyRef.current = (async () => {
          try {
            await supabase.rpc('reset_my_call_state')
          } catch {
            // Fallback direct
          }
          try {
            await supabase
              .from('profiles')
              .update({
                status: 'online',
                in_call: false,
                last_seen_at: new Date().toISOString(),
              })
              .eq('id', user.id)
          } catch {
            // Ignorer : le battement de présence de la coquille repasse « en ligne »
          }
        })()

        const listRead = earlyList && earlyGender === profile.gender ? earlyList : listFor(profile.gender)
        const [{ data: followsData }, { data: oppositeProfiles }] = await Promise.all([followsRead, listRead])

        if (isMounted && followsData) {
          const ids = new Set<string>(followsData.map((f: { following_id: string }) => f.following_id))
          setFollowedUserIds(ids)
        }

        if (isMounted) {
          setProfiles(sortProfiles((oppositeProfiles || []).filter(isListedInGallery)))
          setIsLoading(false)
        }
      } catch {
        if (isMounted) setIsLoading(false)
      }
    }

    initSessionAndPresence()

    // Gestionnaire de départ / fermeture de page (passage à 'offline')
    const handleVisibilityChange = () => {
      const user = currentUserRef.current
      if (!user) return
      const nextStatus = document.visibilityState === 'visible' ? 'online' : 'offline'
      supabase
        .from('profiles')
        .update({
          status: nextStatus,
          last_seen_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .then(() => {})
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    // Réévaluer régulièrement les statuts : un profil sans battement récent passe « Hors ligne »
    const presenceRefresh = setInterval(() => {
      if (isMounted) setProfiles((prev) => sortProfiles(prev))
    }, 30_000)

    return () => {
      isMounted = false
      clearInterval(presenceRefresh)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [router, supabase, sortProfiles])

  // 1 bis. Photo de profil modifiée dans l'appli (même onglet ou autre onglet) : mise à jour immédiate
  useEffect(
    () =>
      subscribeAvatarChanges((userId, avatarUrl) => {
        setMyProfile((prev) => (prev && prev.id === userId && prev.avatar_url !== avatarUrl ? { ...prev, avatar_url: avatarUrl } : prev))
        setProfiles((prev) => withAvatar(prev, userId, avatarUrl))
      }),
    []
  )

  // 1 ter. Profils sans photo de profil : première photo de leur galerie
  const missingCoverKey = useMemo(
    () =>
      profiles
        .filter((p) => !p.avatar_url)
        .map((p) => p.id)
        .sort()
        .join(','),
    [profiles]
  )
  useEffect(() => {
    if (!missingCoverKey) return
    let cancelled = false
    fetchCoverPhotoUrls(supabase, missingCoverKey.split(','))
      .then((found) => {
        if (cancelled || found.size === 0) return
        setCoverUrls((prev) => {
          const next = new Map(prev)
          found.forEach((url, id) => next.set(id, url))
          return next
        })
      })
      .catch((err) => console.error('[discover] Photos de repli indisponibles :', err))
    return () => {
      cancelled = true
    }
  }, [missingCoverKey, supabase])

  // 2. Supabase Realtime : Écoute en direct des statuts de présence sur profiles
  useEffect(() => {
    if (!myProfile || !currentUser) return

    const targetGender = myProfile.gender === 'male' ? 'female' : 'male'

    const channel = supabase
      .channel('karea_profiles_presence_realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles',
        },
        (payload) => {
          // Le message complète le profil déjà affiché, sans rien effacer (il ne contient pas les colonnes cachées :
          // solde, gains, date de naissance) ; d'une autre personne, seules les colonnes permises sont gardées
          if (payload.eventType === 'UPDATE') {
            const incoming = payload.new as Record<string, unknown>
            const updatedId = typeof incoming?.id === 'string' ? incoming.id : null
            if (!updatedId) return

            // Si c'est mon propre profil
            if (updatedId === currentUser.id) {
              setMyProfile((prev) => (prev && prev.id === updatedId ? mergeProfileUpdate(prev, incoming) : prev))
              return
            }

            // Si c'est un profil du genre opposé (une femme non vérifiée en est retirée)
            setProfiles((prev) => {
              const current = prev.find((p) => p.id === updatedId)
              const updatedProfile = current
                ? mergeProfileUpdate(current, incoming, { publicOnly: true })
                : (pickPublicFields(incoming) as PublicProfile)
              if (updatedProfile.gender === targetGender && isListedInGallery(updatedProfile)) {
                return sortProfiles(
                  current ? prev.map((p) => (p.id === updatedId ? updatedProfile : p)) : [...prev, updatedProfile]
                )
              }
              return current ? prev.filter((p) => p.id !== updatedId) : prev
            })
          } else if (payload.eventType === 'INSERT') {
            const newProfile = pickPublicFields(payload.new as Record<string, unknown>) as PublicProfile
            if (newProfile.gender === targetGender && newProfile.id !== currentUser.id && isListedInGallery(newProfile)) {
              setProfiles((prev) =>
                sortProfiles([...prev.filter((p) => p.id !== newProfile.id), newProfile])
              )
            }
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id: string })?.id
            if (deletedId) {
              setProfiles((prev) => prev.filter((p) => p.id !== deletedId))
            }
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [myProfile, currentUser, supabase, sortProfiles])

  // 3. Supabase Realtime : Écoute des sessions d'appel (Appels entrants, fin d'appel)
  useEffect(() => {
    if (!currentUser) return

    const callChannel = supabase
      .channel(`karea_calls_${currentUser.id}`)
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

          // A. Réception d'un appel entrant sonnant pour moi
          if (
            session.receiver_id === currentUser.id &&
            session.status === 'ringing' &&
            !activeCallRef.current
          ) {
            // Récupérer les informations de l'appelant
            const { data: callerProfile } = await supabase
              .from('profiles')
              .select(PUBLIC_PROFILE_COLUMNS)
              .eq('id', session.caller_id)
              .maybeSingle<PublicProfile>()

            if (callerProfile) {
              setIncomingCall({ session, caller: callerProfile })
            }
          }

          // B. L'appel entrant a été annulé ou manqué
          if (
            session.receiver_id === currentUser.id &&
            ['ended', 'rejected', 'missed', 'busy'].includes(session.status)
          ) {
            setIncomingCall((curr) => (curr?.session.id === session.id ? null : curr))
          }

          // C. Mon appel en cours a été terminé par l'autre participant ou solde épuisé
          if (
            activeCallRef.current &&
            activeCallRef.current.session.id === session.id &&
            ['ended', 'rejected', 'missed', 'busy'].includes(session.status)
          ) {
            console.log(`FIN APPEL (discover): session d'appel terminée côté serveur via Realtime avec statut '${session.status}'`)
            // « L'appel est terminé. » : affiché par la bannière de fin (un seul message par appel,
            // remplacé par « Solde insuffisant » ou « connexion perdue » si l'écran d'appel en sait plus)
            announceCallEnd({ sessionId: session.id, reason: 'ended' })
            setActiveCall(null)
          }

          // D. L'appel a été décroché par le correspondant (passage à in_progress)
          if (
            activeCallRef.current &&
            activeCallRef.current.session.id === session.id &&
            session.status === 'in_progress'
          ) {
            setActiveCall((curr) =>
              curr
                ? {
                    ...curr,
                    session: {
                      ...curr.session,
                      status: 'in_progress',
                      started_at: session.started_at,
                      duration_seconds: session.duration_seconds,
                    },
                  }
                : null
            )
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(callChannel)
    }
  }, [currentUser, supabase, showToast, t])

  // 5. Lancer un appel vidéo vers un profil (réservé aux comptes hommes)
  const handleCallClick = async (callee: PublicProfile) => {
    if (!currentUser || !myProfile) return

    const calleeName = callee.first_name || t('gallery.noName')

    // Une femme dont le profil n'est pas vérifié ne peut pas recevoir d'appels
    if (needsVerification(callee)) {
      showToast(t('verification.partnerUnavailable'))
      return
    }

    // Vérifier si le profil est occupé ou hors ligne
    if (isProfileOccupied(callee, onlineIds)) {
      showToast(t('gallery.partnerBusy', { name: calleeName }))
      return
    }

    if (!isProfileOnline(callee, onlineIds)) {
      showToast(t('gallery.partnerOffline', { name: calleeName }))
      return
    }

    // Elle a coupé ses appels vidéo (Paramètres du chat) ; le serveur le vérifie aussi
    if (callee.accepts_video_calls === false) {
      showToast(t('gallery.partnerCallsOff', { name: calleeName }))
      return
    }

    // Vérification du solde de tokens (doit avoir au moins 1 minute de tarif)
    const requiredTokens = Number(callee.price_per_minute ?? 25)
    const currentTokens = Number(myProfile.token_balance ?? 0)

    if (myProfile.gender === 'male' && currentTokens < requiredTokens) {
      // Nouvel homme qui a encore sa minute offerte : il appelle quand même (le serveur le revérifie).
      // Lecture manquante ou périmée : redemandée au serveur avant de l'envoyer vers la boutique.
      const latest = freeCall?.available ? freeCall : await refreshFreeCall()
      if (!latest?.available) {
        router.push('/recharge')
        return
      }
    }

    if (activeCall || isCalling) return

    setIsCalling(true)

    try {
      // 0. Nettoyage des appels et passage « en ligne » de l'ouverture terminés d'abord (comme avant, où la Galerie
      //    ne s'affichait qu'après eux) : le nettoyage ne peut jamais couper un appel lancé d'ici
      await callStateReadyRef.current

      // 1. Appel RPC
      const { data: sessionData, error: sessionError } = await supabase.rpc(
        'start_direct_call',
        {
          p_callee_id: callee.id,
        }
      )

      if (sessionError || !sessionData) {
        throw new Error(sessionError?.message || t('gallery.callFailed'))
      }

      const createdSession = sessionData as CallSession
      const channelName = createdSession.channel_name || `karea_${createdSession.id}`

      // 2. Token Agora RTC
      const agoraData = await fetchAgoraToken(supabase, channelName)

      // 3. Ouvrir l'écran de visioconférence
      setActiveCall({
        session: createdSession,
        partner: callee,
        isCaller: true,
        token: agoraData.token,
        tokenExpiresAt: agoraData.expiresAt,
        appId: agoraData.appId,
        channelName,
      })
    } catch (err: any) {
      console.error('Erreur appel:', err)
      // Minute offerte : cette femme a déjà offert toutes ses minutes aujourd'hui, il en choisit une autre
      if (isFreeCallWomanLimitError(err?.message)) {
        showToast(t('freeCall.womanLimit', { name: calleeName }))
        return
      }
      // Plus de minute offerte (déjà servie, autre appareil…) et pas assez de tokens : la boutique, comme avant
      if (myProfile.gender === 'male' && isInsufficientBalanceError(err?.message)) {
        void refreshFreeCall()
        router.push('/recharge')
        return
      }
      const verificationCode = getVerificationErrorCode(err?.message)
      showToast(
        isAccountRestrictedError(err?.message)
          ? t('account.restrictedError')
          : isCallsDisabledError(err?.message)
          ? t('gallery.partnerCallsOff', { name: calleeName })
          : verificationCode === 'partner'
          ? t('verification.partnerUnavailable')
          : verificationCode === 'self'
            ? t('verification.callBlockedSelf')
            : t('gallery.callFailed') // jamais le message technique du serveur
      )
    } finally {
      setIsCalling(false)
    }
  }

  // 6. Accepter un appel entrant
  const handleAcceptIncomingCall = async () => {
    if (!incomingCall || !currentUser) return

    const session = incomingCall.session
    const caller = incomingCall.caller
    setIncomingCall(null)
    setIsCalling(true)

    try {
      const { data: sessionData, error: acceptError } = await supabase.rpc(
        'accept_direct_call',
        {
          p_session_id: session.id,
        }
      )

      if (acceptError || !sessionData) {
        throw new Error(acceptError?.message || t('gallery.joinFailed'))
      }

      const activeSession = sessionData as CallSession
      const channelName = activeSession.channel_name || `karea_${activeSession.id}`

      const agoraData = await fetchAgoraToken(supabase, channelName)

      setActiveCall({
        session: activeSession,
        partner: caller,
        isCaller: false,
        token: agoraData.token,
        tokenExpiresAt: agoraData.expiresAt,
        appId: agoraData.appId,
        channelName,
      })
    } catch (err: any) {
      console.error('Erreur acceptation appel:', err)
      showToast(
        getVerificationErrorCode(err?.message)
          ? t('verification.callBlockedSelf')
          : t('gallery.joinFailed') // jamais le message technique du serveur
      )
    } finally {
      setIsCalling(false)
    }
  }

  // 7. Refuser un appel entrant
  const handleRejectIncomingCall = async () => {
    if (!incomingCall) return
    const sessionId = incomingCall.session.id
    setIncomingCall(null)

    try {
      await supabase.rpc('end_direct_call', {
        p_session_id: sessionId,
        p_reason: 'rejected',
      })
    } catch (err) {
      console.error('Erreur rejet appel:', err)
    }
  }

  // 8. Terminer un appel en cours (raccrocher)
  const handleEndActiveCall = useCallback(async () => {
    const currentActive = activeCallRef.current
    console.log('FIN APPEL (discover): handleEndActiveCall invoqué')
    setActiveCall(null)

    if (currentActive) {
      try {
        await supabase.rpc('end_direct_call', {
          p_session_id: currentActive.session.id,
          p_reason: 'ended',
        })
      } catch (err) {
        console.error('Erreur fin d’appel:', err)
      }
    }
  }, [supabase])

  // 9. Ouvrir la messagerie avec un profil (crée la conversation si besoin ou l'ouvre directement)
  const handleMessageClick = (profile: PublicProfile) => {
    router.push(`/messages?partner=${profile.id}`)
  }

  // 10. Ouvrir la page profil de la personne
  const handleProfileClick = (profile: PublicProfile) => {
    rememberOpenedFromDiscover(profile.id)
    router.push(profileHref(profile.id))
  }

  // 11. Bouton « Appeler » de la page profil : même parcours que depuis la grille
  const handleCallClickRef = useRef(handleCallClick)
  useEffect(() => {
    handleCallClickRef.current = handleCallClick
  })
  useEffect(() => {
    if (!pendingCallId || isLoading || !myProfile || !currentUser) return
    const calleeId = pendingCallId
    let cancelled = false
    const known = profiles.find((p) => p.id === calleeId)
    const lookup = known
      ? Promise.resolve(known)
      : supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq('id', calleeId)
          .maybeSingle<PublicProfile>()
          .then(({ data }) => data)
    lookup.then((callee) => {
      if (cancelled) return
      setPendingCallId(null)
      if (callee && myProfile.gender === 'male' && callee.gender === 'female') {
        void handleCallClickRef.current(callee)
      }
    })
    return () => {
      cancelled = true
    }
  }, [pendingCallId, isLoading, myProfile, currentUser, profiles, supabase])

  // Filtre par pays (globe) : s'applique aux deux onglets
  const chooseCountry = useCallback((code: string | null) => {
    setCountryFilter(code)
    saveCountryFilter(code)
  }, [])
  const closeCountrySheet = useCallback(() => setIsCountrySheetOpen(false), [])

  const isMan = myProfile?.gender === 'male' // Les hommes peuvent appeler, les femmes écrivent
  // « Populaire » et « Suivis » pour tout le monde : un homme voit les femmes qu'il suit, une femme les hommes qu'elle suit
  const activeSubTab: GallerySubTab = chosenSubTab

  const inSelectedCountry = (p: PublicProfile) => !countryFilter || toCountryCode(p.country) === countryFilter
  const tabProfiles = activeSubTab === 'following' ? sortedProfiles.filter((p) => followedUserIds.has(p.id)) : sortedProfiles
  const visibleProfiles = tabProfiles.filter(inSelectedCountry)
  const selectedCountryName = countryFilter ? countryName(countryFilter, locale, (key) => t(key as MessageKey)) : null

  if (isLoading) {
    return (
      <div
        lang={locale}
        dir={dir}
        className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3"
        role="status"
      >
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('gallery.loading')}</p>
      </div>
    )
  }

  const tabs: { id: GallerySubTab; label: MessageKey }[] = [
    { id: 'popular', label: 'gallery.popular' },
    { id: 'following', label: 'gallery.following' },
  ]

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col relative pb-24 transition-colors duration-200"
    >
      {/* ÉCRAN D'APPEL VIDÉO EN COURS (AGORA RTC) */}
      {activeCall && currentUser && myProfile && (
        <VideoCallRoom
          session={activeCall.session}
          partner={activeCall.partner}
          currentProfile={myProfile}
          isCaller={activeCall.isCaller}
          token={activeCall.token}
          tokenExpiresAt={activeCall.tokenExpiresAt}
          appId={activeCall.appId}
          channelName={activeCall.channelName}
          currentUserId={currentUser.id}
          onEndCall={handleEndActiveCall}
        />
      )}

      {/* Les appels entrants sont gérés globalement par le layout */}

      {/* Connexion à l'appel en cours */}
      {isCalling && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3" role="status">
          <Loader2 aria-hidden="true" className="w-12 h-12 text-[var(--app-primary)] animate-spin" />
          <p className="text-base font-semibold text-white">{t('gallery.connecting')}</p>
        </div>
      )}

      {/* Message passager : en bas, au-dessus de la barre (ne cache pas les onglets) */}
      {toastMessage && (
        <div className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="gallery-toast">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 ps-4 text-base text-[var(--app-text-primary)] shadow-2xl">
            <span className="font-medium">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t('gallery.close')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* En-tête : « Populaire » et « Suivis » en gros (actif en noir, l'autre en gris clair), globe fin à droite ;
          toujours visible pendant qu'on défile (fixé en haut, voir PinnedGalleryHeader) */}
      <PinnedGalleryHeader>
        <div role="tablist" aria-label={t('nav.gallery')} className="flex items-center gap-6">
          {tabs.map(({ id, label }) => {
            const selected = activeSubTab === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveSubTab(id)}
                className={`min-h-12 text-[22px] leading-none transition-colors cursor-pointer touch-manipulation ${
                  selected ? 'font-bold text-[var(--app-text-primary)]' : 'font-semibold text-[var(--app-text-muted)] opacity-70'
                }`}
                data-testid={`gallery-tab-${id}`}
              >
                {t(label)}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsCountrySheetOpen(true)}
          aria-haspopup="dialog"
          aria-label={selectedCountryName ? `${t('gallery.countryTitle')} : ${selectedCountryName}` : t('gallery.countryTitle')}
          title={selectedCountryName ?? t('gallery.allCountries')}
          className="relative -me-2 flex h-12 w-12 shrink-0 items-center justify-center text-[var(--app-text-primary)] cursor-pointer touch-manipulation"
          data-testid="gallery-globe"
        >
          <Earth aria-hidden="true" className="h-7 w-7" strokeWidth={1.5} />
          {/* Pays choisi : son petit drapeau sur le globe */}
          {countryFilter && (
            <span className="absolute bottom-1.5 end-1.5 rounded-full ring-2 ring-[var(--app-surface)]" data-testid="gallery-globe-flag">
              <CountryFlag code={countryFilter} round className="h-4 w-4" />
            </span>
          )}
        </button>
      </PinnedGalleryHeader>

      {/* Rappel de vérification (femmes non vérifiées uniquement) */}
      {needsVerification(myProfile) && <VerificationBanner className="mx-3 mb-2" />}

      {/* Minute d'appel offerte (nouvel homme, tant qu'elle n'a pas servi) */}
      {isMan && <FreeCallBanner freeCall={freeCall} className="mx-3 mb-2" />}

      {/* Installer Karea : juste après l'inscription on arrive ici (caché si Karea est déjà installé) */}
      <InstallBanner className="mx-3 mb-2" />

      {/* Grille sans fin : 2 colonnes, grandes photos verticales, très peu d'espace ; la liste repart du début, tour
          après tour (en ligne d'abord, ordre mélangé). Nouvelle grille, en haut, à chaque changement de pays ou d'onglet. */}
      <div className="flex-1 px-1">
        {visibleProfiles.length > 0 ? (
          <InfiniteGalleryGrid
            key={`${activeSubTab}:${countryFilter ?? 'all'}`}
            profiles={visibleProfiles}
            renderCard={(profile) => (
              <GalleryProfileCard
                profile={profile}
                photoUrl={profile.avatar_url ?? coverUrls.get(profile.id) ?? null}
                canCall={isMan}
                onCallClick={handleCallClick}
                onMessageClick={handleMessageClick}
                onProfileClick={handleProfileClick}
              />
            )}
          />
        ) : (
          <div className="flex flex-col items-center px-6 py-20 text-center" data-testid="gallery-empty">
            {countryFilter && tabProfiles.length > 0 ? (
              <CountryFlag code={countryFilter} round className="h-14 w-14" />
            ) : activeSubTab === 'following' ? (
              <Heart aria-hidden="true" className="h-12 w-12 text-[var(--app-text-muted)]" strokeWidth={1.5} />
            ) : (
              <Users aria-hidden="true" className="h-12 w-12 text-[var(--app-text-muted)]" strokeWidth={1.5} />
            )}
            <p className="mt-4 max-w-xs text-lg font-semibold text-[var(--app-text-primary)]">
              {countryFilter && tabProfiles.length > 0
                ? t('gallery.emptyCountry')
                : activeSubTab === 'following'
                  ? t(isMan ? 'gallery.emptyFollowing' : 'gallery.emptyFollowingWoman')
                  : t('gallery.emptyPopular')}
            </p>
            {activeSubTab === 'following' && tabProfiles.length === 0 && (
              <p className="mt-2 max-w-xs text-base text-[var(--app-text-muted)]" data-testid="gallery-empty-following-hint">
                {t(isMan ? 'gallery.emptyFollowingHint' : 'gallery.emptyFollowingHintWoman')}
              </p>
            )}
            {countryFilter && (
              <button
                type="button"
                onClick={() => chooseCountry(null)}
                className="mt-6 flex min-h-12 items-center rounded-full bg-[var(--app-surface-subtle)] px-8 text-base font-semibold text-[var(--app-text-primary)] cursor-pointer"
                data-testid="gallery-empty-all"
              >
                {t('gallery.allCountries')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Panneau des pays (monte du bas) */}
      {isCountrySheetOpen && (
        <CountryFilterSheet value={countryFilter} onSelect={chooseCountry} onClose={closeCountrySheet} />
      )}

      {/* Barre du bas (masquée pendant un appel vidéo) */}
      {!activeCall && <BottomNav />}
    </main>
  )
}
