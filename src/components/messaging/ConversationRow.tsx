'use client'

import Link from 'next/link'
import { Lock } from 'lucide-react'
import { formatListDate } from '@/lib/utils/date'
import type { ConversationListItem } from '@/types/messaging'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { useI18n } from '@/components/i18n/I18nProvider'
import { callLogLabel } from '@/components/messaging/CallLogLine'

interface ConversationRowProps {
  conversation: ConversationListItem
  currentUserId: string
  isMan: boolean
}

/** Une discussion : photo ronde, prénom, dernier message, heure et pastille rouge des non-lus. */
export function ConversationRow({ conversation, currentUserId, isMan }: ConversationRowProps) {
  const { t, locale } = useI18n()
  const onlineIds = useOnlineIds()
  const { partner, lastMessage, unreadCount, is_unlocked_by_man } = conversation

  const displayName = partner.first_name || t('gallery.noName')
  const isOccupied = isProfileOccupied(partner, onlineIds)
  const isOnline = !isOccupied && isProfileOnline(partner, onlineIds)
  const isFromMe = lastMessage?.sender_id === currentUserId
  const isLockedForMe = isMan && !is_unlocked_by_man
  const date = formatListDate(lastMessage?.created_at || conversation.updated_at, locale, t('inbox.yesterday'))
  const hasUnread = unreadCount > 0
  // Ligne d’appel : « Appel vidéo · 4 min 33 » / « Appel manqué », sans « Vous : » devant
  const isCallLine = lastMessage?.message_type === 'call'
  // Photo ou vidéo : « 📷 Photo » / « 🎥 Vidéo » ; message d'accueil : « Message d'accueil : … »
  const lastText =
    lastMessage?.message_type === 'image'
      ? t('inbox.photo')
      : lastMessage?.message_type === 'video'
        ? t('inbox.video')
        : lastMessage?.is_welcome
          ? t('greeting.listPreview', { text: lastMessage.content ?? '' })
          : (lastMessage?.content ?? '')

  return (
    <Link
      href={`/messages/${conversation.id}`}
      className="flex min-h-20 items-center gap-3 px-4 py-2.5 cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)] transition-colors"
      data-testid="conversation-row"
    >
      {/* Photo ronde, avec le point vert (en ligne) ou rose (occupé) */}
      <span className="relative h-14 w-14 shrink-0">
        <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#FE2B72] to-[#FD6C5D] text-xl font-bold text-white">
          {partner.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={partner.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <span aria-hidden="true">{displayName.charAt(0).toUpperCase()}</span>
          )}
        </span>
        {(isOnline || isOccupied) && (
          <span
            className={`absolute bottom-0 end-0 h-4 w-4 rounded-full border-2 border-[var(--app-surface)] ${isOccupied ? 'bg-pink-400' : 'bg-emerald-400'}`}
            role="img"
            aria-label={t(isOccupied ? 'gallery.busy' : 'gallery.online')}
            data-testid="conversation-status"
          />
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate text-lg font-semibold text-[var(--app-text-primary)]" data-testid="conversation-name">
            {displayName}
          </span>
          {isLockedForMe && (
            <Lock aria-label={t('inbox.locked')} role="img" className="h-4 w-4 shrink-0 text-[var(--app-text-muted)]" />
          )}
          <span
            className={`ms-auto shrink-0 text-sm ${hasUnread ? 'font-semibold text-red-500' : 'text-[var(--app-text-muted)]'}`}
            data-testid="conversation-time"
          >
            {date}
          </span>
        </span>

        <span className="flex items-center gap-2">
          <span
            className={`truncate text-base ${hasUnread ? 'font-semibold text-[var(--app-text-primary)]' : 'text-[var(--app-text-muted)]'}`}
            data-testid="conversation-last"
          >
            {lastMessage
              ? isCallLine
                ? callLogLabel(lastMessage, t)
                : isFromMe
                  ? t('inbox.you', { text: lastText })
                  : lastText
              : t('inbox.newChat')}
          </span>
          {hasUnread && (
            <span
              className="ms-auto flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white"
              aria-label={t('nav.unread', { count: unreadCount })}
              role="img"
              data-testid="conversation-unread"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
      </span>
    </Link>
  )
}
