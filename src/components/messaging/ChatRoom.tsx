'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { formatMessageTime } from '@/lib/utils/date'
import {
  ArrowLeft,
  Send,
  Lock,
  Unlock,
  Check,
  CheckCheck,
  Video,
  Sparkles,
  Loader2,
  Coins,
  Hourglass,
  Flag,
  ShieldAlert,
  MessageCircleHeart,
} from 'lucide-react'
import type { Profile, Conversation, Message, Gift } from '@/types/database'
import { fetchMyProfile, type PublicProfile } from '@/lib/profile/publicProfile'
import { GiftDrawer } from '@/components/gifts/GiftDrawer'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { useI18n } from '@/components/i18n/I18nProvider'
import { VerifiedBadge } from '@/components/verification/VerifiedBadge'
import { getVerificationErrorCode, needsVerification } from '@/lib/verification'
import { isAccountRestrictedError } from '@/lib/account'
import { MessageTranslation } from '@/components/messaging/MessageTranslation'
import { useMessageTranslations } from '@/components/messaging/useMessageTranslations'
import { CallLogLine } from '@/components/messaging/CallLogLine'
import { MessageMedia } from '@/components/messaging/MessageMedia'
import { MediaComposer } from '@/components/messaging/MediaComposer'
import { ReportDialog } from '@/components/reports/ReportDialog'
import {
  MEDIA_URL_TTL_SECONDS,
  MESSAGE_MEDIA_BUCKET,
  isMediaMessage,
  loadSeenMedia,
  saveSeenMedia,
} from '@/lib/messaging/media'

interface ChatRoomProps {
  conversation: Conversation
  currentUserId: string
  currentUserGender: 'male' | 'female'
  currentUserProfile?: Profile | null
  partner: PublicProfile
  initialMessages: Message[]
}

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

export const ChatRoom: React.FC<ChatRoomProps> = ({
  conversation: initialConv,
  currentUserId,
  currentUserGender,
  currentUserProfile,
  partner,
  initialMessages,
}) => {
  const router = useRouter()
  const supabase = createClient()
  const { t } = useI18n()

  const [conversation, setConversation] = useState<Conversation>(initialConv)
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [inputText, setInputText] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isUnlocking, setIsUnlocking] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  // Explication polie au-dessus de la saisie (coordonnées refusées, photo refusée…)
  const [notice, setNotice] = useState<string | null>(null)
  const [isReportOpen, setIsReportOpen] = useState(false)

  // Photos et vidéos : liens signés (courte durée) et photos déjà dévoilées sur cet appareil
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({})
  const requestedPathsRef = useRef<Set<string>>(new Set())
  const [seenMedia, setSeenMedia] = useState<Set<string>>(() =>
    typeof window === 'undefined' ? new Set() : loadSeenMedia(currentUserId)
  )

  // Gestion des cadeaux
  const [isGiftDrawerOpen, setIsGiftDrawerOpen] = useState(false)
  const [isSendingGift, setIsSendingGift] = useState(false)
  const [currentUserBalance, setCurrentUserBalance] = useState<number>(
    Math.floor(Number(currentUserProfile?.token_balance ?? 0))
  )

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const displayName = partner.first_name || 'Utilisateur'
  const onlineIds = useOnlineIds()
  const isOccupied = isProfileOccupied(partner, onlineIds)
  const isOnline = isProfileOnline(partner, onlineIds)

  const isMan = currentUserGender === 'male'
  const isUnlocked = !isMan || conversation.is_unlocked_by_man
  // Femme non vérifiée : la messagerie reste ouverte, mais ni appel ni cadeau (bloqués aussi par la base)
  const partnerNotVerified = needsVerification(partner)
  const canSendGift = isMan && !partnerNotVerified

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior })
  }, [])

  // Défilement automatique au chargement initial
  useEffect(() => {
    scrollToBottom('auto')
  }, [scrollToBottom])

  // Traduction des messages reçus (DeepL, côté serveur) : les traductions agrandissent les bulles.
  // Si la discussion était tout en bas à leur arrivée, elle y reste (le dernier message reste visible).
  const keepLatestInView = useCallback(() => {
    const list = messagesEndRef.current?.parentElement
    if (!list || list.scrollHeight - list.scrollTop - list.clientHeight > 80) return // lecture plus haut : on ne bouge pas
    setTimeout(() => {
      list.scrollTop = list.scrollHeight
    }, 50)
  }, [])
  const { request: requestTranslation, translationOf } = useMessageTranslations({ onArrive: keepLatestInView })

  // Synchronisation du solde de l'utilisateur en direct
  useEffect(() => {
    if (!currentUserId) return

    // Son propre solde : par get_my_profile (la table ne donne plus le solde, même à soi)
    async function fetchBalance() {
      const { data } = await fetchMyProfile(supabase, currentUserId)
      const balance = Number(data?.token_balance)
      if (data && Number.isFinite(balance)) {
        setCurrentUserBalance(Math.floor(balance))
      }
    }

    fetchBalance()

    const balanceChannel = supabase
      .channel(`profile-balance-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${currentUserId}`,
        },
        (payload) => {
          const updated = payload.new as Partial<Profile>
          if (updated && updated.token_balance !== undefined && updated.token_balance !== null) {
            setCurrentUserBalance(Math.floor(Number(updated.token_balance)))
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(balanceChannel)
    }
  }, [currentUserId, supabase])

  // Marquer immédiatement les messages comme lus dès l'entrée dans la conversation
  useEffect(() => {
    async function markAsRead() {
      try {
        await supabase.rpc('mark_messages_as_read', {
          p_conversation_id: conversation.id,
        })
      } catch {
        // Ignorer
      }
    }

    markAsRead()
  }, [conversation.id, supabase])

  // Liens signés pour les photos et vidéos affichées (une seule demande groupée)
  const signMediaPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return
      const { data } = await supabase.storage.from(MESSAGE_MEDIA_BUCKET).createSignedUrls(paths, MEDIA_URL_TTL_SECONDS)
      const found: Record<string, string> = {}
      for (const item of data ?? []) {
        if (item.path && item.signedUrl && !item.error) found[item.path] = item.signedUrl
      }
      if (Object.keys(found).length > 0) setMediaUrls((prev) => ({ ...prev, ...found }))
    },
    [supabase]
  )

  useEffect(() => {
    const missing = messages
      .filter(isMediaMessage)
      .map((m) => m.media_path as string)
      .filter((path) => !requestedPathsRef.current.has(path))
    if (missing.length === 0) return
    missing.forEach((path) => requestedPathsRef.current.add(path))
    void signMediaPaths(missing)
  }, [messages, signMediaPaths])

  // Lien expiré ou refusé : on en redemande un (une fois)
  const refreshMediaUrl = useCallback((path: string) => void signMediaPaths([path]), [signMediaPaths])

  const revealMedia = useCallback(
    (messageId: string) => {
      setSeenMedia((prev) => {
        const next = new Set(prev)
        next.add(messageId)
        saveSeenMedia(currentUserId, next)
        return next
      })
    },
    [currentUserId]
  )

  // Écoute Realtime sur les messages et la conversation
  useEffect(() => {
    const channel = supabase
      .channel(`chat-room-${conversation.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          const newMsg = payload.new as Message
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev
            return [...prev, newMsg]
          })

          // Si le message est reçu par moi, le marquer comme lu en base
          if (newMsg.receiver_id === currentUserId) {
            supabase.rpc('mark_messages_as_read', {
              p_conversation_id: conversation.id,
            })
          }

          setTimeout(() => scrollToBottom('smooth'), 100)
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation.id}`,
        },
        (payload) => {
          const updatedMsg = payload.new as Message
          setMessages((prev) =>
            prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
          )
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
          filter: `id=eq.${conversation.id}`,
        },
        (payload) => {
          const updatedConv = payload.new as Conversation
          setConversation(updatedConv)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [conversation.id, currentUserId, scrollToBottom, supabase])

  // Envoi de message texte ordinaire
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const content = inputText.trim()
    if (!content || isSending) return

    if (!isUnlocked) {
      setToastMessage('Vous devez débloquer cette discussion pour envoyer un message.')
      return
    }

    setIsSending(true)
    setInputText('')

    try {
      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversation.id,
          sender_id: currentUserId,
          receiver_id: partner.id,
          content,
          message_type: 'text',
          is_read: false,
        })
        .select()
        .single()

      if (error) {
        // Le texte revient dans la saisie ; explication polie si la base l'a refusé
        setInputText(content)
        if (error.message.includes('KAREA_CONTACT_BLOCKED')) setNotice(t('chat.contactBlocked'))
        else if (error.message.includes('KAREA_ACCOUNT_RESTRICTED')) setNotice(t('chat.restricted'))
        else setNotice(t('chat.sendError'))
      } else if (data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.id)) return prev
          return [...prev, data]
        })
        setTimeout(() => scrollToBottom('smooth'), 100)
      }
    } catch {
      setNotice(t('chat.sendError'))
      setInputText(content)
    } finally {
      setIsSending(false)
    }
  }

  const handleMediaSent = (saved: Message) => {
    setNotice(null)
    setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]))
    setTimeout(() => scrollToBottom('smooth'), 100)
  }

  // Envoi d'un cadeau via RPC atomique send_gift
  const handleSendGift = async (gift: Gift) => {
    if (isSendingGift) return
    setIsSendingGift(true)

    try {
      const { data, error } = await supabase.rpc('send_gift', {
        p_receiver_id: partner.id,
        p_gift_id: gift.id,
      })

      if (error) {
        // Texte clair pour la personne, jamais le message technique du serveur
        const message = isAccountRestrictedError(error.message)
          ? t('account.restrictedError')
          : getVerificationErrorCode(error.message) === 'partner'
            ? t('verification.giftUnavailable')
            : t('chat.giftFailed')
        setToastMessage(message)
        throw new Error(message)
      }

      const res = data as {
        success?: boolean
        message?: string
        new_balance?: number
      } | null

      if (res?.new_balance !== undefined) {
        setCurrentUserBalance(Math.floor(Number(res.new_balance)))
      }

      setIsGiftDrawerOpen(false)
      setToastMessage(`Cadeau ${gift.name} ${gift.emoji} envoyé avec succès !`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erreur lors de l'envoi du cadeau."
      setToastMessage(msg)
      throw err
    } finally {
      setIsSendingGift(false)
    }
  }

  // Déblocage par l'homme (règle asymétrique)
  const handleUnlockConversation = async () => {
    if (isUnlocking) return
    setIsUnlocking(true)

    try {
      const { error } = await supabase.rpc('unlock_conversation', {
        p_conversation_id: conversation.id,
      })

      if (error) {
        setToastMessage(`Impossible de débloquer : ${error.message}`)
      } else {
        setConversation((prev) => ({
          ...prev,
          is_unlocked_by_man: true,
          unlocked_at: new Date().toISOString(),
        }))
        setToastMessage('Discussion débloquée avec succès ! Vous pouvez maintenant écrire.')
      }
    } catch {
      setToastMessage('Erreur lors du déblocage de la discussion.')
    } finally {
      setIsUnlocking(false)
    }
  }

  return (
    <div className="flex flex-col h-dvh h-screen max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] overflow-hidden relative transition-colors duration-200">
      {/* Toast de notification */}
      {toastMessage && (
        <div className="fixed top-4 inset-x-4 max-w-sm mx-auto z-50 animate-in fade-in slide-in-from-top duration-300">
          <div className="p-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-primary)]/60 text-[var(--app-text-primary)] text-xs flex items-center justify-between shadow-2xl backdrop-blur-md">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] ml-2 text-sm font-bold"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* En-tête de la discussion */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-xl px-4 py-3 border-b border-[var(--app-border)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/messages"
            className="w-9 h-9 rounded-full bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:border-[var(--app-border-hover)] transition-all cursor-pointer shrink-0"
            aria-label="Retour aux messages"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          {/* Photo & Statut */}
          <div className="relative w-10 h-10 rounded-full shrink-0">
            <div className="w-full h-full rounded-full overflow-hidden border border-[var(--app-border)] bg-[var(--app-surface)]">
              {partner.avatar_url ? (
                <Image
                  src={partner.avatar_url}
                  alt={displayName}
                  width={40}
                  height={40}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  style={{ background: 'var(--app-button-gradient)' }}
                  className="w-full h-full flex items-center justify-center text-sm font-bold text-white"
                >
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <span
              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[var(--app-bg)] ${
                isOccupied
                  ? 'bg-rose-500'
                  : isOnline
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-stone-500'
              }`}
            />
          </div>

          {/* Nom et statut textuel */}
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--app-text-primary)] truncate flex items-center gap-1.5">
              <span>{displayName}</span>
              {partner.gender === 'female' && partner.is_verified && (
                <VerifiedBadge variant="icon" className="w-4 h-4" />
              )}
            </h2>
            <p className="text-[10px] text-[var(--app-text-muted)] flex items-center gap-1">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOccupied
                    ? 'bg-rose-500'
                    : isOnline
                    ? 'bg-emerald-400'
                    : 'bg-stone-500'
                }`}
              />
              <span>
                {isOccupied ? 'En appel vidéo' : isOnline ? 'En ligne' : 'Hors ligne'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
        {/* Signaler la personne (la conversation est jointe au signalement par la base) */}
        <button
          type="button"
          onClick={() => setIsReportOpen(true)}
          className="w-9 h-9 rounded-full bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-secondary)] hover:text-rose-400 hover:border-rose-400/60 flex items-center justify-center transition-all cursor-pointer shrink-0"
          title={t('report.button')}
          aria-label={t('report.button')}
          data-testid="chat-report"
        >
          <Flag className="w-4 h-4" />
        </button>

        {/* Bouton d'action rapide : Appel vidéo (si homme ; jamais vers une femme non vérifiée) */}
        {isMan && !partnerNotVerified && (
          <button
            type="button"
            onClick={() => router.push('/discover')}
            className="w-9 h-9 rounded-full bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-secondary)] hover:text-[var(--app-primary)] hover:border-[var(--app-border-hover)] flex items-center justify-center transition-all cursor-pointer shrink-0"
            title="Aller vers la galerie pour appel vidéo"
          >
            <Video className="w-4 h-4" />
          </button>
        )}
        </div>
      </header>

      {/* Zone des messages (défilement automatique) */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 overscroll-contain">
        {/* En-tête sécurisé de la conversation */}
        <div className="text-center py-4 space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] mx-auto flex items-center justify-center text-[var(--app-text-muted)] mb-2 shadow-sm">
            <Sparkles className="w-5 h-5 text-amber-400" />
          </div>
          <p className="text-xs font-semibold text-[var(--app-text-secondary)]">
            Conversation privée avec {displayName}
          </p>
          <p className="text-[10px] text-[var(--app-text-muted)] max-w-xs mx-auto">
            Les messages et cadeaux sont transmis instantanément en toute sécurité.
          </p>
        </div>

        {/* Liste des bulles de message */}
        {messages.map((message) => {
          const isMe = message.sender_id === currentUserId
          const time = formatMessageTime(message.created_at)
          const isGift = message.message_type === 'gift'

          // Ligne ajoutée par la base à la fin d’un appel : « Appel vidéo · 4 min 33 » / « Appel manqué »
          if (message.message_type === 'call') {
            return <CallLogLine key={message.id} message={message} time={time} />
          }

          // Photo ou vidéo : floutée chez la personne qui la reçoit jusqu'au toucher « Voir »
          if (isMediaMessage(message)) {
            return (
              <MessageMedia
                key={message.id}
                message={message}
                isMe={isMe}
                time={time}
                url={mediaUrls[message.media_path as string] ?? null}
                revealed={seenMedia.has(message.id)}
                onReveal={revealMedia}
                onUrlError={refreshMediaUrl}
              />
            )
          }

          if (isGift) {
            // Affichage soigné de la bulle spéciale Cadeau
            const parts = (message.content || '').split(' ')
            const emoji = parts[0] || '🎁'
            const giftName = parts.slice(1).join(' ') || message.content
            const isFem = FEMININE_GIFTS.has(giftName.toLowerCase().trim())
            const actionText = isMe
              ? `${giftName} envoyé${isFem ? 'e' : ''}`
              : `${giftName} reçu${isFem ? 'e' : ''}`

            return (
              <div
                key={message.id}
                className={`flex flex-col my-2 ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-3xl p-3.5 shadow-2xl border transition-all ${
                    isMe
                      ? 'bg-gradient-to-br from-[#261711] via-[#1C120D] to-[#120B08] border-amber-500/50 shadow-amber-950/40 rounded-br-xs'
                      : 'bg-gradient-to-br from-[#24111C] via-[#1A0C14] to-[#12070E] border-rose-500/50 shadow-rose-950/40 rounded-bl-xs'
                  }`}
                >
                  {/* Badge titre */}
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="text-xs">✨</span>
                    <span
                      className={`text-[10px] font-black uppercase tracking-wider ${
                        isMe ? 'text-amber-400' : 'text-pink-400'
                      }`}
                    >
                      {isMe ? 'Cadeau envoyé' : 'Cadeau reçu'}
                    </span>
                  </div>

                  {/* Bloc visuel emoji + nom */}
                  <div className="flex items-center gap-3 my-1">
                    <div
                      className={`w-13 h-13 rounded-2xl flex items-center justify-center shrink-0 border shadow-inner ${
                        isMe
                          ? 'bg-amber-500/15 border-amber-500/30'
                          : 'bg-pink-500/15 border-pink-500/30'
                      }`}
                    >
                      <span className="text-3xl filter drop-shadow-md">
                        {emoji}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-white leading-tight">
                        {emoji} {actionText}
                      </p>
                      <p className="text-[10px] text-stone-300 mt-0.5 truncate">
                        {isMe ? `Pour ${displayName}` : `De la part de ${displayName}`}
                      </p>
                    </div>
                  </div>

                  {/* Heure et statut */}
                  <div
                    className={`flex items-center justify-end gap-1 mt-2 pt-1.5 border-t text-[9px] ${
                      isMe
                        ? 'border-amber-500/20 text-amber-200/70'
                        : 'border-pink-500/20 text-pink-200/70'
                    }`}
                  >
                    <span>{time}</span>
                    {isMe && (
                      <span>
                        {message.is_read ? (
                          <CheckCheck className="w-3 h-3 text-amber-400" />
                        ) : (
                          <Check className="w-3 h-3 text-amber-400/70" />
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          }

          // Message texte standard (message d'accueil d'une femme : avec son étiquette, pour que ce soit clair)
          return (
            <div
              key={message.id}
              className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              data-welcome={message.is_welcome ? 'true' : undefined}
            >
              <div
                style={isMe ? { background: 'var(--app-button-gradient)' } : undefined}
                className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed break-words shadow-md ${
                  isMe
                    ? 'text-white rounded-br-xs'
                    : 'bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] rounded-bl-xs'
                }`}
              >
                {message.is_welcome && (
                  <span
                    className={`mb-1 flex items-center gap-1 text-[10px] font-black uppercase tracking-wider rtl:tracking-normal ${
                      isMe ? 'text-white/85' : 'text-[var(--app-primary)]'
                    }`}
                    data-testid="welcome-label"
                  >
                    <MessageCircleHeart aria-hidden="true" className="h-3 w-3 shrink-0" />
                    {t('greeting.label')}
                  </span>
                )}
                <p className="whitespace-pre-wrap">{message.content}</p>

                {/* Message reçu dans une autre langue : sa traduction juste en dessous, en plus petit */}
                {!isMe && (
                  <MessageTranslation
                    messageId={message.id}
                    text={translationOf(message.id)}
                    onVisible={requestTranslation}
                    className="mt-1.5 border-t border-[var(--app-border)] pt-1.5 text-[11px] leading-snug text-[var(--app-text-muted)] whitespace-pre-wrap"
                  />
                )}

                {/* Heure et accusé de lecture */}
                <div
                  className={`flex items-center justify-end gap-1 mt-1 text-[9px] ${
                    isMe ? 'text-white/80' : 'text-[var(--app-text-muted)]'
                  }`}
                >
                  <span>{time}</span>
                  {isMe && (
                    <span>
                      {message.is_read ? (
                        <CheckCheck className="w-3 h-3 text-white" />
                      ) : (
                        <Check className="w-3 h-3 text-white/70" />
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Pied de page : RÈGLE ASYMÉTRIQUE DE PAIEMENT / CHAMP DE SAISIE */}
      <footer className="p-3 border-t border-[var(--app-border)] bg-[var(--app-nav-bg)] backdrop-blur-xl shrink-0 safe-area-bottom">
        {isMan && partnerNotVerified && (
          <p className="mb-2 flex items-start gap-1.5 px-1 text-start text-[11px] font-semibold leading-snug text-amber-500" data-testid="chat-partner-not-verified">
            <Hourglass className="w-3.5 h-3.5 shrink-0 mt-px" />
            {t('verification.partnerNotVerifiedChat')}
          </p>
        )}
        {!isUnlocked ? (
          /* ÉTAT BLOQUÉ : L'homme doit débloquer pour écrire */
          <div className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-amber-500/30 text-center space-y-3 shadow-xl">
            <div className="flex items-center justify-center gap-2 text-amber-400 text-xs font-bold">
              <Lock className="w-4 h-4" />
              <span>Discussion non débloquée</span>
            </div>
            <p className="text-[11px] text-[var(--app-text-secondary)] leading-relaxed max-w-xs mx-auto">
              Vous pouvez lire les messages de {displayName}. Débloquez la discussion pour
              lui répondre et discuter en illimité.
            </p>

            <button
              type="button"
              onClick={handleUnlockConversation}
              disabled={isUnlocking}
              style={{ background: 'var(--app-button-gradient)' }}
              className="w-full py-2.5 px-4 rounded-xl text-white text-xs font-bold shadow-lg shadow-black/30 hover:scale-[1.01] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isUnlocking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Déblocage en cours...</span>
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  <span>Débloquer la discussion (Simulation)</span>
                </>
              )}
            </button>

            {/* Bouton cadeau accessible même si la discussion n'est pas encore débloquée */}
            {canSendGift && (
              <button
                type="button"
                onClick={() => setIsGiftDrawerOpen(true)}
                className="w-full py-2 px-3 rounded-xl bg-[var(--app-bg)] border border-amber-500/40 text-amber-300 hover:border-amber-400 text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
              >
                <span className="text-base">🎁</span>
                <span>Lui offrir un cadeau</span>
              </button>
            )}

            <p className="text-[10px] text-[var(--app-text-muted)]">
              Paiement unique par personne — Échanges illimités après déblocage
            </p>
          </div>
        ) : (
          /* ÉTAT DÉBLOQUÉ : Champ de saisie actif */
          <div className="space-y-2">
            {notice && (
              <div
                className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold leading-snug text-[var(--app-text-primary)]"
                role="status"
                data-testid="chat-notice"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 text-amber-500 mt-px" />
                <span className="flex-1">{notice}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] text-xs font-bold cursor-pointer"
                  aria-label={t('chat.close')}
                >
                  ✕
                </button>
              </div>
            )}
            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-1 bg-[var(--app-surface)] border border-[var(--app-border)] rounded-2xl p-1.5 focus-within:border-[var(--app-primary)] transition-all shadow-sm"
            >
              <MediaComposer
                supabase={supabase}
                conversationId={conversation.id}
                currentUserId={currentUserId}
                partnerId={partner.id}
                partnerName={displayName}
                disabled={isSending}
                onSent={handleMediaSent}
                onNotice={setNotice}
              />
              <input
                type="text"
                placeholder={`Écrire à ${displayName}...`}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value)
                  if (notice) setNotice(null)
                }}
                data-testid="chat-input"
                disabled={isSending}
                className="flex-1 bg-transparent px-3 py-1.5 text-xs text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:outline-none"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || isSending}
                style={{ background: 'var(--app-button-gradient)' }}
                className="w-8 h-8 rounded-xl text-white flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed shrink-0"
                aria-label="Envoyer"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
              </button>
            </form>

            {/* Bouton icône cadeau 🎁 SOUS la zone de texte, à gauche (visible UNIQUEMENT pour l'homme, MASQUÉ pour la femme) */}
            {isMan && (
              <div className="flex items-center justify-between px-1">
                {canSendGift ? (
                  <button
                    type="button"
                    onClick={() => setIsGiftDrawerOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-rose-500/20 border border-amber-500/40 text-amber-400 hover:border-amber-400 text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer group"
                  >
                    <span className="text-base group-hover:scale-125 transition-transform">🎁</span>
                    <span>Envoyer un cadeau</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--app-text-secondary)] bg-[var(--app-surface)] px-2.5 py-1 rounded-full border border-[var(--app-border)] shadow-sm">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-amber-400 font-bold">{currentUserBalance}</span>
                  <span className="text-[var(--app-text-muted)] text-[10px]">tokens</span>
                </div>
              </div>
            )}
          </div>
        )}
      </footer>

      {isReportOpen && (
        <ReportDialog
          reporterId={currentUserId}
          reportedId={partner.id}
          reportedName={displayName}
          onClose={() => setIsReportOpen(false)}
        />
      )}

      {/* Tiroir de cadeaux (GiftDrawer) */}
      <GiftDrawer
        isOpen={isGiftDrawerOpen}
        onClose={() => setIsGiftDrawerOpen(false)}
        onSendGift={handleSendGift}
        currentUserBalance={currentUserBalance}
        receiverName={displayName}
        isSending={isSendingGift}
      />
    </div>
  )
}
