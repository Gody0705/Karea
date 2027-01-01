'use client'

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack, IAgoraRTCRemoteUser } from 'agora-rtc-sdk-ng'
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  AlertTriangle,
  MapPin,
  ArrowLeftRight,
  Coins,
  Send,
  Flag,
  MessageCircle,
  MessageCircleOff,
  Gift as GiftIcon,
} from 'lucide-react'
import type { Profile, CallSession, Gift } from '@/types/database'
import { fetchMyProfile, type PublicProfile } from '@/lib/profile/publicProfile'
import Image from 'next/image'
import { createClient } from '@/lib/supabase/client'
import { GiftDrawer } from '@/components/gifts/GiftDrawer'
import { ReportDialog } from '@/components/reports/ReportDialog'
import { useI18n } from '@/components/i18n/I18nProvider'
import { MessageTranslation } from '@/components/messaging/MessageTranslation'
import { useMessageTranslations } from '@/components/messaging/useMessageTranslations'
import { CALL_ENDED_EVENT, type CallEndedDetail } from '@/lib/reports'
import { RechargeView } from '@/components/recharge/RechargeView'
import { useMarkCallOnScreen } from '@/lib/hooks/useCallOnScreen'
import { getVerificationErrorCode } from '@/lib/verification'
import { isAccountRestrictedError } from '@/lib/account'
import { fetchAgoraToken } from '@/lib/agora/token'
import { announceCallEnd, type CallEndReason } from '@/components/video/CallEndNotice'
import { fetchCallFreeMinutes } from '@/lib/newMen'

interface VideoCallRoomProps {
  session: CallSession
  partner: PublicProfile
  currentProfile: Profile
  isCaller: boolean
  token: string
  /** Fin de validité du jeton vidéo (renvoyée par agora-token) : sert à le renouveler à temps */
  tokenExpiresAt?: string | null
  appId: string
  channelName: string
  currentUserId: string
  onEndCall: () => void
}

interface LiveChatMessage {
  id: string
  senderId: string
  senderName: string
  content: string
  isMe: boolean
  timestamp: number
  /** Identifiant du message enregistré en base (connu à son arrivée en base) : sert à la traduction */
  messageId?: string
  /** Identifiant du message reçu en direct (broadcast) : évite d'afficher deux fois le même message */
  broadcastId?: string
  /** Mon message, en attente de l'accord du serveur (filtre des coordonnées) */
  pending?: boolean
}

interface ScreenBox {
  /** Hauteur de l'écran sans clavier (px) */
  fullHeight: number
  /** Hauteur cachée par le clavier (0 si fermé) */
  keyboardInset: number
  /** Décalage de la partie visible quand le navigateur fait glisser la page vers le haut */
  visibleTop: number
}

/** En dessous de cette hauteur, ce n'est pas le clavier (barre d'adresse qui apparaît…) */
const KEYBOARD_MIN_HEIGHT = 100
// Connexion à l'appel impossible : texte traduit à l'affichage
const CONNECT_FAILED = 'karea:connect-failed'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_PATTERN.test(value)

const FEMININE_GIFTS = new Set([
  'sucette',
  'glace',
  'rose',
  'bague',
  'robe de soirée',
  'voiture de sport',
  'croisière',
  'couronne',
  'île paradisiaque',
  'grande roue',
])

function formatGiftNotice(giftName: string, emoji: string, isMe: boolean): string {
  const isFem = FEMININE_GIFTS.has(giftName.toLowerCase().trim())
  if (isMe) {
    return `${giftName} envoyée ${emoji}`
  } else {
    return `${giftName} reçue ${emoji}`
  }
}

export const VideoCallRoom: React.FC<VideoCallRoomProps> = ({
  session,
  partner,
  currentProfile,
  isCaller,
  token,
  tokenExpiresAt,
  appId,
  channelName,
  currentUserId,
  onEndCall,
}) => {
  const supabase = useMemo(() => createClient(), [])

  // Références d'instances Agora
  const clientRef = useRef<IAgoraRTCClient | null>(null)
  const audioTrackRef = useRef<IMicrophoneAudioTrack | null>(null)
  const videoTrackRef = useRef<ICameraVideoTrack | null>(null)
  const isJoinedRef = useRef(false)
  const isLeavingRef = useRef(false)
  const isCleaningUpRef = useRef(false)
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const billingTimerRef = useRef<NodeJS.Timeout | null>(null)
  const isBillingTickRunningRef = useRef(false)

  // Référence du canal temps réel Supabase
  const callChannelRef = useRef<any>(null)

  // Éléments DOM pour l'affichage vidéo
  const localVideoRef = useRef<HTMLDivElement>(null)
  const remoteVideoRef = useRef<HTMLDivElement>(null)

  // États React pour l'interface utilisateur
  const [remoteUser, setRemoteUser] = useState<IAgoraRTCRemoteUser | null>(null)
  const [remoteHasVideo, setRemoteHasVideo] = useState(false)
  const [localTracksReady, setLocalTracksReady] = useState(false)
  const [isMicMuted, setIsMicMuted] = useState(false)
  const [isVideoMuted, setIsVideoMuted] = useState(false)
  const [isSwapped, setIsSwapped] = useState(false) // Permet d'inverser vidéo principale / vignette PiP
  const [callStatusText, setCallStatusText] = useState<string>(
    session.status === 'in_progress' ? 'En direct' : (isCaller ? 'Sonnerie chez votre correspondant...' : 'Connexion à la salle...')
  )
  const [callDuration, setCallDuration] = useState(Number(session.duration_seconds || 0))
  const [isJoined, setIsJoined] = useState(false)
  // CONNECT_FAILED : remplacé à l'affichage par un texte traduit (jamais le message technique d'Agora)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // --- Gestion de la facturation & soldes en temps réel ---
  const isMan = currentProfile.gender === 'male'
  const womanProfile = currentProfile.gender === 'female' ? currentProfile : partner
  // Tarif de l'appel (fixé par le serveur au début de l'appel) ; aucun tarif de secours écrit en dur
  const ratePerMinute = Math.floor(
    Number(session.price_per_minute || (session.call_type !== 'random' ? womanProfile?.price_per_minute : 0) || 0)
  )

  // Solde de l'homme (compte à rebours et cadeaux) : il n'est plus affiché pendant l'appel
  const [myTokenBalance, setMyTokenBalance] = useState<number | null>(
    isMan ? Math.floor(Number(currentProfile.token_balance ?? 0)) : null
  )
  // Tarif réellement appliqué par la facturation (renvoyé par le serveur) ; à défaut, ratePerMinute
  const [serverRatePerMinute, setServerRatePerMinute] = useState<number | null>(null)
  // Secondes déjà payées depuis le décrochage (serveur) : fin de la minute payée, pour le compte à rebours
  const [paidSeconds, setPaidSeconds] = useState<number | null>(null)
  // Le serveur a terminé l'appel (solde, absence, appel déjà terminé) : plus de compte à rebours
  const [isEndingByServer, setIsEndingByServer] = useState(false)
  // Boutique ouverte par-dessus l'appel : l'appel continue derrière
  const [isShopOpen, setIsShopOpen] = useState(false)
  // Minutes offertes par Karea dans cet appel (nouvel homme, appel direct) : lues sur le serveur après le décrochage
  const [freeMinutes, setFreeMinutes] = useState(0)
  const freeMinutesRef = useRef(0)

  // --- Gestion du CHAT pendant l'appel vidéo ---
  const [liveMessages, setLiveMessages] = useState<LiveChatMessage[]>([])
  const [chatInputText, setChatInputText] = useState('')
  const [isSendingMessage, setIsSendingMessage] = useState(false)
  // Explication polie quand le serveur refuse un message (numéro, e-mail, lien, pseudo…)
  const [chatNotice, setChatNotice] = useState<string | null>(null)
  // Écran et clavier virtuel : hauteur de l'écran sans clavier, place prise par le clavier,
  // et décalage quand le navigateur fait glisser la page vers le haut (voir 4.e)
  const [screenBox, setScreenBox] = useState<ScreenBox | null>(() =>
    typeof window === 'undefined' ? null : { fullHeight: window.innerHeight, keyboardInset: 0, visibleTop: 0 }
  )
  const chatInputRef = useRef<HTMLInputElement>(null)
  // Zone de chat masquée (messages + saisie) : on voit l'autre en entier
  const [isChatHidden, setIsChatHidden] = useState(false)
  // Dernier message visible au moment où le chat a été masqué (pour signaler les nouveaux)
  const [lastSeenMessageId, setLastSeenMessageId] = useState<string | null>(null)
  // Traduction des messages reçus dans une autre langue (DeepL, côté serveur)
  const { request: requestTranslation, translationOf } = useMessageTranslations()

  // --- Gestion des CADEAUX pendant l'appel vidéo ---
  const [isGiftDrawerOpen, setIsGiftDrawerOpen] = useState(false)
  const [isSendingGift, setIsSendingGift] = useState(false)
  const [activeGiftAnimation, setActiveGiftAnimation] = useState<{
    emoji: string
    giftName: string
    isMe: boolean
  } | null>(null)

  // Formatage de la durée d'appel (MM:SS)
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Référence stable pour le callback onEndCall afin d'éviter tout démontage intempestif
  const onEndCallRef = useRef(onEndCall)
  useEffect(() => {
    onEndCallRef.current = onEndCall
  }, [onEndCall])

  const partnerDisplayName = partner.first_name || 'Correspondant'

  // Les fenêtres qui s'ouvrent seules (ex. « Active les notifications ») attendent la fin de l'appel
  useMarkCallOnScreen()

  // Signalement pendant l'appel, puis proposition de signaler à la fin (PostCallReportPrompt)
  const { t, locale, dir } = useI18n()
  const [isReportOpen, setIsReportOpen] = useState(false)
  const reportDurationRef = useRef(callDuration)
  useEffect(() => {
    reportDurationRef.current = callDuration
  }, [callDuration])
  useEffect(() => {
    return () => {
      const detail: CallEndedDetail = {
        partnerId: partner.id,
        partnerName: partnerDisplayName,
        sessionId: session.id,
        connected: reportDurationRef.current > 0,
      }
      window.dispatchEvent(new CustomEvent(CALL_ENDED_EVENT, { detail }))
    }
  }, [partner.id, partnerDisplayName, session.id])

  // Nettoyage complet des pistes et du client Agora
  const cleanupAgora = useCallback(async () => {
    if (isCleaningUpRef.current) return
    isCleaningUpRef.current = true

    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }

    if (billingTimerRef.current) {
      clearInterval(billingTimerRef.current)
      billingTimerRef.current = null
    }

    try {
      if (audioTrackRef.current) {
        audioTrackRef.current.stop()
        audioTrackRef.current.close()
        audioTrackRef.current = null
      }

      if (videoTrackRef.current) {
        videoTrackRef.current.stop()
        videoTrackRef.current.close()
        videoTrackRef.current = null
      }

      const client = clientRef.current
      if (client) {
        client.removeAllListeners()
        if (
          client.connectionState === 'CONNECTED' ||
          client.connectionState === 'CONNECTING' ||
          client.connectionState === 'RECONNECTING'
        ) {
          await client.leave()
        }
        clientRef.current = null
      }
    } catch (err) {
      console.error('Erreur nettoyage Agora:', err)
    } finally {
      isJoinedRef.current = false
      isCleaningUpRef.current = false
      setLocalTracksReady(false)
      setRemoteHasVideo(false)
      setRemoteUser(null)
    }
  }, [])

  // Raccrocher déclenché par l'utilisateur ou par une condition de fin
  const handleHangup = useCallback(async (reason: string = 'non précisée') => {
    if (isLeavingRef.current) return
    isLeavingRef.current = true

    console.log(`FIN APPEL : ${reason}`)

    await cleanupAgora()
    onEndCallRef.current?.()
  }, [cleanupAgora])

  // Fin décidée hors de cet écran (serveur, autre personne, jeton expiré) : message clair, puis on raccroche.
  // La femme ne voit jamais « solde insuffisant » : pour elle, l'appel est simplement terminé.
  const endCallWithNotice = useCallback(
    (reason: CallEndReason, detail: string) => {
      if (isLeavingRef.current) return
      setIsEndingByServer(true)
      announceCallEnd({ sessionId: session.id, reason, partnerName: partnerDisplayName })
      void handleHangup(detail)
    },
    [session.id, partnerDisplayName, handleHangup]
  )

  // Jeton vidéo : renouvelé quand une nouvelle minute est payée (et avant son expiration).
  // Sans jetons courts (interrupteur coupé), le jeton dure une heure : renouvelé seulement vers la fin de l'heure.
  const tokenExpiresAtRef = useRef<number>(tokenExpiresAt ? Date.parse(tokenExpiresAt) || 0 : 0)
  const isRenewingTokenRef = useRef(false)
  const lastTokenRenewalRef = useRef(0)
  const renewAgoraToken = useCallback(
    async (why: string) => {
      if (!clientRef.current || !isJoinedRef.current || isLeavingRef.current || isRenewingTokenRef.current) return
      // Jamais en boucle : une demande toutes les 5 secondes au plus
      if (Date.now() - lastTokenRenewalRef.current < 5_000) return
      isRenewingTokenRef.current = true
      lastTokenRenewalRef.current = Date.now()
      try {
        const next = await fetchAgoraToken(supabase, channelName)
        const nextExpiresAt = Date.parse(next.expiresAt)
        // Un jeton qui ne dure pas plus longtemps que l'actuel ne sert à rien
        if (!Number.isFinite(nextExpiresAt) || nextExpiresAt <= tokenExpiresAtRef.current + 1_000) return
        const client = clientRef.current
        if (!client || !isJoinedRef.current || isLeavingRef.current) return
        await client.renewToken(next.token)
        tokenExpiresAtRef.current = nextExpiresAt
        console.log(`[appel] Jeton vidéo renouvelé (${why})`)
      } catch (err) {
        // Appel terminé ou minute non payée : le serveur refuse. Le battement suivant termine l'appel.
        console.warn('[appel] Renouvellement du jeton vidéo impossible :', err)
      } finally {
        isRenewingTokenRef.current = false
      }
    },
    [supabase, channelName]
  )
  // Références stables pour les écouteurs Agora (créés une seule fois)
  const renewAgoraTokenRef = useRef(renewAgoraToken)
  const endCallWithNoticeRef = useRef(endCallWithNotice)
  useEffect(() => {
    renewAgoraTokenRef.current = renewAgoraToken
    endCallWithNoticeRef.current = endCallWithNotice
  }, [renewAgoraToken, endCallWithNotice])

  // 1. Initialisation unique du client Agora RTC
  useEffect(() => {
    let isCancelled = false
    isLeavingRef.current = false
    isCleaningUpRef.current = false

    async function initAgora() {
      try {
        const AgoraRTC = (await import('agora-rtc-sdk-ng')).default
        AgoraRTC.setLogLevel(2)

        if (isCancelled) return

        const agoraClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' })
        clientRef.current = agoraClient

        agoraClient.on('connection-state-change', (curState, revState, reason) => {
          console.log(`[Agora RTC] État: ${revState} -> ${curState}${reason ? ` (raison: ${reason})` : ''}`)
        })

        // Jeton vidéo bientôt expiré (Agora prévient 30 s avant) : on en demande un nouveau
        agoraClient.on('token-privilege-will-expire', () => {
          void renewAgoraTokenRef.current('expiration proche')
        })

        // Jeton vidéo expiré : Agora coupe la vidéo, l'appel se termine proprement
        agoraClient.on('token-privilege-did-expire', () => {
          endCallWithNoticeRef.current('ended', 'jeton vidéo expiré')
        })

        agoraClient.on('user-published', async (user, mediaType) => {
          if (isCancelled || !clientRef.current) return
          await agoraClient.subscribe(user, mediaType)
          if (isCancelled) return

          setRemoteUser(user)

          if (mediaType === 'video') {
            setRemoteHasVideo(true)
            setCallStatusText('En direct')
            // Lecture directe de la vidéo distante dans le conteneur DOM
            if (remoteVideoRef.current && user.videoTrack) {
              try {
                user.videoTrack.play(remoteVideoRef.current)
              } catch (playErr) {
                console.warn('Erreur lecture directe vidéo distante:', playErr)
              }
            }
          }

          if (mediaType === 'audio') {
            user.audioTrack?.play()
          }
        })

        agoraClient.on('user-unpublished', (user, mediaType) => {
          if (mediaType === 'video') {
            setRemoteHasVideo(false)
          }
        })

        agoraClient.on('user-left', (_user, reason) => {
          console.log(`FIN APPEL : l'autre a raccroché (événement Agora user-left, raison Agora: ${reason || 'inconnue'})`)
          setRemoteUser(null)
          setRemoteHasVideo(false)
          setCallStatusText('Votre correspondant a raccroché.')
          announceCallEnd({ sessionId: session.id, reason: 'ended' })
          setTimeout(() => {
            handleHangup("l'autre a raccroché (événement Agora user-left)")
          }, 1200)
        })

        // Création résiliente des pistes audio et vidéo
        let micTrack: IMicrophoneAudioTrack | null = null
        let camTrack: ICameraVideoTrack | null = null

        try {
          micTrack = await AgoraRTC.createMicrophoneAudioTrack({ encoderConfig: 'speech_standard' })
        } catch (micErr) {
          console.warn('Microphone non détecté ou accès refusé:', micErr)
        }

        try {
          camTrack = await AgoraRTC.createCameraVideoTrack({
            encoderConfig: '720p_1',
            facingMode: 'user',
          })
        } catch (camErr) {
          console.warn('Caméra non détectée ou accès refusé:', camErr)
        }

        if (isCancelled) {
          micTrack?.stop()
          micTrack?.close()
          camTrack?.stop()
          camTrack?.close()
          return
        }

        if (!micTrack && !camTrack) {
          if (!isCancelled) {
            setErrorMessage('Aucun microphone ou caméra disponible sur cet appareil.')
          }
          return
        }

        if (micTrack) audioTrackRef.current = micTrack
        if (camTrack) {
          videoTrackRef.current = camTrack
          // Lecture directe de la vidéo locale dès sa création
          if (localVideoRef.current && !isVideoMuted) {
            try {
              camTrack.play(localVideoRef.current)
            } catch (playErr) {
              console.warn('Erreur lecture directe vidéo locale:', playErr)
            }
          }
        }
        setLocalTracksReady(true)

        // Rejoindre le canal
        await agoraClient.join(appId, channelName, token, currentUserId)
        if (isCancelled) {
          await agoraClient.leave()
          return
        }

        isJoinedRef.current = true
        setIsJoined(true)

        // Publication des flux locaux disponibles
        const tracksToPublish = [micTrack, camTrack].filter(Boolean) as (IMicrophoneAudioTrack | ICameraVideoTrack)[]
        if (tracksToPublish.length > 0) {
          await agoraClient.publish(tracksToPublish)
        }

        if (!isCancelled) {
          setCallStatusText(
            isCaller ? 'Sonnerie chez votre correspondant...' : 'En direct'
          )
        }
      } catch (err: any) {
        console.error('Erreur initialisation Agora:', err)
        if (!isCancelled) {
          setErrorMessage(CONNECT_FAILED)
        }
      }
    }

    initAgora()

    return () => {
      console.log('FIN APPEL : démontage du composant VideoCallRoom (cleanup useEffect Agora)')
      isCancelled = true
      cleanupAgora()
    }
  }, [appId, channelName, currentUserId, token, isCaller, cleanupAgora])

  // 2. Rendu et ré-attachement de la vidéo locale
  useEffect(() => {
    if (localTracksReady && videoTrackRef.current && localVideoRef.current && !isVideoMuted) {
      try {
        videoTrackRef.current.play(localVideoRef.current)
      } catch (err) {
        console.warn('Erreur lecture vidéo locale:', err)
      }
    }
  }, [localTracksReady, isVideoMuted, isSwapped])

  // 3. Rendu et ré-attachement de la vidéo distante
  useEffect(() => {
    if (remoteUser?.videoTrack && remoteHasVideo && remoteVideoRef.current) {
      try {
        remoteUser.videoTrack.play(remoteVideoRef.current)
      } catch (err) {
        console.warn('Erreur lecture vidéo distante:', err)
      }
    }
  }, [remoteUser, remoteHasVideo, isSwapped])

  // 4. Chronomètre de l'appel
  useEffect(() => {
    const isCallLive = !!remoteUser || session.status === 'in_progress' || (!isCaller && isJoined)
    if (isCallLive) {
      setCallStatusText('En direct')
      if (!timerRef.current) {
        timerRef.current = setInterval(() => {
          setCallDuration((prev) => prev + 1)
        }, 1000)
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [remoteUser, isCaller, isJoined, session.status])

  // 4.a bis Message de l'autre accepté par le serveur : affiché une seule fois (direct ou base)
  const addSavedMessage = useCallback(
    (row: { id: string; sender_id: string; content: string; created_at: string }, broadcastId?: string) => {
      setLiveMessages((prev) => {
        if (prev.some((m) => m.messageId === row.id)) return prev
        return [
          ...prev.slice(-4),
          {
            id: row.id,
            broadcastId,
            senderId: row.sender_id,
            senderName: partnerDisplayName,
            content: row.content,
            isMe: false,
            timestamp: new Date(row.created_at).getTime() || Date.now(),
            messageId: row.id,
          },
        ]
      })
    },
    [partnerDisplayName]
  )

  const showSavedMessage = useCallback(
    async (messageId: string, broadcastId?: string) => {
      const { data } = await supabase
        .from('messages')
        .select('id, sender_id, content, message_type, created_at')
        .eq('id', messageId)
        .maybeSingle<{ id: string; sender_id: string; content: string; message_type: string; created_at: string }>()
      if (data && data.sender_id === partner.id && data.message_type === 'text') addSavedMessage(data, broadcastId)
    },
    [supabase, partner.id, addSavedMessage]
  )

  // 4.b Chargement initial des soldes & canal Realtime unifié (Soldes, Chat & Cadeaux)
  useEffect(() => {
    let isMounted = true

    // Solde de l'homme : lu au début de l'appel, puis tenu à jour (minute facturée, recharge, cadeau)
    async function loadMyBalance() {
      if (!isMan) return
      try {
        // Son propre solde : par get_my_profile (la table ne donne plus le solde, même à soi)
        const { data } = await fetchMyProfile(supabase, currentUserId)
        if (isMounted && data) {
          setMyTokenBalance(Math.floor(Number(data.token_balance ?? 0)))
        }
      } catch (err) {
        console.error('Erreur chargement solde appel:', err)
      }
    }

    loadMyBalance()

    // Canal unique temps réel pour la session d'appel
    const channel = supabase.channel(`call_room_${session.id}`, {
      config: { broadcast: { self: false } },
    })

    if (isMan) {
      channel.on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${currentUserId}`,
        },
        (payload: any) => {
          if (isMounted && payload.new && payload.new.token_balance !== undefined) {
            setMyTokenBalance(Math.floor(Number(payload.new.token_balance ?? 0)))
          }
        }
      )
    }

    channel
      // Le texte brut envoyé en direct n'est plus affiché : seul compte le message accepté et enregistré
      // par le serveur (filtre des coordonnées). Son identifiant arrive ici ; on relit le message en base.
      .on('broadcast', { event: 'chat_message_saved' }, (payload) => {
        const data = (payload?.payload ?? null) as { id?: unknown; messageId?: unknown } | null
        if (!data || !isUuid(data.messageId)) return
        void showSavedMessage(data.messageId, typeof data.id === 'string' ? data.id : undefined)
      })
      // Réception de cadeau en direct (Broadcast)
      .on('broadcast', { event: 'call_gift' }, (payload: any) => {
        const giftData = payload?.payload || payload
        console.log('CADEAU APPEL : 6. Signal reçu par la femme, animation déclenchée :', giftData)
        if (giftData && giftData.giftName) {
          setActiveGiftAnimation({
            emoji: giftData.emoji || '🎁',
            giftName: giftData.giftName,
            isMe: false,
          })
        }
      })
      // Fallback Postgres Realtime sur les messages insérés
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${currentUserId}`,
        },
        (payload: any) => {
          const newMsg = payload?.new
          if (newMsg && newMsg.sender_id === partner.id && newMsg.message_type === 'text' && isUuid(newMsg.id)) {
            addSavedMessage({
              id: newMsg.id,
              sender_id: newMsg.sender_id,
              content: newMsg.content,
              created_at: newMsg.created_at,
            })
          }
        }
      )
      .subscribe()

    callChannelRef.current = channel

    return () => {
      isMounted = false
      supabase.removeChannel(channel)
      callChannelRef.current = null
    }
  }, [session.id, isMan, currentUserId, partner.id, partnerDisplayName, supabase, addSavedMessage, showSavedMessage])

  // 4.c Battement toutes les 3 secondes, envoyé par les DEUX personnes (G3).
  //     Le serveur compte la durée lui-même depuis le décrochage : le nombre envoyé n'est plus lu.
  //     Le battement de l'homme paie la minute due ; celui de la femme est un signe de vie.
  //     Si l'une des deux ne donne plus signe de vie, le serveur termine l'appel.
  const callDurationRef = useRef(0)
  useEffect(() => {
    callDurationRef.current = callDuration
  }, [callDuration])

  const hasRemoteUser = !!remoteUser
  useEffect(() => {
    const isCallLive = isJoined && (session.status === 'in_progress' || hasRemoteUser)
    if (!isCallLive) return

    const tickBilling = async () => {
      if (isBillingTickRunningRef.current || isLeavingRef.current) return
      isBillingTickRunningRef.current = true

      try {
        const { data, error } = await supabase.rpc('process_call_billing_tick', {
          p_session_id: session.id,
          p_elapsed_seconds: callDurationRef.current,
        })

        if (error) {
          console.warn('Erreur process_call_billing_tick:', error)
          return
        }
        if (!data || isLeavingRef.current) return

        // Fin décidée par le serveur : solde insuffisant (homme), l'autre absente, appel déjà terminé.
        // Juste après la minute offerte : « Ta minute offerte est terminée » (avec « Recharger »).
        if (data.should_hangup || (data.success === false && data.reason === 'call_ended')) {
          const free = freeMinutesRef.current
          const endedAfterFree =
            free > 0 &&
            (Number(data.current_minute) === free + 1 || (data.current_minute == null && callDurationRef.current <= free * 60 + 15))
          const reason: CallEndReason =
            data.reason === 'insufficient_balance' && isMan
              ? endedAfterFree
                ? 'free_ended'
                : 'balance'
              : data.reason === 'partner_absent'
                ? 'partner_absent'
                : 'ended'
          endCallWithNotice(reason, `serveur - ${data.reason || 'fin'}`)
          return
        }

        // Solde et tarif réels (serveur) : servent au compte à rebours de l'homme, rien n'est affiché
        if (isMan && data.man_balance !== undefined && data.man_balance !== null) {
          setMyTokenBalance(Math.floor(Number(data.man_balance)))
        }
        if (data.rate_per_minute !== undefined && data.rate_per_minute !== null && Number(data.rate_per_minute) > 0) {
          setServerRatePerMinute(Math.floor(Number(data.rate_per_minute)))
        }
        if (typeof data.paid_seconds === 'number' && Number.isFinite(data.paid_seconds)) {
          setPaidSeconds(Math.max(0, Math.floor(data.paid_seconds)))
        }
        // Chronomètre recalé sur la durée du serveur
        if (typeof data.elapsed_seconds === 'number' && Number.isFinite(data.elapsed_seconds)) {
          const serverElapsed = Math.max(0, Math.floor(data.elapsed_seconds))
          if (Math.abs(serverElapsed - callDurationRef.current) >= 2) setCallDuration(serverElapsed)
        }
        // Nouvelle minute payée au-delà du jeton vidéo actuel : jeton renouvelé
        if (typeof data.paid_until === 'string') {
          const paidUntil = Date.parse(data.paid_until)
          if (Number.isFinite(paidUntil) && paidUntil >= tokenExpiresAtRef.current - 5_000) {
            void renewAgoraToken('minute payée')
          }
        }
      } catch (err) {
        console.error('Erreur tick billing:', err)
      } finally {
        isBillingTickRunningRef.current = false
      }
    }

    void tickBilling()
    billingTimerRef.current = setInterval(tickBilling, 3000)

    return () => {
      if (billingTimerRef.current) {
        clearInterval(billingTimerRef.current)
        billingTimerRef.current = null
      }
    }
  }, [isJoined, hasRemoteUser, session.status, session.id, supabase, endCallWithNotice, renewAgoraToken, isMan])

  // 4.c bis Minute offerte : lue une fois l'appel décroché (la base la réserve au décrochage), homme qui appelle seulement.
  //        Rien n'est calculé ici : le serveur a décidé et paie la femme pour cette minute.
  const isCallConnected = isJoined && (session.status === 'in_progress' || hasRemoteUser)
  useEffect(() => {
    if (!isMan || !isCaller || session.call_type === 'random' || !isCallConnected) return
    let cancelled = false
    let retry: ReturnType<typeof setTimeout> | null = null
    const read = async (again: boolean) => {
      const minutes = await fetchCallFreeMinutes(supabase, session.id)
      if (cancelled) return
      if (minutes > 0) {
        freeMinutesRef.current = minutes
        setFreeMinutes(minutes)
      } else if (again) {
        // Décrochage tout juste enregistré : une seconde lecture un peu plus tard
        retry = setTimeout(() => void read(false), 4000)
      }
    }
    void read(true)
    return () => {
      cancelled = true
      if (retry) clearTimeout(retry)
    }
  }, [isMan, isCaller, session.call_type, session.id, isCallConnected, supabase])
  const isFreeMinuteNow = freeMinutes > 0 && callDuration < freeMinutes * 60 && !isEndingByServer

  // 4.d Compte à rebours de l'homme : son solde ne couvre plus la minute suivante.
  //     Fin de la minute payée donnée par le serveur (Hasard compris : minutes à 0:30, 1:30…).
  //     La facturation (serveur) coupe l'appel au début de la minute qu'il ne peut pas payer.
  const effectiveRatePerMinute = serverRatePerMinute ?? ratePerMinute
  const isLowBalance =
    isMan &&
    callDuration > 0 &&
    !isEndingByServer &&
    myTokenBalance !== null &&
    effectiveRatePerMinute > 0 &&
    myTokenBalance < effectiveRatePerMinute
  const secondsLeft =
    paidSeconds === null
      ? 59 - (callDuration % 60)
      : Math.min(59, Math.max(0, paidSeconds - 1 - callDuration))

  // 4.e Clavier virtuel (Android comme iPhone) : la vidéo garde toute la hauteur de l'écran, derrière ;
  //     seule la zone d'écriture (avec les messages) se place juste au-dessus du clavier.
  //     - Certains Android rétrécissent toute la page : on garde la hauteur de l'écran sans clavier.
  //     - D'autres font glisser la page vers le haut : on suit la partie visible (offsetTop).
  useEffect(() => {
    if (typeof window === 'undefined') return
    const vv = window.visualViewport
    let fullHeight = window.innerHeight
    let width = window.innerWidth
    const isTyping = () => {
      const el = document.activeElement
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)
    }

    const update = () => {
      const height = window.innerHeight
      // Hauteur sans clavier : relevée quand personne n'écrit, quand elle grandit, ou après une rotation
      if (window.innerWidth !== width || height > fullHeight || !isTyping()) fullHeight = height
      width = window.innerWidth
      const hidden = Math.round(fullHeight - (vv ? vv.height : height))
      const isOpen = hidden > KEYBOARD_MIN_HEIGHT
      const next: ScreenBox = {
        fullHeight,
        keyboardInset: isOpen ? hidden : 0,
        visibleTop: isOpen && vv ? Math.max(0, Math.round(vv.offsetTop)) : 0,
      }
      setScreenBox((prev) =>
        prev &&
        prev.fullHeight === next.fullHeight &&
        prev.keyboardInset === next.keyboardInset &&
        prev.visibleTop === next.visibleTop
          ? prev
          : next
      )
    }

    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    window.addEventListener('resize', update)

    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  const isKeyboardOpen = (screenBox?.keyboardInset ?? 0) > 0

  // 4.f Minuteur de 3 secondes pour l'animation de cadeau
  useEffect(() => {
    if (!activeGiftAnimation) return
    const timer = setTimeout(() => {
      console.log("CADEAU APPEL : 7. Fin de l'animation (3 secondes écoulées)")
      setActiveGiftAnimation(null)
    }, 3000)

    return () => clearTimeout(timer)
  }, [activeGiftAnimation])

  // 5. Bascule du microphone
  const toggleMic = async () => {
    if (!audioTrackRef.current) return
    const nextState = !isMicMuted
    await audioTrackRef.current.setEnabled(!nextState)
    setIsMicMuted(nextState)
  }

  // 6. Bascule de la caméra
  const toggleVideo = async () => {
    if (!videoTrackRef.current) return
    const nextState = !isVideoMuted
    await videoTrackRef.current.setEnabled(!nextState)
    setIsVideoMuted(nextState)
  }

  // 7 bis. Message enregistré : son identifiant part en direct chez l'autre, qui affiche aussitôt
  //        la traduction (même traduction DeepL et même mémoire que dans les conversations)
  const announceSavedMessage = async (rpcData: unknown, text: string, broadcastId: string) => {
    try {
      let messageId: unknown = (rpcData as { message?: { id?: unknown } } | null)?.message?.id
      if (!isUuid(messageId)) {
        // Réponse sans identifiant : on retrouve le message qu'on vient d'enregistrer
        const { data: saved } = await supabase
          .from('messages')
          .select('id')
          .eq('sender_id', currentUserId)
          .eq('receiver_id', partner.id)
          .eq('message_type', 'text')
          .eq('content', text)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle<{ id: string }>()
        messageId = saved?.id
      }
      if (!isUuid(messageId) || !callChannelRef.current) return
      callChannelRef.current.send({
        type: 'broadcast',
        event: 'chat_message_saved',
        payload: { id: broadcastId, messageId },
      })
    } catch (err) {
      // Sans identifiant, l'autre reçoit quand même le message par la base (postgres_changes)
      console.warn('Identifiant du message d’appel non transmis :', err)
    }
  }

  // 7. Envoi d'un message de chat pendant l'appel
  const handleSendChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const text = chatInputText.trim()
    if (!text || isSendingMessage) return

    const myDisplayName = currentProfile.first_name || 'Moi'
    console.log(`CHAT APPEL : 1. Envoi initié par ${myDisplayName} : "${text}"`)
    setIsSendingMessage(true)
    setChatInputText('')
    // Fermer le clavier après l'envoi
    chatInputRef.current?.blur()

    setChatNotice(null)

    const newMsg: LiveChatMessage = {
      id: `msg-${Date.now()}-${Math.random()}`,
      senderId: currentUserId,
      senderName: myDisplayName,
      content: text,
      isMe: true,
      timestamp: Date.now(),
      pending: true,
    }

    // 1. Affichage local, en attente de l'accord du serveur (rien ne part encore chez l'autre)
    setLiveMessages((prev) => [...prev.slice(-4), newMsg])

    // Refus (numéro, e-mail, lien, pseudo…) ou échec : le message disparaît, le texte revient dans la saisie
    const refuse = (blocked: boolean) => {
      setLiveMessages((prev) => prev.filter((m) => m.id !== newMsg.id))
      setChatInputText((current) => current || text)
      setChatNotice(t(blocked ? 'chat.contactBlocked' : 'chat.sendError'))
    }

    // 2. Enregistrement via send_call_message (gratuit pendant l'appel) : le serveur vérifie le texte
    try {
      const { data, error } = await supabase.rpc('send_call_message', {
        p_session_id: session.id,
        p_content: text,
      })
      const answer = data as { success?: boolean } | null
      const raw = `${error?.message ?? ''} ${JSON.stringify(data ?? '')}`

      if (error || answer?.success === false) {
        const blocked = raw.includes('KAREA_CONTACT_BLOCKED')
        // Refus pour coordonnées : cas normal, expliqué à l'écran ; on ne note que les vraies erreurs
        if (!blocked) console.warn('Message d’appel non enregistré :', error?.message ?? data)
        refuse(blocked)
      } else {
        // 3. Accepté : l'identifiant part en direct chez l'autre, qui relit le message en base
        setLiveMessages((prev) => prev.map((m) => (m.id === newMsg.id ? { ...m, pending: false } : m)))
        void announceSavedMessage(data, text, newMsg.id)
      }
    } catch (rpcErr) {
      console.error('Erreur RPC chat appel:', rpcErr)
      refuse(false)
    } finally {
      setIsSendingMessage(false)
    }
  }

  // 8. Envoi d'un cadeau pendant l'appel (Homme uniquement)
  const handleSendGift = async (gift: Gift) => {
    if (isSendingGift) return
    console.log(`CADEAU APPEL : 2. Envoi initié par l'homme (${gift.name}, ${gift.price} tokens)`)
    setIsSendingGift(true)

    try {
      const { data, error } = await supabase.rpc('send_gift', {
        p_receiver_id: partner.id,
        p_gift_id: gift.id,
      })

      if (error) {
        console.warn('Erreur send_gift:', error.message)
        // Texte clair pour la personne, jamais le message technique du serveur
        throw new Error(
          isAccountRestrictedError(error.message)
            ? t('account.restrictedError')
            : getVerificationErrorCode(error.message) === 'partner'
              ? t('verification.giftUnavailable')
              : t('chat.giftFailed')
        )
      }

      const res = data as any
      console.log('CADEAU APPEL : 3. RPC send_gift réussi, nouveau solde:', res?.new_balance)

      // 1. Mettre à jour immédiatement le solde affiché
      if (res?.new_balance !== undefined) {
        setMyTokenBalance(Math.floor(Number(res.new_balance)))
      }

      // 2. Déclencher l'animation 3s chez l'homme
      console.log("CADEAU APPEL : 4. Déclenchement de l'animation côté homme")
      setActiveGiftAnimation({
        emoji: gift.emoji,
        giftName: gift.name,
        isMe: true,
      })

      // 3. Diffuser le cadeau vers la femme via broadcast
      try {
        if (callChannelRef.current) {
          callChannelRef.current.send({
            type: 'broadcast',
            event: 'call_gift',
            payload: {
              emoji: gift.emoji,
              giftName: gift.name,
              price: gift.price,
            },
          })
          console.log('CADEAU APPEL : 5. Signal Realtime diffusé vers la femme')
        }
      } catch (broadcastErr) {
        console.warn('Erreur broadcast cadeau:', broadcastErr)
      }

      setIsGiftDrawerOpen(false)
    } catch (err) {
      console.error('Erreur envoi cadeau appel:', err)
      throw err
    } finally {
      setIsSendingGift(false)
    }
  }

  // 9. Gestion de la fermeture ou du changement d'onglet
  useEffect(() => {
    const handleBeforeUnload = () => {
      console.log("FIN APPEL : fermeture ou rechargement de l'onglet (beforeunload)")
      handleHangup("fermeture ou rechargement de l'onglet (beforeunload)")
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [handleHangup])

  // 10. Masquer / afficher la zone de chat (messages + saisie)
  const toggleChat = () => {
    if (isChatHidden) {
      setIsChatHidden(false)
      return
    }
    chatInputRef.current?.blur()
    setLastSeenMessageId(liveMessages.length > 0 ? liveMessages[liveMessages.length - 1].id : null)
    setIsChatHidden(true)
  }
  // Chat masqué : un message de l'autre est arrivé depuis
  const unseenFrom =
    lastSeenMessageId === null ? 0 : liveMessages.findIndex((m) => m.id === lastSeenMessageId) + 1
  const hasUnseenMessage = isChatHidden && liveMessages.slice(unseenFrom).some((m) => !m.isMe)

  // Classes de disposition pour l'inversion des vidéos
  const fullScreenClasses = 'absolute inset-0 z-0 bg-stone-950 flex items-center justify-center transition-all duration-300'
  const pipClasses = 'absolute top-4 right-4 z-20 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden bg-stone-900 border-2 border-stone-700/80 shadow-2xl shadow-black/80 cursor-pointer group transition-all duration-300 hover:scale-105 active:scale-95'

  // Toujours au premier plan : posé à la racine de la page, au-dessus de toutes les fenêtres de l'appli
  // (elles montent au plus à z-[95]) ; seul l'appel entrant (z-[1000]) passe au-dessus.
  return createPortal(
    <div
      lang={locale}
      dir={dir}
      className="fixed inset-x-0 top-0 h-dvh z-[900] bg-black flex flex-col justify-between overflow-hidden animate-in fade-in duration-300"
      // Toute la hauteur de l'écran, même clavier ouvert : la vidéo reste en plein écran derrière le clavier.
      // Le bas du contenu (zone d'écriture) s'arrête juste au-dessus du clavier.
      style={
        screenBox
          ? { top: screenBox.visibleTop, height: screenBox.fullHeight, paddingBottom: screenBox.keyboardInset }
          : undefined
      }
      data-testid="call-screen"
    >
      {/* 1. CONTENEUR VIDÉO DISTANTE (Correspondant) */}
      <div
        className={!isSwapped ? fullScreenClasses : pipClasses}
        onClick={isSwapped ? () => setIsSwapped(false) : undefined}
      >
        <div
          ref={remoteVideoRef}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            remoteHasVideo ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Fallback quand l'autre utilisateur n'a pas activé sa vidéo ou est en attente */}
        {!remoteHasVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 bg-gradient-to-b from-[#1E1110] via-stone-950 to-black text-center">
            <div className="relative">
              <div
                className={`rounded-full border-2 border-[#E05A47]/40 overflow-hidden relative shadow-2xl shadow-red-950/80 mx-auto ${
                  !isSwapped ? 'w-28 h-28 sm:w-32 sm:h-32' : 'w-12 h-12'
                }`}
              >
                {partner.avatar_url ? (
                  <Image
                    src={partner.avatar_url}
                    alt={partnerDisplayName}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-tr from-[#E05A47] to-[#F59E0B] flex items-center justify-center font-extrabold text-white text-xl">
                    {partnerDisplayName.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              {!isSwapped && (
                <div className="absolute -inset-2 rounded-full border border-[#E05A47] animate-ping opacity-30 pointer-events-none" />
              )}
            </div>

            {!isSwapped && (
              <>
                <h2 className="text-xl font-black text-white mt-5 drop-shadow">
                  {partnerDisplayName}
                </h2>
                {partner.city && (
                  <p className="text-xs text-stone-300 mt-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#E05A47]" />
                    {partner.city}
                  </p>
                )}

                <div className="mt-4 px-4 py-1.5 rounded-full bg-stone-900/80 border border-stone-800 backdrop-blur-md flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  <span className="text-xs text-stone-200 font-medium">{callStatusText}</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Badge d'identification si la vidéo distante est en vignette PiP */}
        {isSwapped && (
          <div className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-md text-[9px] font-bold text-white flex items-center gap-1">
            <span className="truncate max-w-[70px]">{partnerDisplayName}</span>
            <ArrowLeftRight className="w-2.5 h-2.5 opacity-60" />
          </div>
        )}
      </div>

      {/* 2. CONTENEUR VIDÉO LOCALE (Moi) */}
      <div
        className={isSwapped ? fullScreenClasses : pipClasses}
        onClick={!isSwapped ? () => setIsSwapped(true) : undefined}
      >
        <div
          ref={localVideoRef}
          className={`w-full h-full object-cover ${isVideoMuted ? 'opacity-0' : 'opacity-100'}`}
        />

        {isVideoMuted && (
          <div className="absolute inset-0 bg-stone-900 flex flex-col items-center justify-center p-2 text-stone-400">
            <VideoOff className={`${isSwapped ? 'w-10 h-10' : 'w-5 h-5'} text-stone-500 mb-1`} />
            <span className={`${isSwapped ? 'text-xs' : 'text-[9px]'} font-medium text-center`}>
              Caméra éteinte
            </span>
          </div>
        )}

        {/* Badge d'identification */}
        <div className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-md text-[9px] font-bold text-white flex items-center gap-1">
          <span>Moi {isMicMuted ? '🔇' : ''}</span>
          {!isSwapped && <ArrowLeftRight className="w-2.5 h-2.5 opacity-60" />}
        </div>
      </div>

      {/* 3. EN-TÊTE : DURÉE, TARIF, SIGNALEMENT ET COMPTE À REBOURS (aucun compteur de tokens) */}
      <header className="relative z-10 px-4 pt-4 flex flex-col gap-2.5 pointer-events-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {/* Durée de l'appel */}
            <div className="px-3 py-1.5 rounded-2xl bg-black/60 backdrop-blur-xl border border-white/10 text-white flex items-center gap-2 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-xs font-mono font-bold tracking-wider">
                {formatDuration(callDuration)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tarif de la femme affiché discrètement */}
            {effectiveRatePerMinute > 0 && (
              <div className="px-2.5 py-1 rounded-xl bg-black/50 backdrop-blur-md border border-white/10 text-[10px] text-stone-300 font-semibold">
                {effectiveRatePerMinute} t/min
              </div>
            )}

            {/* Signaler la personne pendant l'appel */}
            <button
              type="button"
              onClick={() => setIsReportOpen(true)}
              className="pointer-events-auto w-9 h-9 rounded-xl bg-black/50 backdrop-blur-md border border-white/10 text-white/80 hover:text-red-300 hover:border-red-400/50 flex items-center justify-center cursor-pointer"
              title={t('report.title', { name: partnerDisplayName })}
              aria-label={t('report.title', { name: partnerDisplayName })}
              data-testid="call-report-button"
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="self-start px-3 py-1.5 rounded-xl bg-red-950/90 border border-red-500/50 text-red-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span>{errorMessage === CONNECT_FAILED ? t('call.connectFailed') : errorMessage}</span>
          </div>
        )}
      </header>

      {/* COMPTE À REBOURS (homme) : le solde ne couvre plus la minute suivante.
          Placé sous la petite vidéo (en haut à droite) pour que « Recharger » ne soit jamais caché. */}
      {isLowBalance && !isShopOpen && (
        <div className="absolute inset-x-0 top-[176px] sm:top-[220px] z-30 px-4 flex justify-center pointer-events-none">
          <div
            className="pointer-events-auto w-full max-w-sm rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-500/95 via-orange-500/95 to-rose-600/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-xl text-white flex items-center gap-3 animate-in fade-in zoom-in-95 duration-300"
            role="alert"
            data-testid="call-low-balance"
            data-free={isFreeMinuteNow ? 'true' : undefined}
          >
            <div className="relative w-14 h-14 shrink-0">
              <svg viewBox="0 0 56 56" className="absolute inset-0 w-14 h-14 -rotate-90" aria-hidden>
                <circle cx="28" cy="28" r="24" fill="rgba(0,0,0,0.25)" stroke="rgba(255,255,255,0.25)" strokeWidth="4" />
                <circle
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke="white"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 24}
                  strokeDashoffset={2 * Math.PI * 24 * (1 - secondsLeft / 59)}
                  className="transition-[stroke-dashoffset] duration-1000 ease-linear"
                />
              </svg>
              <span
                className="absolute inset-0 flex items-center justify-center text-xl font-black font-mono tabular-nums"
                data-testid="call-countdown"
              >
                {secondsLeft}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold leading-tight text-white/90 flex items-center gap-1">
                {isFreeMinuteNow && <GiftIcon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />}
                {isFreeMinuteNow ? t('freeCall.inCallCountdown') : t('call.lowBalance')}
              </p>
              <p className="text-sm font-black leading-tight mt-0.5">{t('call.timeLeft', { seconds: secondsLeft })}</p>
            </div>
            <button
              type="button"
              onClick={() => setIsShopOpen(true)}
              className="shrink-0 min-h-11 rounded-2xl bg-white px-3.5 py-2.5 text-sm font-black text-rose-600 shadow-lg flex items-center gap-1.5 cursor-pointer hover:scale-105 active:scale-95 transition-all animate-pulse"
              data-testid="call-recharge-button"
            >
              <Coins className="w-4 h-4" />
              {t('call.recharge')}
            </button>
          </div>
        </div>
      )}

      {/* MINUTE OFFERTE (homme qui a aussi des tokens) : petite pastille, l'appel continue ensuite normalement */}
      {isFreeMinuteNow && !isLowBalance && !isShopOpen && (
        <div className="absolute inset-x-0 top-[176px] sm:top-[220px] z-30 px-4 flex justify-center pointer-events-none">
          <div
            className="rounded-full border border-white/20 bg-black/60 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md flex items-center gap-1.5"
            role="status"
            data-testid="call-free-minute"
          >
            <GiftIcon aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
            {t('freeCall.inCall')}
          </div>
        </div>
      )}

      {/* 4. ZONE CENTRALE : BULLES DE MESSAGES FLOTTANTES (Style Live TikTok) */}
      <div className="relative flex-1 flex flex-col justify-end px-4 pointer-events-none pb-2">
        <div className="max-w-[280px] sm:max-w-xs flex flex-col gap-1.5 mb-2">
          {!isChatHidden &&
            liveMessages.slice(-5).map((msg) => (
            <div
              key={msg.id}
              className={`px-3 py-1.5 rounded-2xl bg-black/60 backdrop-blur-md border border-white/15 text-white text-xs shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200 flex flex-col break-words ${msg.pending ? 'opacity-60' : ''}`}
              data-testid="call-chat-message"
              data-pending={msg.pending ? 'true' : 'false'}
            >
              <span
                className={`text-[10px] font-bold leading-none mb-0.5 ${
                  msg.isMe ? 'text-amber-300' : 'text-pink-300'
                }`}
              >
                {msg.isMe ? 'Moi' : msg.senderName}
              </span>
              <span className="leading-snug text-stone-100 text-[11px] select-none">
                {msg.content}
              </span>
              {/* Message reçu dans une autre langue : sa traduction juste en dessous, en plus petit */}
              {!msg.isMe && msg.messageId && (
                <MessageTranslation
                  messageId={msg.messageId}
                  text={translationOf(msg.messageId)}
                  onVisible={requestTranslation}
                  className="mt-0.5 leading-snug text-[10px] text-white/70 select-none"
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 5. ZONE INFÉRIEURE : BARRE DE CHAT & CONTRÔLES D'APPEL */}
      <div className="relative z-20 flex flex-col gap-2" data-testid="call-bottom">
        {/* Bouton masquer / afficher le chat + barre de saisie transparente ("Écris un message…").
            Clavier ouvert : posée juste au-dessus du clavier (voir 4.e). */}
        {chatNotice && !isChatHidden && (
          <div className="mx-5 flex items-start gap-2 rounded-2xl bg-black/70 backdrop-blur-xl border border-amber-400/50 px-3 py-2 text-[11px] leading-snug text-amber-100 shadow-2xl" role="status" data-testid="call-chat-notice">
            <span className="flex-1">{chatNotice}</span>
            <button type="button" onClick={() => setChatNotice(null)} className="text-amber-200/80 font-bold cursor-pointer" aria-label={t('chat.close')}>
              ✕
            </button>
          </div>
        )}
        <div className={`px-5 flex items-center gap-2 ${isKeyboardOpen ? 'pb-2' : ''}`} data-testid="call-input-row">
          <button
            type="button"
            onClick={toggleChat}
            className="relative w-11 h-11 shrink-0 rounded-full bg-black/45 backdrop-blur-xl border border-white/20 text-white flex items-center justify-center shadow-2xl cursor-pointer hover:border-amber-400/80 active:scale-95 transition-all"
            title={isChatHidden ? t('call.showChat') : t('call.hideChat')}
            aria-label={isChatHidden ? t('call.showChat') : t('call.hideChat')}
            aria-pressed={isChatHidden}
            data-testid="call-chat-toggle"
          >
            {isChatHidden ? <MessageCircle className="w-4.5 h-4.5" /> : <MessageCircleOff className="w-4.5 h-4.5" />}
            {hasUnseenMessage && (
              <span
                className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-rose-500 border-2 border-black"
                role="img"
                aria-label={t('call.newMessage')}
                data-testid="call-chat-unseen"
              />
            )}
          </button>
          {!isChatHidden && (
            <form
              onSubmit={handleSendChatMessage}
              className="flex-1 flex items-center gap-2 bg-black/45 backdrop-blur-xl border border-white/20 rounded-full px-4 py-2 shadow-2xl focus-within:border-amber-400/80 transition-all"
            >
              <input
                ref={chatInputRef}
                type="text"
                placeholder="Écris un message…"
                value={chatInputText}
                onChange={(e) => {
                  setChatInputText(e.target.value)
                  if (chatNotice) setChatNotice(null)
                }}
                data-testid="call-chat-input"
                disabled={isSendingMessage}
                className="flex-1 bg-transparent text-xs text-white placeholder:text-stone-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInputText.trim() || isSendingMessage}
                className="w-7 h-7 rounded-full bg-gradient-to-tr from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed hover:scale-105 active:scale-95 transition-all shadow-md"
                aria-label="Envoyer le message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>

        {/* Barre de contrôles flottante (Micro, Raccrocher, Caméra, Cadeau pour l'homme).
            Masquée pendant l'écriture (clavier ouvert), elle revient dès que le clavier se ferme. */}
        <footer
          className={`pb-8 px-6 pt-1 ${isKeyboardOpen ? 'hidden' : 'flex'} items-center justify-center gap-4 sm:gap-5 bg-gradient-to-t from-black/90 via-black/40 to-transparent`}
          data-testid="call-controls"
        >
          {/* Bouton Microphone */}
          <button
            type="button"
            onClick={toggleMic}
            className={`w-13 h-13 rounded-full flex items-center justify-center shadow-xl transition-all duration-200 cursor-pointer active:scale-95 ${
              isMicMuted
                ? 'bg-rose-600 text-white shadow-rose-950/50'
                : 'bg-stone-800/90 text-white border border-stone-700 hover:bg-stone-700'
            }`}
            title={isMicMuted ? 'Activer le micro' : 'Couper le micro'}
            aria-label="Microphone"
          >
            {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Bouton Raccrocher */}
          <button
            type="button"
            onClick={() => handleHangup('clic manuel sur le bouton raccrocher')}
            className="w-16 h-16 rounded-full bg-gradient-to-tr from-red-600 to-rose-600 text-white flex items-center justify-center shadow-2xl shadow-red-950 hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer border-2 border-white/20"
            title="Raccrocher l'appel"
            aria-label="Raccrocher"
          >
            <PhoneOff className="w-7 h-7 text-white" />
          </button>

          {/* Bouton Caméra */}
          <button
            type="button"
            onClick={toggleVideo}
            className={`w-13 h-13 rounded-full flex items-center justify-center shadow-xl transition-all duration-200 cursor-pointer active:scale-95 ${
              isVideoMuted
                ? 'bg-rose-600 text-white shadow-rose-950/50'
                : 'bg-stone-800/90 text-white border border-stone-700 hover:bg-stone-700'
            }`}
            title={isVideoMuted ? 'Activer la caméra' : 'Couper la caméra'}
            aria-label="Caméra vidéo"
          >
            {isVideoMuted ? (
              <VideoOff className="w-5 h-5" />
            ) : (
              <VideoIcon className="w-5 h-5" />
            )}
          </button>

          {/* Bouton Cadeau (HOMME uniquement) */}
          {isMan && (
            <button
              type="button"
              onClick={() => {
                console.log('CADEAU APPEL : 1. Ouverture du tiroir de cadeaux')
                setIsGiftDrawerOpen(true)
              }}
              className="w-13 h-13 rounded-full flex items-center justify-center shadow-xl transition-all duration-200 cursor-pointer active:scale-95 bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 border border-amber-300 text-white hover:scale-105 shadow-amber-950/60"
              title="Offrir un cadeau"
              aria-label="Offrir un cadeau"
            >
              <span className="text-xl">🎁</span>
            </button>
          )}
        </footer>
      </div>

      {/* 6. ANIMATION DE CADEAU GÉANT AU CENTRE (3 secondes) */}
      {activeGiftAnimation && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center pointer-events-none animate-in fade-in zoom-in-75 duration-300">
          <div className="relative flex flex-col items-center">
            <span className="text-7xl sm:text-8xl filter drop-shadow-2xl animate-bounce">
              {activeGiftAnimation.emoji}
            </span>
            <div
              className={`mt-4 px-5 py-2 rounded-full border shadow-2xl backdrop-blur-xl flex items-center gap-2 ${
                activeGiftAnimation.isMe
                  ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                  : 'bg-pink-950/90 border-pink-400 text-pink-200'
              }`}
            >
              <span className="text-sm font-black">
                {formatGiftNotice(activeGiftAnimation.giftName, activeGiftAnimation.emoji, activeGiftAnimation.isMe)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 7. TIROIR DE CADEAUX (GiftDrawer) */}
      {isMan && (
        <GiftDrawer
          isOpen={isGiftDrawerOpen}
          onClose={() => {
            console.log('CADEAU APPEL : Fermeture du tiroir de cadeaux')
            setIsGiftDrawerOpen(false)
          }}
          onSendGift={handleSendGift}
          currentUserBalance={myTokenBalance ?? 0}
          receiverName={partnerDisplayName}
          isSending={isSendingGift}
        />
      )}

      {/* 8. BOUTIQUE PAR-DESSUS L'APPEL (l'appel continue derrière : son et vidéo) */}
      {isShopOpen && (
        <div className="absolute inset-0 z-[70] flex flex-col bg-[var(--app-bg)]" data-testid="call-shop">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-950 text-white text-xs border-b border-white/10">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="font-semibold truncate">
              {t('call.inCall')} · {formatDuration(callDuration)}
              {isLowBalance && (
                <span className="text-amber-300 font-black"> · {t('call.timeLeft', { seconds: secondsLeft })}</span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setIsShopOpen(false)}
              className="ms-auto shrink-0 min-h-11 rounded-full bg-white/15 px-3.5 py-1.5 font-bold cursor-pointer hover:bg-white/25"
              data-testid="call-shop-close"
            >
              {t('call.backToCall')}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <RechargeView onClose={() => setIsShopOpen(false)} />
          </div>
        </div>
      )}

      {/* 9. SIGNALEMENT (l'appel continue en arrière-plan) */}
      {isReportOpen && (
        <ReportDialog
          reporterId={currentUserId}
          reportedId={partner.id}
          reportedName={partnerDisplayName}
          callSessionId={session.id}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </div>,
    document.body
  )
}
