export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          gender: 'male' | 'female'
          first_name: string | null
          birthdate: string | null
          bio: string | null
          city: string | null
          country: string | null
          avatar_url: string | null
          is_profile_completed: boolean
          status: 'online' | 'busy' | 'offline' | 'in_call'
          in_call: boolean
          last_seen_at: string
          price_per_minute: number
          token_balance: number
          earned_tokens: number
          is_available_for_random?: boolean
          // Modifiable uniquement par les RPC d'administration (protégé par trigger)
          is_verified: boolean
          // Centres d'intérêt (migration 20261127120000) : absent tant qu'elle n'est pas appliquée
          interests?: string[] | null
          // Statut du compte (migration 20261128120000), modifiable uniquement par les admins
          account_status?: AccountStatus
          suspended_until?: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          gender: 'male' | 'female'
          first_name?: string | null
          birthdate?: string | null
          bio?: string | null
          city?: string | null
          country?: string | null
          avatar_url?: string | null
          is_profile_completed?: boolean
          status?: 'online' | 'busy' | 'offline' | 'in_call'
          in_call?: boolean
          last_seen_at?: string
          price_per_minute?: number
          token_balance?: number
          earned_tokens?: number
          is_available_for_random?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          gender?: 'male' | 'female'
          first_name?: string | null
          birthdate?: string | null
          bio?: string | null
          city?: string | null
          country?: string | null
          avatar_url?: string | null
          is_profile_completed?: boolean
          status?: 'online' | 'busy' | 'offline' | 'in_call'
          in_call?: boolean
          last_seen_at?: string
          price_per_minute?: number
          token_balance?: number
          earned_tokens?: number
          is_available_for_random?: boolean
          interests?: string[]
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          id: string
          man_id: string
          woman_id: string
          is_unlocked_by_man: boolean
          unlocked_at: string | null
          unlock_price: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          man_id: string
          woman_id: string
          is_unlocked_by_man?: boolean
          unlocked_at?: string | null
          unlock_price?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          man_id?: string
          woman_id?: string
          is_unlocked_by_man?: boolean
          unlocked_at?: string | null
          unlock_price?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string
          receiver_id: string
          content: string
          message_type: 'text' | 'gift'
          gift_id: string | null
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          receiver_id: string
          content: string
          message_type?: 'text' | 'gift'
          gift_id?: string | null
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string
          receiver_id?: string
          content?: string
          message_type?: 'text' | 'gift'
          gift_id?: string | null
          is_read?: boolean
          created_at?: string
        }
        Relationships: []
      }
      random_call_queue: {
        Row: {
          id: string
          user_id: string
          gender: 'male' | 'female'
          status: 'waiting' | 'matched' | 'cancelled'
          matched_partner_id: string | null
          room_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          gender: 'male' | 'female'
          status?: 'waiting' | 'matched' | 'cancelled'
          matched_partner_id?: string | null
          room_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          gender?: 'male' | 'female'
          status?: 'waiting' | 'matched' | 'cancelled'
          matched_partner_id?: string | null
          room_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      call_sessions: {
        Row: {
          id: string
          caller_id: string
          receiver_id: string
          call_type: 'direct' | 'random'
          status: 'initiated' | 'ringing' | 'in_progress' | 'ended' | 'rejected' | 'missed' | 'busy'
          channel_name: string | null
          price_per_minute: number
          started_at: string | null
          ended_at: string | null
          duration_seconds: number
          total_cost: number
          female_earnings: number
          platform_fee: number
          created_at: string
        }
        Insert: {
          id?: string
          caller_id: string
          receiver_id: string
          call_type?: 'direct' | 'random'
          status?: 'initiated' | 'ringing' | 'in_progress' | 'ended' | 'rejected' | 'missed' | 'busy'
          channel_name?: string | null
          price_per_minute?: number
          started_at?: string | null
          ended_at?: string | null
          duration_seconds?: number
          total_cost?: number
          female_earnings?: number
          platform_fee?: number
          created_at?: string
        }
        Update: {
          id?: string
          caller_id?: string
          receiver_id?: string
          call_type?: 'direct' | 'random'
          status?: 'initiated' | 'ringing' | 'in_progress' | 'ended' | 'rejected' | 'missed' | 'busy'
          channel_name?: string | null
          price_per_minute?: number
          started_at?: string | null
          ended_at?: string | null
          duration_seconds?: number
          total_cost?: number
          female_earnings?: number
          platform_fee?: number
          created_at?: string
        }
        Relationships: []
      }
      follows: {
        Row: {
          id: string
          follower_id: string
          following_id: string
          created_at: string
        }
        Insert: {
          id?: string
          follower_id: string
          following_id: string
          created_at?: string
        }
        Update: {
          id?: string
          follower_id?: string
          following_id?: string
          created_at?: string
        }
        Relationships: []
      }
      gifts: {
        Row: {
          id: string
          name: string
          emoji: string
          price: number
          sort_order: number
          is_active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          emoji: string
          price: number
          sort_order?: number
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          emoji?: string
          price?: number
          sort_order?: number
          is_active?: boolean
          created_at?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          id: string
          session_id: string | null
          payer_id: string
          payee_id: string
          amount: number
          payee_earnings: number
          platform_fee: number
          type: 'call_per_second' | 'call_final' | 'gift' | 'unlock'
          seconds_billed: number
          created_at: string
        }
        Insert: {
          id?: string
          session_id?: string | null
          payer_id: string
          payee_id: string
          amount: number
          payee_earnings: number
          platform_fee: number
          type?: 'call_per_second' | 'call_final' | 'gift' | 'unlock'
          seconds_billed?: number
          created_at?: string
        }
        Update: {
          id?: string
          session_id?: string | null
          payer_id?: string
          payee_id?: string
          amount?: number
          payee_earnings?: number
          platform_fee?: number
          type?: 'call_per_second' | 'call_final' | 'gift' | 'unlock'
          seconds_billed?: number
          created_at?: string
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          value: unknown
          description: string | null
          updated_at: string
        }
        Insert: {
          key: string
          value: unknown
          description?: string | null
          updated_at?: string
        }
        Update: {
          key?: string
          value?: unknown
          description?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      country_currencies: {
        Row: {
          country_code: string
          country_name: string
          currency_code: string
          currency_symbol: string
          usd_rate: number
          rounding_step: number
          updated_at: string
        }
        Insert: {
          country_code: string
          country_name: string
          currency_code: string
          currency_symbol: string
          usd_rate: number
          rounding_step?: number
          updated_at?: string
        }
        Update: {
          country_code?: string
          country_name?: string
          currency_code?: string
          currency_symbol?: string
          usd_rate?: number
          rounding_step?: number
          updated_at?: string
        }
        Relationships: []
      }
      token_packs: {
        Row: {
          id: string
          tokens: number
          price: number
          currency: string
          is_popular: boolean
          display_order: number
          is_active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          tokens: number
          price: number
          currency?: string
          is_popular?: boolean
          display_order?: number
          is_active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          tokens?: number
          price?: number
          currency?: string
          is_popular?: boolean
          display_order?: number
          is_active?: boolean
          created_at?: string
        }
        Relationships: []
      }
      profile_photos: {
        Row: {
          id: string
          user_id: string
          storage_path: string
          thumb_path: string
          width: number | null
          height: number | null
          position: number
          status: 'pending' | 'ready'
          pending_storage_path: string | null
          pending_thumb_path: string | null
          pending_since: string | null
          created_at: string
          updated_at: string
        }
        // Écritures exclusivement via les RPC sécurisées (aucun INSERT/UPDATE direct autorisé)
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      profile_verifications: {
        Row: {
          user_id: string
          status: 'pending' | 'verified' | 'rejected'
          selfie_path: string
          rejection_reason: string | null
          submitted_at: string
          reviewed_at: string | null
          reviewed_by: string | null
        }
        // Écritures exclusivement via les RPC sécurisées
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      reports: {
        Row: {
          id: string
          reporter_id: string | null
          reported_id: string
          reason: ReportReason
          details: string | null
          call_session_id: string | null
          status: 'open' | 'resolved' | 'dismissed'
          resolution: string | null
          handled_by: string | null
          handled_at: string | null
          created_at: string
        }
        // Création par le membre (RLS) ; statut et traitement forcés côté serveur
        Insert: {
          reporter_id: string
          reported_id: string
          reason: ReportReason
          details?: string | null
          call_session_id?: string | null
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      daily_bonus_claims: {
        Row: {
          id: string
          user_id: string
          claim_date: string
          amount: number
          streak_day: number
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          claim_date: string
          amount: number
          streak_day: number
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          claim_date?: string
          amount?: number
          streak_day?: number
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_daily_bonus_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          success: boolean
          is_eligible?: boolean
          enabled?: boolean
          today?: string
          claimed_today?: boolean
          current_streak?: number
          next_streak?: number
          next_amount?: number
          amount_normal?: number
          amount_streak?: number
          streak_target?: number
          error?: string
        }
      }
      claim_daily_bonus: {
        Args: Record<PropertyKey, never>
        Returns: {
          success: boolean
          amount?: number
          streak_day?: number
          streak_target?: number
          new_balance?: number
          claim_date?: string
          error?: string
        }
      }
      start_direct_call: {
        Args: {
          p_callee_id: string
        }
        Returns: Database['public']['Tables']['call_sessions']['Row']
      }
      accept_direct_call: {
        Args: {
          p_session_id: string
        }
        Returns: Database['public']['Tables']['call_sessions']['Row']
      }
      end_direct_call: {
        Args: {
          p_session_id: string
          p_reason?: string
        }
        Returns: void
      }
      reset_my_call_state: {
        Args: Record<PropertyKey, never>
        Returns: void
      }
      get_or_create_conversation: {
        Args: {
          p_other_user_id: string
        }
        Returns: string
      }
      unlock_conversation: {
        Args: {
          p_conversation_id: string
        }
        Returns: boolean
      }
      mark_messages_as_read: {
        Args: {
          p_conversation_id: string
        }
        Returns: void
      }
      process_call_billing_tick: {
        Args: {
          p_session_id: string
          p_elapsed_seconds: number
        }
        Returns: {
          success: boolean
          billed_seconds?: number
          total_cost_chunk?: number
          female_earnings_chunk?: number
          man_balance?: number
          woman_earnings?: number
          should_hangup?: boolean
          reason?: string
        }
      }
      send_gift: {
        Args: {
          p_receiver_id: string
          p_gift_id: string
        }
        Returns: {
          success: boolean
          message: string
          gift: {
            id: string
            name: string
            emoji: string
            price: number
          }
          female_share: number
          new_balance: number
        }
      }
      send_call_message: {
        Args: {
          p_session_id: string
          p_content: string
        }
        Returns: {
          success: boolean
          message: Database['public']['Tables']['messages']['Row']
          conversation_id: string
        }
      }
      create_profile_photo_slot: {
        Args: { p_ext?: string }
        Returns: { id: string; storage_path: string; thumb_path: string }
      }
      finalize_profile_photo: {
        Args: { p_photo_id: string; p_width?: number | null; p_height?: number | null }
        Returns: Database['public']['Tables']['profile_photos']['Row']
      }
      begin_replace_profile_photo: {
        Args: { p_photo_id: string; p_ext?: string }
        Returns: { id: string; storage_path: string; thumb_path: string }
      }
      finalize_replace_profile_photo: {
        Args: { p_photo_id: string; p_width?: number | null; p_height?: number | null }
        Returns: {
          photo: Database['public']['Tables']['profile_photos']['Row']
          old_paths: string[]
        }
      }
      cancel_profile_photo_upload: {
        Args: { p_photo_id: string }
        Returns: string[]
      }
      delete_profile_photo: {
        Args: { p_photo_id: string }
        Returns: string[]
      }
      get_profile_photo_cleanup_paths: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      is_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      get_my_verification: {
        Args: Record<PropertyKey, never>
        Returns: MyVerification
      }
      submit_verification_selfie: {
        Args: { p_path: string }
        Returns: { status: 'pending'; previous_path: string | null }
      }
      admin_list_pending_verifications: {
        Args: Record<PropertyKey, never>
        Returns: PendingVerification[]
      }
      admin_review_verification: {
        Args: { p_user_id: string; p_approve: boolean; p_reason?: string | null }
        Returns: { user_id: string; status: 'verified' | 'rejected' }
      }
      find_random_match: {
        Args: Record<PropertyKey, never>
        Returns: {
          success: boolean
          reason?: string
          required_tokens?: number
          current_balance?: number
          session?: Database['public']['Tables']['call_sessions']['Row']
          partner?: Database['public']['Tables']['profiles']['Row']
        }
      }
      // ---- Statut du compte (membre) ----
      get_my_account_status: {
        Args: Record<PropertyKey, never>
        Returns: MyAccountStatus
      }
      acknowledge_account_warning: {
        Args: { p_id: string }
        Returns: undefined
      }
      // ---- Administration (chaque fonction vérifie is_admin() côté serveur) ----
      admin_dashboard_stats: {
        Args: Record<PropertyKey, never>
        Returns: AdminDashboardStats
      }
      admin_list_users: {
        Args: {
          p_search?: string | null
          p_gender?: string | null
          p_country?: string | null
          p_verification?: string | null
          p_account_status?: string | null
          p_sort?: string | null
          p_limit?: number
          p_offset?: number
        }
        Returns: AdminUserRow[]
      }
      admin_get_user: {
        Args: { p_user_id: string }
        Returns: AdminUserDetail | null
      }
      admin_set_account_status: {
        Args: { p_user_id: string; p_action: AdminAccountAction; p_reason: string | null; p_days?: number | null; p_report_id?: string | null }
        Returns: { status: AccountStatus | null; until: string | null }
      }
      admin_update_profile: {
        Args: { p_user_id: string; p_first_name: string; p_country: string | null; p_reason?: string | null }
        Returns: { first_name: string; country: string | null }
      }
      admin_set_profile_photo: {
        Args: { p_user_id: string; p_photo_id: string | null; p_public_url: string | null; p_reason?: string | null }
        Returns: { avatar_url: string | null; remove_avatar_paths: string[] }
      }
      admin_remove_photo: {
        Args: { p_photo_id: string; p_reason: string }
        Returns: { paths: string[] }
      }
      admin_adjust_credits: {
        Args: { p_user_id: string; p_amount: number; p_reason: string; p_wallet?: 'tokens' | 'earnings' }
        Returns: { wallet: 'tokens' | 'earnings'; before: number; after: number }
      }
      admin_delete_user: {
        Args: { p_user_id: string; p_reason: string }
        Returns: { profile_photos: string[]; avatars: string[]; selfies: string[] }
      }
      admin_list_verifications: {
        Args: { p_status?: 'pending' | 'verified' | 'rejected' }
        Returns: AdminVerificationRow[]
      }
      admin_list_reports: {
        Args: { p_status?: 'open' | 'resolved' | 'dismissed' | 'all'; p_limit?: number; p_offset?: number }
        Returns: AdminReportRow[]
      }
      admin_handle_report: {
        Args: { p_report_id: string; p_action: AdminReportAction; p_reason?: string | null; p_days?: number | null }
        Returns: { report_status: 'resolved' | 'dismissed'; status?: AccountStatus | null; until?: string | null }
      }
      admin_list_logs: {
        Args: { p_action?: string | null; p_target?: string | null; p_limit?: number; p_offset?: number }
        Returns: AdminLogRow[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

export type Profile = Database['public']['Tables']['profiles']['Row']
export type Conversation = Database['public']['Tables']['conversations']['Row']
export type Message = Database['public']['Tables']['messages']['Row']
export type RandomCallQueue = Database['public']['Tables']['random_call_queue']['Row']
export type CallSession = Database['public']['Tables']['call_sessions']['Row']
export type Follow = Database['public']['Tables']['follows']['Row']
export type Transaction = Database['public']['Tables']['transactions']['Row']
export type AppConfig = Database['public']['Tables']['app_config']['Row']
export type Gift = Database['public']['Tables']['gifts']['Row']
export type ProfilePhoto = Database['public']['Tables']['profile_photos']['Row']
export type UserStatus = 'online' | 'busy' | 'in_call' | 'offline'

export type VerificationStatus = 'not_submitted' | 'pending' | 'verified' | 'rejected'

export interface MyVerification {
  /** false pour les hommes : aucune vérification ne les concerne */
  applicable: boolean
  status: VerificationStatus
  rejection_reason?: string | null
  submitted_at?: string | null
  reviewed_at?: string | null
  has_photo: boolean
}

export interface PendingVerification {
  user_id: string
  first_name: string | null
  avatar_url: string | null
  city: string | null
  country: string | null
  birthdate: string | null
  selfie_path: string
  submitted_at: string
}

// ------------------------------------------------------------------------------
// Statut du compte, signalements et administration (migration 20261128120000)
// ------------------------------------------------------------------------------
export type AccountStatus = 'active' | 'suspended' | 'banned'
export type AdminAccountAction = 'warn' | 'suspend' | 'ban' | 'reactivate'
export type AdminReportAction = 'dismiss' | 'resolve' | 'warn' | 'suspend' | 'ban'
export type ReportReason = 'nudity' | 'harassment' | 'fake_profile' | 'minor' | 'scam' | 'other'
export type Report = Database['public']['Tables']['reports']['Row']

export interface MyAccountStatus {
  status: AccountStatus
  until?: string | null
  reason?: string | null
  warning?: { id: string; reason: string; created_at: string } | null
}

export interface AdminDashboardStats {
  generated_at: string
  users: {
    total: number
    male: number
    female: number
    today: number
    week: number
    month: number
    online: number
    suspended: number
    banned: number
    by_country: { country: string; count: number }[]
  }
  calls: {
    available: boolean
    today?: number
    week?: number
    month?: number
    attempts_today?: number
    avg_duration_seconds?: number
    in_progress?: number
  }
  money: { available: boolean; revenue_month?: number; revenue_total?: number; spent_month?: number; earnings_month?: number }
  purchases: { available: boolean; count_month?: number; tokens_month?: number }
  withdrawals: { available: boolean; pending_count?: number; pending_amount?: number }
  verifications: { pending: number; verified: number; rejected: number }
  reports: { open: number; open_minor: number; flagged_profiles: number }
  series: { day: string; signups: number; calls: number | null }[]
  missing_tables: string[]
}

export interface AdminUserRow {
  id: string
  first_name: string | null
  email: string | null
  gender: 'male' | 'female'
  country: string | null
  city: string | null
  avatar_url: string | null
  created_at: string
  last_seen_at: string | null
  status: UserStatus
  in_call: boolean
  is_verified: boolean
  verification_status: VerificationStatus | null
  account_status: AccountStatus
  suspended_until: string | null
  token_balance: number
  earned_tokens: number
  open_reports: number
  is_admin: boolean
  total_count: number
}

export interface AdminSanction {
  id: string
  user_id: string
  kind: 'warning' | 'suspension' | 'ban' | 'reactivation'
  reason: string
  ends_at: string | null
  report_id: string | null
  created_by: string | null
  created_at: string
  acknowledged_at: string | null
}

export interface AdminUserDetail {
  profile: Profile
  email: string | null
  provider: string | null
  signed_up_at: string | null
  last_sign_in_at: string | null
  is_admin: boolean
  account_status: AccountStatus
  verification: Database['public']['Tables']['profile_verifications']['Row'] | null
  photos: { id: string; storage_path: string; thumb_path: string; status: string; position: number; created_at: string }[]
  sanctions: AdminSanction[]
  reports_received: {
    id: string
    reason: ReportReason
    details: string | null
    status: Report['status']
    resolution: string | null
    created_at: string
    call_session_id: string | null
    reporter_id: string | null
    reporter_name: string | null
  }[]
  reports_made: number
  calls: {
    id: string
    created_at: string
    started_at: string | null
    ended_at: string | null
    status: string
    call_type: string
    duration_seconds: number
    total_cost: number
    is_caller: boolean
    partner_id: string
    partner_name: string | null
  }[]
  transactions: (Record<string, unknown> & { id: string; type: string; amount: number; created_at: string; is_payer: boolean; description?: string | null; payee_earnings?: number })[]
  credit_adjustments: { created_at: string; reason: string | null; admin: string | null; details: { wallet: string; amount: number; before: number; after: number } }[]
  logs: { created_at: string; action: string; reason: string | null; admin: string | null; details: Record<string, unknown> }[]
}

export interface AdminVerificationRow extends PendingVerification {
  status: 'pending' | 'verified' | 'rejected'
  rejection_reason: string | null
  reviewed_at: string | null
}

export interface AdminReportRow {
  id: string
  reason: ReportReason
  details: string | null
  status: Report['status']
  resolution: string | null
  created_at: string
  handled_at: string | null
  call_session_id: string | null
  reporter_id: string | null
  reporter_name: string | null
  reported_id: string
  reported_name: string | null
  reported_avatar: string | null
  reported_gender: 'male' | 'female'
  reported_account_status: AccountStatus
  reported_open_reports: number
  total_count: number
}

export interface AdminLogRow {
  id: string
  created_at: string
  admin_label: string | null
  action: string
  target_user_id: string | null
  target_label: string | null
  reason: string | null
  details: Record<string, unknown>
  total_count: number
}
