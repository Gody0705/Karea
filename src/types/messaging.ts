import type { Message, Conversation } from '@/types/database'
import type { PublicProfile } from '@/lib/profile/publicProfile'

export interface ConversationListItem {
  id: string
  man_id: string
  woman_id: string
  is_unlocked_by_man: boolean
  unlocked_at: string | null
  partner: PublicProfile
  lastMessage: Message | null
  unreadCount: number
  updated_at: string
}
