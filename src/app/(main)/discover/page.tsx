'use client'

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { GalleryProfileCard } from '@/components/gallery/GalleryProfileCard'
import { DefaultAvatar } from '@/components/photos/DefaultAvatar'
import { SignOutButton } from '@/components/auth/SignOutButton'
import { VideoCallRoom } from '@/components/video/VideoCallRoom'
import { IncomingCallModal } from '@/components/video/IncomingCallModal'
import { BottomNav } from '@/components/navigation/BottomNav'
import { useTheme } from '@/contexts/ThemeContext'
import { fetchAgoraToken } from '@/lib/agora/token'
import {
  Users,
  Video,
  Flame,
  Radio,
  Search,
  X,
  Loader2,
  Heart,
  Sparkles,
} from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import type { Profile, CallSession, Follow } from '@/types/database'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { useI18n } from '@/components/i18n/I18nProvider'
import { VerificationBanner } from '@/components/verification/VerificationBanner'
import { getVerificationErrorCode, isListedInGallery, needsVerification } from '@/lib/verification'
import { fetchCoverPhotoUrls } from '@/lib/photos/profilePhotos'
import { subscribeAvatarChanges, withAvatar } from '@/lib/photos/avatarSync'
import { profileHref, rememberOpenedFromDiscover } from '@/lib/profile/navigation'
import { isAccountRestricted, isAccountRestrictedError } from '@/lib/account'

interface ActiveCallState {
  session: CallSession
  partner: Profile
  isCaller: boolean
  token: string
  appId: string
  channelName: string
}

interface IncomingCallState {
  session: CallSession
  caller: Profile
}

type GallerySubTab = 'popular' | 'following'

// Tri intelligent : En ligne et libre en premier, puis Occupé, puis Hors ligne
function sortProfilesByPresence(list: Profile[], onlineIds: Set<string> | null): Profile[] {
  const getWeight = (p: Profile) => {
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
  const { t } = useI18n()

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [followedUserIds, setFollowedUserIds] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [activeSubTab, setActiveSubTab] = useState<GallerySubTab>('popular')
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

  // Référence toujours à jour de l'utilisateur (évite la valeur figée à null dans les écouteurs)
  const currentUserRef = useRef<SupabaseUser | null>(null)
  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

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
    (list: Profile[]): Profile[] => sortProfilesByPresence(list, onlineIdsRef.current),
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
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!isMounted) return

        if (!user) {
          router.push('/login')
          return
        }

        setCurrentUser(user)

        // Récupérer le profil connecté
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle<Profile>()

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

        // Nettoyage des appels orphelins éventuels et passage à online
        try {
          await supabase.rpc('reset_my_call_state')
        } catch {
          // Fallback direct
        }

        await supabase
          .from('profiles')
          .update({
            status: 'online',
            in_call: false,
            last_seen_at: new Date().toISOString(),
          })
          .eq('id', user.id)

        // Charger les profils suivis par cet utilisateur
        const { data: followsData } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id)

        if (isMounted && followsData) {
          const ids = new Set<string>(followsData.map((f: { following_id: string }) => f.following_id))
          setFollowedUserIds(ids)
        }

        // Déterminer le genre opposé
        const oppositeGender = profile.gender === 'male' ? 'female' : 'male'

        // Charger les profils du genre opposé (hors profil personnel)
        const { data: oppositeProfiles } = await supabase
          .from('profiles')
          .select('*')
          .eq('gender', oppositeGender)
          .neq('id', user.id)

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
          if (payload.eventType === 'UPDATE') {
            const updatedProfile = payload.new as Profile

            // Si c'est mon propre profil
            if (updatedProfile.id === currentUser.id) {
              setMyProfile(updatedProfile)
              return
            }

            // Si c'est un profil du genre opposé (une femme non vérifiée en est retirée)
            if (updatedProfile.gender === targetGender && isListedInGallery(updatedProfile)) {
              setProfiles((prev) => {
                const exists = prev.some((p) => p.id === updatedProfile.id)
                const nextList = exists
                  ? prev.map((p) => (p.id === updatedProfile.id ? updatedProfile : p))
                  : [...prev, updatedProfile]
                return sortProfiles(nextList)
              })
            } else {
              setProfiles((prev) => prev.filter((p) => p.id !== updatedProfile.id))
            }
          } else if (payload.eventType === 'INSERT') {
            const newProfile = payload.new as Profile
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
              .select('*')
              .eq('id', session.caller_id)
              .maybeSingle<Profile>()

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
            showToast('L’appel est terminé.')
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
  }, [currentUser, supabase, showToast])

  // 4. Suivre / Ne plus suivre un profil
  const handleToggleFollow = async (targetProfile: Profile) => {
    if (!currentUser) return

    const isCurrentlyFollowed = followedUserIds.has(targetProfile.id)
    const targetName = targetProfile.first_name || 'cet utilisateur'

    // Mise à jour optimiste de l'état
    setFollowedUserIds((prev) => {
      const next = new Set(prev)
      if (isCurrentlyFollowed) {
        next.delete(targetProfile.id)
      } else {
        next.add(targetProfile.id)
      }
      return next
    })

    try {
      if (isCurrentlyFollowed) {
        await supabase
          .from('follows')
          .delete()
          .match({ follower_id: currentUser.id, following_id: targetProfile.id })

        showToast(`Vous ne suivez plus ${targetName}.`)
      } else {
        await supabase
          .from('follows')
          .insert({ follower_id: currentUser.id, following_id: targetProfile.id })

        showToast(`Vous suivez désormais ${targetName} !`)
      }
    } catch (err) {
      console.error('Erreur follow:', err)
      // Rollback
      setFollowedUserIds((prev) => {
        const rollback = new Set(prev)
        if (isCurrentlyFollowed) {
          rollback.add(targetProfile.id)
        } else {
          rollback.delete(targetProfile.id)
        }
        return rollback
      })
    }
  }

  // 5. Lancer un appel vidéo vers un profil (réservé aux comptes hommes)
  const handleCallClick = async (callee: Profile) => {
    if (!currentUser || !myProfile) return

    const calleeName = callee.first_name || 'cet utilisateur'

    // Une femme dont le profil n'est pas vérifié ne peut pas recevoir d'appels
    if (needsVerification(callee)) {
      showToast(t('verification.partnerUnavailable'))
      return
    }

    // Vérifier si le profil est occupé ou hors ligne
    if (isProfileOccupied(callee, onlineIds)) {
      showToast(`${calleeName} est actuellement déjà en appel.`)
      return
    }

    if (!isProfileOnline(callee, onlineIds)) {
      showToast(`${calleeName} n'est pas en ligne pour le moment.`)
      return
    }

    // Vérification du solde de tokens (doit avoir au moins 1 minute de tarif)
    const requiredTokens = Number(callee.price_per_minute ?? 25)
    const currentTokens = Number(myProfile.token_balance ?? 0)

    if (myProfile.gender === 'male' && currentTokens < requiredTokens) {
      router.push('/recharge')
      return
    }

    if (activeCall || isCalling) return

    setIsCalling(true)

    try {
      // 1. Appel RPC
      const { data: sessionData, error: sessionError } = await supabase.rpc(
        'start_direct_call',
        {
          p_callee_id: callee.id,
        }
      )

      if (sessionError || !sessionData) {
        throw new Error(sessionError?.message || 'Impossible d’initialiser l’appel.')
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
        appId: agoraData.appId,
        channelName,
      })
    } catch (err: any) {
      console.error('Erreur appel:', err)
      const verificationCode = getVerificationErrorCode(err?.message)
      showToast(
        isAccountRestrictedError(err?.message)
          ? t('account.restrictedError')
          : verificationCode === 'partner'
          ? t('verification.partnerUnavailable')
          : verificationCode === 'self'
            ? t('verification.callBlockedSelf')
            : err?.message || 'Échec de la connexion à l’appel vidéo.'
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
        throw new Error(acceptError?.message || 'Cet appel n’est plus disponible.')
      }

      const activeSession = sessionData as CallSession
      const channelName = activeSession.channel_name || `karea_${activeSession.id}`

      const agoraData = await fetchAgoraToken(supabase, channelName)

      setActiveCall({
        session: activeSession,
        partner: caller,
        isCaller: false,
        token: agoraData.token,
        appId: agoraData.appId,
        channelName,
      })
    } catch (err: any) {
      console.error('Erreur acceptation appel:', err)
      showToast(
        getVerificationErrorCode(err?.message)
          ? t('verification.callBlockedSelf')
          : err?.message || 'Impossible de rejoindre l’appel.'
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
  const handleMessageClick = (profile: Profile) => {
    router.push(`/messages?partner=${profile.id}`)
  }

  // 10. Ouvrir la page profil de la personne
  const handleProfileClick = (profile: Profile) => {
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
          .select('*')
          .eq('id', calleeId)
          .maybeSingle<Profile>()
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

  // Filtrage par recherche
  const filterList = (list: Profile[]) => {
    return list.filter((p) => {
      const query = searchQuery.toLowerCase().trim()
      if (!query) return true
      const nameMatch = p.first_name?.toLowerCase().includes(query)
      const cityMatch = p.city?.toLowerCase().includes(query)
      const countryMatch = p.country?.toLowerCase().includes(query)
      return nameMatch || cityMatch || countryMatch
    })
  }

  const filteredPopularProfiles = filterList(sortedProfiles)
  const followedProfiles = sortedProfiles.filter((p) => followedUserIds.has(p.id))
  const filteredFollowedProfiles = filterList(followedProfiles)

  const onlineCount = profiles.filter((p) => isProfileOnline(p, onlineIds)).length
  const oppositeGenderLabel = myProfile?.gender === 'female' ? 'Hommes' : 'Femmes'
  const isMan = myProfile?.gender === 'male' // Les hommes voient le bouton d'appel, les femmes non

  const { currentTheme } = useTheme()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-[var(--app-primary)] border-t-transparent animate-spin" />
        <p className="text-xs text-[var(--app-text-muted)] font-medium tracking-wide">
          Chargement de la galerie en direct...
        </p>
      </div>
    )
  }

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-32 sm:pb-36 transition-colors duration-200">
      {/* 1. ÉCRAN D'APPEL VIDÉO EN COURS (AGORA RTC) */}
      {activeCall && currentUser && myProfile && (
        <VideoCallRoom
          session={activeCall.session}
          partner={activeCall.partner}
          currentProfile={myProfile}
          isCaller={activeCall.isCaller}
          token={activeCall.token}
          appId={activeCall.appId}
          channelName={activeCall.channelName}
          currentUserId={currentUser.id}
          onEndCall={handleEndActiveCall}
        />
      )}

      {/* MODAL D'APPEL ENTRANT géré globalement par layout.tsx */}

      {/* Halos lumineux d'ambiance adaptés au thème */}
      <div className="absolute top-0 -left-20 w-72 h-72 bg-[var(--app-halo-1)] rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 -right-20 w-72 h-72 bg-[var(--app-halo-2)] rounded-full blur-3xl pointer-events-none" />

      {/* Overlay de chargement pendant l'initialisation de l'appel */}
      {isCalling && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-10 h-10 text-[var(--app-primary)] animate-spin" />
          <p className="text-xs font-semibold text-white">
            Connexion au serveur vidéo en cours...
          </p>
        </div>
      )}

      {/* Notification Toast */}
      {toastMessage && (
        <div className="fixed top-5 inset-x-4 max-w-md mx-auto z-50 animate-in fade-in slide-in-from-top duration-300">
          <div className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-primary)] text-[var(--app-text-primary)] text-xs flex items-center justify-between shadow-2xl backdrop-blur-xl gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-white"
                style={{ backgroundImage: currentTheme.buttonGradient }}
              >
                <Video className="w-3.5 h-3.5" />
              </div>
              <span className="font-medium">{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* En-tête de la Galerie */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-2 border-b border-[var(--app-border)] space-y-3 transition-colors duration-200">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-2xl flex items-center justify-center shadow-md text-white"
              style={{ backgroundImage: currentTheme.buttonGradient }}
            >
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-[var(--app-text-primary)]">
                Karea
              </h1>
              <div className="flex items-center gap-1.5 text-[10px] text-[var(--app-text-muted)] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Vous êtes en ligne ({myProfile?.first_name || 'Moi'})</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Ma photo de profil : accès direct à mon profil */}
            <Link
              href="/profile"
              className="relative w-9 h-9 rounded-full overflow-hidden border-2 border-[var(--app-primary)] shadow-sm shrink-0"
              aria-label={myProfile?.first_name || 'Mon profil'}
              data-testid="header-avatar"
            >
              {myProfile?.avatar_url ? (
                <Image src={myProfile.avatar_url} alt="" fill sizes="36px" className="object-cover" />
              ) : (
                <DefaultAvatar label={myProfile?.first_name || ''} />
              )}
            </Link>
            <SignOutButton />
          </div>
        </div>

        {/* Sous-onglets : Populaire / Suivre */}
        <div className="flex items-center gap-6 pt-1 border-b border-[var(--app-border-subtle)] pb-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('popular')}
            className={`text-sm font-extrabold pb-2 relative transition-all cursor-pointer ${
              activeSubTab === 'popular'
                ? 'text-[var(--app-primary)]'
                : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
            }`}
          >
            <span>Populaire</span>
            {activeSubTab === 'popular' && (
              <span
                className="absolute bottom-0 inset-x-0 h-0.5 rounded-full shadow-sm"
                style={{ backgroundColor: currentTheme.primaryColor }}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('following')}
            className={`text-sm font-extrabold pb-2 relative transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'following'
                ? 'text-[var(--app-primary)]'
                : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
            }`}
          >
            <span>Suivre</span>
            {followedUserIds.size > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[var(--app-primary-subtle)] border border-[var(--app-primary)] text-[10px] text-[var(--app-primary)] font-bold">
                {followedUserIds.size}
              </span>
            )}
            {activeSubTab === 'following' && (
              <span
                className="absolute bottom-0 inset-x-0 h-0.5 rounded-full shadow-sm"
                style={{ backgroundColor: currentTheme.primaryColor }}
              />
            )}
          </button>
        </div>

        {/* Barre de recherche et statistiques en temps réel */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)] pointer-events-none" />
            <input
              type="text"
              placeholder={
                activeSubTab === 'popular'
                  ? `Rechercher parmi les ${oppositeGenderLabel.toLowerCase()}...`
                  : 'Rechercher parmi vos profils suivis...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl pl-8 pr-3 py-2 text-xs text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:outline-none focus:border-[var(--app-primary)] shadow-sm transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="px-3 py-2 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[11px] font-bold text-emerald-500 flex items-center gap-1.5 shrink-0 shadow-sm">
            <Radio className="w-3 h-3 animate-pulse text-emerald-500" />
            <span>{onlineCount} disponibles</span>
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <div className="p-3.5 sm:p-4 flex-1">
        {/* Rappel de vérification (femmes non vérifiées uniquement) */}
        {needsVerification(myProfile) && <VerificationBanner className="mb-3.5" />}

        {/* SOUS-ONGLET 1 : POPULAIRE (Grille de profils) */}
        {activeSubTab === 'popular' && (
          <>
            {filteredPopularProfiles.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
                {filteredPopularProfiles.map((profile) => (
                  <GalleryProfileCard
                    key={profile.id}
                    profile={profile}
                    photoUrl={profile.avatar_url ?? coverUrls.get(profile.id) ?? null}
                    isFollowed={followedUserIds.has(profile.id)}
                    canCall={isMan}
                    onCallClick={handleCallClick}
                    onMessageClick={handleMessageClick}
                    onProfileClick={handleProfileClick}
                    onToggleFollow={handleToggleFollow}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 px-4 space-y-4">
                <div className="w-14 h-14 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] mx-auto flex items-center justify-center text-[var(--app-primary)] shadow-sm">
                  <Users className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[var(--app-text-primary)]">
                    {searchQuery
                      ? 'Aucun résultat correspondant'
                      : `Aucun profil de ${oppositeGenderLabel.toLowerCase()} pour l’instant`}
                  </h3>
                  <p className="text-xs text-[var(--app-text-muted)] max-w-xs mx-auto">
                    {searchQuery
                      ? 'Essayez de rechercher avec un autre mot-clé ou une autre ville.'
                      : `Dès qu’un profil de type ${oppositeGenderLabel.toLowerCase()} s'inscrit, il apparaîtra automatiquement ici en temps réel.`}
                  </p>
                </div>
              </div>
            )}
          </>
        )}

        {/* SOUS-ONGLET 2 : SUIVRE (Profils suivis) */}
        {activeSubTab === 'following' && (
          <>
            {filteredFollowedProfiles.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
                {filteredFollowedProfiles.map((profile) => (
                  <GalleryProfileCard
                    key={profile.id}
                    profile={profile}
                    photoUrl={profile.avatar_url ?? coverUrls.get(profile.id) ?? null}
                    isFollowed={true}
                    canCall={isMan}
                    onCallClick={handleCallClick}
                    onMessageClick={handleMessageClick}
                    onProfileClick={handleProfileClick}
                    onToggleFollow={handleToggleFollow}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-24 px-6 space-y-4 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-primary)] shadow-sm">
                  <Heart className="w-8 h-8" />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <h3 className="text-base font-bold text-[var(--app-text-primary)]">
                    {searchQuery
                      ? 'Aucun profil suivi ne correspond à la recherche'
                      : 'Aucun profil suivi pour l’instant'}
                  </h3>
                  <p className="text-xs text-[var(--app-text-muted)] leading-relaxed font-medium">
                    {searchQuery
                      ? 'Essayez avec un autre nom ou filtrez sans recherche.'
                      : 'Cliquez sur le bouton « Suivre » d’un profil dans la galerie populaire pour l’ajouter à vos favoris.'}
                  </p>
                </div>
                {!searchQuery && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('popular')}
                      className="px-4 py-2 rounded-xl text-white text-xs font-bold shadow-md hover:opacity-95 transition-all cursor-pointer"
                      style={{ backgroundImage: currentTheme.buttonGradient }}
                    >
                      Explorer la galerie populaire
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Barre de navigation du bas (masquée pendant un appel vidéo) */}
      {!activeCall && <BottomNav />}
    </main>
  )
}
