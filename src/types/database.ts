import type { NotificationSettings, PushSettingKey } from '@/lib/push/config'
import type { Locale } from '@/lib/i18n/config'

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
          // Interrupteur des appels vidéo directs (niveaux_femmes.sql), modifiable par set_my_video_calls uniquement
          accepts_video_calls?: boolean
          // Modifiable uniquement par les RPC d'administration (protégé par trigger)
          is_verified: boolean
          // Badge « Choisie par Karea » (niveau_manuel_et_choix_karea.sql) : admin_set_karea_pick uniquement
          is_karea_pick?: boolean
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
          /** 'call' : ligne « Appel vidéo » / « Appel manqué » ajoutée par la base à la fin d’un appel ;
           *  'image' / 'video' : photo ou vidéo (fichier dans l’espace privé « message-media ») */
          message_type: MessageType
          gift_id: string | null
          /** Appel concerné par une ligne d’appel (une seule ligne par appel) */
          call_log_session_id?: string | null
          /** Durée d’un appel décroché, en secondes (vide pour un appel manqué) */
          call_duration_seconds?: number | null
          /** Photo ou vidéo : « <conversation>/<expéditeur>/<identifiant>.<extension> » */
          media_path?: string | null
          /** Poids et format repris par la base depuis le fichier stocké */
          media_size?: number | null
          media_mime?: string | null
          /** Vidéo : durée mesurée par l’appli, en secondes */
          media_duration_seconds?: number | null
          media_width?: number | null
          media_height?: number | null
          /** Message d’accueil d’une femme, envoyé par le serveur à un nouvel homme (messages_accueil_femmes.sql) */
          is_welcome?: boolean
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          receiver_id: string
          content: string
          message_type?: MessageType
          gift_id?: string | null
          call_log_session_id?: string | null
          call_duration_seconds?: number | null
          media_path?: string | null
          media_duration_seconds?: number | null
          media_width?: number | null
          media_height?: number | null
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string
          receiver_id?: string
          content?: string
          message_type?: MessageType
          gift_id?: string | null
          call_log_session_id?: string | null
          call_duration_seconds?: number | null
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
      saspay_payments: {
        /** Lue seulement par le serveur (clé service) ; écrite seulement par les fonctions saspay_* */
        Row: {
          id: string
          user_id: string | null
          environment: SaspayEnvironment
          status: 'pending' | 'succeeded' | 'failed' | 'review'
          currency: string
          amount: number
          checkout_session_id: string | null
          transaction_id: string | null
          created_at: string
          expires_at: string
        }
        Insert: Record<string, never>
        Update: Record<string, never>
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
          /** Étape 3 : conversation entre les deux personnes, prise en charge, motif de la décision (admins uniquement) */
          conversation_id?: string | null
          taken_by?: string | null
          taken_at?: string | null
          resolution_reason?: string | null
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
      // ---- Traduction des messages (lues et écrites seulement par le serveur, clé service_role) ----
      message_translations: {
        Row: {
          message_id: string
          target_lang: string
          source_lang: string | null
          translated_text: string | null
          characters: number
          created_at: string
        }
        Insert: {
          message_id: string
          target_lang: string
          source_lang?: string | null
          translated_text?: string | null
          characters?: number
          created_at?: string
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      // ---- Demandes de retrait des femmes (lecture de ses demandes ; écriture par les fonctions seulement) ----
      withdrawals: {
        Row: Withdrawal
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      female_levels: {
        // Type écrit en entier (pas une interface) : le client Supabase l'exige pour les tables
        Row: {
          level: number
          min_weekly_credits: number
          max_price_per_minute: number
          updated_at: string
        }
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      female_tasks: {
        // Tâches des femmes (taches_femmes.sql), modifiables par admin_save_female_task uniquement
        Row: {
          task_key: FemaleTaskKey
          period: 'day' | 'week'
          target: number
          reward_credits: number
          min_call_seconds: number | null
          is_active: boolean
          sort_order: number
          updated_at: string
        }
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      rating_badges: {
        // Badges positifs de la notation (notation_femmes.sql), modifiables par admin_save_rating_badge uniquement
        Row: {
          badge_key: string
          emoji: string | null
          labels: RatingBadgeLabels
          is_active: boolean
          sort_order: number
          created_at: string
          updated_at: string
        }
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
        }
        Relationships: []
      }
      member_app_languages: {
        Row: {
          user_id: string
          app_lang: string
          updated_at: string
        }
        Insert: {
          user_id: string
          app_lang: string
          updated_at?: string
        }
        Update: {
          app_lang?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ---- Bonus de bienvenue : lu seulement par le serveur (clé service_role) ; écrit uniquement par les fonctions SQL ----
      welcome_bonuses: {
        Row: {
          user_id: string
          status: 'pending' | 'granted' | 'blocked' | 'refused' | 'not_eligible'
          reason: 'same_device' | 'same_face' | 'verified_before_launch' | null
          tokens: number | null
          usd_value: number | null
          rate_usd: number | null
          duplicate_of: string | null
          face_confidence: number | null
          face_threshold: number | null
          face_indexed: boolean
          check_attempts: number
          last_check_at: string | null
          last_error: string | null
          created_at: string
          updated_at: string
          granted_at: string | null
          decided_at: string | null
          decided_by: string | null
          seen_at: string | null
        }
        Insert: {
          [_ in never]: never
        }
        Update: {
          [_ in never]: never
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
      // ---- Visiteurs du profil (supabase/sql/visiteurs_profil.sql) ----
      record_profile_visit: {
        Args: { p_visited: string }
        Returns: undefined
      }
      get_my_profile_visitors: {
        Args: { p_limit?: number }
        Returns: ProfileVisitor[]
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
        /** G3 (g3_facturation_serveur.sql) : durée comptée par le serveur ; p_elapsed_seconds n'est plus lu */
        Returns: {
          success: boolean
          /** Seulement pour l'homme */
          man_balance?: number
          /** Seulement pour la femme */
          woman_earnings?: number
          /** Tarif de la minute réellement appliqué (renvoyé par la fonction de facturation) */
          rate_per_minute?: number
          /** Secondes écoulées depuis le décrochage (horloge du serveur) */
          elapsed_seconds?: number
          /** Secondes déjà payées depuis le décrochage */
          paid_seconds?: number
          /** Fin de la dernière minute payée (date du serveur) */
          paid_until?: string
          /** Minute que l'homme ne peut pas payer (fin pour solde insuffisant) */
          current_minute?: number
          should_hangup?: boolean
          /** not_started, partner_absent, insufficient_balance, call_ended */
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
      // ---- Vérification automatique (serveur uniquement, clé service_role) ----
      begin_auto_verification: {
        Args: { p_user_id: string }
        Returns:
          | { proceed: true; attempt_id: string; selfie_path: string; avatar_url: string | null }
          | { proceed: false; result: 'not_applicable' | 'not_pending' | 'already_checked' | 'disabled' | 'limit_reached'; auto_result?: string }
      }
      finish_auto_verification: {
        Args: {
          p_attempt_id: string
          p_selfie_faces?: number | null
          p_similarity?: number | null
          p_profile_faces?: number | null
          p_failure?: 'service_error' | 'no_profile_photo' | null
          p_error?: string | null
          // Genre estimé sur le selfie (supabase/sql/verification_genre_selfie.sql) ; pourcentage avec Amazon seulement
          p_gender?: 'Male' | 'Female' | null
          p_gender_confidence?: number | null
          // Service utilisé et seuil donné par Face++ pour cette comparaison (supabase/sql/verification_facepp.sql)
          p_provider?: 'facepp' | 'rekognition' | null
          p_match_threshold?: number | null
        }
        Returns: {
          result: string
          status?: 'pending' | 'verified' | 'rejected' | 'not_submitted'
          similarity?: number | null
          outcome?: string
          provider?: 'facepp' | 'rekognition'
        }
      }
      welcome_bonus_begin_check: {
        /** Clé service seulement (route /api/welcome-bonus) : contrôle du visage autorisé ? */
        Args: { p_user_id: string }
        Returns: { check: true; selfie_path: string; bonus: WelcomeBonus | null } | { check: false; bonus: WelcomeBonus | null }
      }
      welcome_bonus_finish_check: {
        /** Clé service seulement : la base bloque (même visage), laisse en attente (erreur) ou verse le bonus */
        Args: {
          p_user_id: string
          p_match_user_id: string | null
          p_confidence: number | null
          p_threshold: number | null
          p_face_indexed: boolean
          p_error?: string | null
        }
        Returns: WelcomeBonus | null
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
        /** Avec l'identifiant de l'appareil (cookie), un appareil bloqué donne « banned » */
        Args: Record<PropertyKey, never> | { p_device_id: string }
        Returns: MyAccountStatus
      }
      register_device: {
        Args: { p_device_id: string; p_user_agent?: string | null }
        Returns: { registered: boolean; banned: boolean }
      }
      is_device_banned: {
        Args: { p_device_id: string }
        Returns: boolean
      }
      is_phone_banned: {
        Args: { p_phone: string }
        Returns: boolean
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
      admin_set_cash_balance: {
        Args: { p_amount_usd: number; p_note?: string | null }
        Returns: AdminCashBalance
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
          /** 'open' : signalement ouvert ; 'any' : déjà signalé au moins une fois */
          p_reported?: 'open' | 'any' | null
        }
        Returns: AdminUserRow[]
      }
      admin_get_user: {
        Args: { p_user_id: string }
        Returns: AdminUserDetail | null
      }
      admin_set_account_status: {
        Args: {
          p_user_id: string
          p_action: AdminAccountAction
          p_reason: string
          /** Suspension : 1 à 365 jours */
          p_days?: number | null
          p_report_id?: string | null
          /** Bannissement : numéro de téléphone à bloquer (facultatif) */
          p_phone?: string | null
          /** Bannissement : bloquer aussi les appareils du compte (oui par défaut) */
          p_ban_devices?: boolean
        }
        Returns: { status?: AccountStatus | null; until?: string | null; devices_banned?: number; phone_banned?: boolean; identifiers_lifted?: number }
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
      // Admin › Photos (supabase/sql/admin_photos_recentes.sql)
      admin_list_recent_photos: {
        Args: { p_limit?: number; p_before?: string | null }
        Returns: AdminRecentPhoto[]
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
        Args: { p_status?: AdminReportFilter; p_limit?: number; p_offset?: number }
        Returns: AdminReportRow[]
      }
      admin_take_report: {
        Args: { p_report_id: string }
        Returns: { stage: 'in_progress'; taken_at: string }
      }
      admin_handle_report: {
        /** Motif obligatoire pour toute décision (étape 3) */
        Args: { p_report_id: string; p_action: AdminReportAction; p_reason: string; p_days?: number | null }
        Returns: { report_status: 'resolved' | 'dismissed'; status?: AccountStatus | null; until?: string | null; auto_warning_cancelled?: boolean }
      }
      admin_get_report_conversation: {
        Args: { p_report_id: string }
        Returns: AdminReportConversation
      }
      admin_finance_stats: {
        Args: { p_days?: 7 | 30 }
        Returns: AdminFinanceStats
      }
      admin_get_settings: {
        Args: Record<PropertyKey, never>
        Returns: AdminSettings
      }
      admin_set_config: {
        Args: { p_key: string; p_value: Json; p_reason?: string | null; p_dry_run?: boolean }
        Returns: AdminSettingChange
      }
      admin_save_token_pack: {
        Args: {
          p_id: string | null
          p_tokens: number
          p_price: number
          p_is_popular: boolean
          p_display_order: number
          p_is_active: boolean
          p_reason?: string | null
          p_dry_run?: boolean
        }
        Returns: AdminSettingChange
      }
      admin_save_gift: {
        Args: {
          p_id: string | null
          p_name: string
          p_emoji: string
          p_price: number
          p_sort_order: number
          p_is_active: boolean
          p_reason?: string | null
          p_dry_run?: boolean
        }
        Returns: AdminSettingChange
      }
      admin_save_country_currency: {
        Args: {
          p_country_code: string
          p_country_name: string
          p_currency_code: string
          p_currency_symbol: string
          p_usd_rate: number
          p_rounding_step: number
          p_reason?: string | null
          p_dry_run?: boolean
        }
        Returns: AdminSettingChange
      }
      admin_list_logs: {
        Args: { p_action?: string | null; p_target?: string | null; p_limit?: number; p_offset?: number }
        Returns: AdminLogRow[]
      }
      request_withdrawal: {
        Args: { p_method: WithdrawalMethod; p_details: Json; p_tokens: number }
        Returns: WithdrawalRequestResult
      }
      get_withdrawal_minimum: {
        /** Minimum de retrait en dollars (Admin › Réglages) et son équivalent en tokens, calculé par la base */
        Args: Record<PropertyKey, never>
        Returns: WithdrawalMinimum
      }
      get_my_withdrawal_status: {
        /** Page Retrait : minimum, progression et ce qui manque, calculés par la base (femmes seulement) */
        Args: Record<PropertyKey, never>
        Returns: WithdrawalStatusInfo
      }
      admin_list_withdrawals: {
        Args: { p_status?: WithdrawalStatus | 'all'; p_limit?: number }
        Returns: AdminWithdrawalList
      }
      admin_process_withdrawal: {
        /** Motif obligatoire pour un refus (les tokens sont alors rendus) */
        Args: { p_withdrawal_id: string; p_action: 'paid' | 'rejected'; p_note?: string | null }
        Returns: { id: string; status: WithdrawalStatus; tokens_refunded: boolean }
      }
      get_my_female_level: {
        Args: Record<PropertyKey, never>
        Returns: FemaleLevelInfo
      }
      /** Notifications : enregistre cet appareil pour le compte connecté (notifications_push.sql) */
      save_push_subscription: {
        Args: { p_endpoint: string; p_p256dh: string; p_auth: string; p_lang?: string | null; p_user_agent?: string | null }
        Returns: boolean
      }
      delete_push_subscription: {
        Args: { p_endpoint: string }
        Returns: boolean
      }
      /** « Se déconnecter de tous les appareils » : retire tous mes appareils (deconnexion_tous_appareils.sql) */
      delete_all_my_push_subscriptions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      /** Karea installé sur cet appareil : compté une fois par compte et par appareil (installations_app.sql) */
      record_app_install: {
        Args: { p_device_id: string; p_platform: 'android' | 'ios' | 'desktop'; p_source: 'appinstalled' | 'standalone' }
        Returns: 'recorded' | 'already_counted' | 'device_limit' | 'invalid' | 'no_profile'
      }
      /** Admin › Vue d'ensemble : installations de Karea (installations_app.sql) */
      admin_app_install_stats: {
        Args: Record<PropertyKey, never>
        Returns: AdminAppInstallStats
      }
      get_my_notification_settings: {
        Args: Record<PropertyKey, never>
        Returns: NotificationSettings
      }
      set_my_notification_setting: {
        Args: { p_kind: PushSettingKey; p_enabled: boolean }
        Returns: NotificationSettings
      }
      /** Photos et vidéos : droit d’envoyer dans cette conversation et limites (lues dans app_config) */
      get_message_media_status: {
        Args: { p_conversation_id: string }
        Returns: MessageMediaStatus
      }
      /** Admin : photos et vidéos de la conversation d’un signalement */
      admin_get_report_media: {
        Args: { p_report_id: string }
        Returns: AdminReportMedia[]
      }
      /** Rôle service seulement (route /api/messages/media-cleanup) */
      message_media_claim_trash: {
        Args: { p_limit?: number }
        Returns: { path: string }[]
      }
      message_media_trash_done: {
        Args: { p_done: string[]; p_failed?: string[] | null; p_error?: string | null }
        Returns: undefined
      }
      /** Rôle service seulement (route /api/push/dispatch) */
      push_claim_outbox: {
        Args: { p_limit?: number }
        Returns: Json
      }
      push_complete_outbox: {
        Args: { p_sent: number[]; p_failed: number[]; p_gone_endpoints: string[]; p_error?: string | null }
        Returns: Json
      }
      set_my_call_price: {
        Args: { p_price: number }
        Returns: FemaleLevelInfo
      }
      set_my_video_calls: {
        Args: { p_enabled: boolean }
        Returns: FemaleLevelInfo
      }
      admin_save_female_level: {
        /** Motif obligatoire ; renvoie le nombre de femmes dont le prix a été remis dans les limites */
        Args: { p_level: number; p_min_weekly_credits: number; p_max_price_per_minute: number; p_reason?: string | null }
        Returns: FemaleLevel & { prices_adjusted: number }
      }
      get_my_female_tasks: {
        Args: Record<PropertyKey, never>
        Returns: FemaleTasksState
      }
      claim_my_female_task: {
        Args: { p_task_key: FemaleTaskKey }
        Returns: FemaleTasksClaimResult
      }
      claim_all_my_female_tasks: {
        Args: Record<PropertyKey, never>
        Returns: FemaleTasksClaimResult
      }
      admin_save_female_task: {
        /** Motif obligatoire ; la durée minimale ne sert qu'à la tâche des appels */
        Args: {
          p_task_key: FemaleTaskKey
          p_target: number
          p_reward_credits: number
          p_is_active: boolean
          p_min_call_seconds?: number | null
          p_reason?: string | null
        }
        Returns: Omit<FemaleTask, 'period' | 'sort_order'>
      }
      admin_female_task_stats: {
        Args: { p_days?: number }
        Returns: AdminFemaleTaskStats
      }
      get_call_rating_form: {
        /** Fenêtre de notation après un appel (hommes) : le serveur dit si cet appel peut être noté */
        Args: { p_session_id: string }
        Returns: CallRatingForm
      }
      rate_call: {
        /** Une seule note par appel, jamais modifiable ; 3 badges au plus */
        Args: {
          p_session_id: string
          p_video: number
          p_messages: number
          p_behavior: number
          p_charm: number
          p_profile: number
          p_badges?: string[]
        }
        Returns: { ok: boolean; rating_id: string }
      }
      get_my_rating: {
        Args: Record<PropertyKey, never>
        Returns: MyRating
      }
      get_my_welcome_bonus: {
        /** Bonus de bienvenue de la femme connectée : en crédits seulement (null = aucun bonus) */
        Args: Record<PropertyKey, never>
        Returns: WelcomeBonus | null
      }
      mark_my_welcome_bonus_seen: {
        /** « Merci ! » : fenêtre de bienvenue vue (false si déjà vue ou pas de bonus versé) */
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      get_my_creator_charter: {
        /** Charte des créatrices de la personne connectée : acceptée ? fenêtre d'information à montrer ? (charte_createurs.sql) */
        Args: Record<PropertyKey, never>
        Returns: CreatorCharterStatus
      }
      mark_my_creator_charter_notice_seen: {
        /** « J'ai compris » : la fenêtre « Nos règles évoluent » ne revient plus */
        Args: Record<PropertyKey, never>
        Returns: CreatorCharterStatus
      }
      admin_get_creator_charter: {
        /** Fiche admin : Charte acceptée ou non, quand, versions acceptées */
        Args: { p_user_id: string }
        Returns: AdminCreatorCharter
      }
      get_my_profile: {
        /** Mon profil complet, solde, gains et date de naissance compris (securite_profils_1_fonctions.sql) : une ligne au plus */
        Args: Record<PropertyKey, never>
        Returns: Database['public']['Tables']['profiles']['Row'][]
      }
      get_profile_age: {
        /** Âge d'une personne (années révolues, date de Kinshasa), jamais sa date de naissance ; null si inconnu ou caché */
        Args: { p_profile_id: string }
        Returns: number | null
      }
      get_my_free_call: {
        /** L'homme connecté a-t-il encore sa minute d'appel offerte ? (minute_offerte_hommes.sql) */
        Args: Record<PropertyKey, never>
        Returns: MyFreeCall
      }
      get_my_call_free_minutes: {
        /** Minutes offertes par Karea dans cet appel (0 si aucune), pour l'homme de l'appel seulement */
        Args: { p_session_id: string }
        Returns: number
      }
      admin_free_call_stats: {
        /** Admin › Finances « Nouveaux hommes » : minutes offertes, ce qu'elles coûtent, achats qui ont suivi */
        Args: Record<PropertyKey, never>
        Returns: AdminFreeCallStats
      }
      get_my_welcome_message: {
        /** Message d'accueil de la femme connectée et ce qui manque à son profil (messages_accueil_femmes.sql) */
        Args: Record<PropertyKey, never>
        Returns: MyWelcomeMessage
      }
      set_my_welcome_message: {
        /** Écrire son message d'accueil (texte vide : effacé) ; filtre des coordonnées du serveur */
        Args: { p_body: string }
        Returns: MyWelcomeMessage
      }
      receive_my_welcome_messages: {
        /** Nouvel homme : reçoit les messages d'accueil de femmes en ligne, par vagues (décidé par le serveur) */
        Args: Record<PropertyKey, never>
        Returns: WelcomeDeliveryResult
      }
      admin_get_welcome_message: {
        /** Fiche admin d'une femme : son message d'accueil, combien de fois il est parti, dernier rappel */
        Args: { p_user: string }
        Returns: AdminWelcomeMessage
      }
      admin_clear_welcome_message: {
        /** Effacer le message d'accueil d'une femme (rôle 'admin', motif de 3 caractères, journal) */
        Args: { p_user: string; p_reason: string }
        Returns: AdminWelcomeMessage
      }
      admin_welcome_message_stats: {
        /** Admin › Finances « Nouveaux hommes » : messages d'accueil envoyés et ce qui a suivi, rappels */
        Args: Record<PropertyKey, never>
        Returns: AdminWelcomeMessageStats
      }
      get_my_announcement: {
        /** Annonce de l'équipe Karea à montrer une fois (la plus ancienne pas encore vue), ou null (annonces.sql) */
        Args: Record<PropertyKey, never>
        Returns: MyAnnouncement | null
      }
      mark_my_announcement_seen: {
        /** « J'ai compris » : l'annonce ne revient plus, sur aucun appareil (false si elle ne concerne pas ce compte) */
        Args: { p_id: string }
        Returns: boolean
      }
      admin_list_announcements: {
        /** Admin › Annonces : 100 plus récentes + personnes et appareils concernés maintenant, par public */
        Args: Record<PropertyKey, never>
        Returns: AdminAnnouncementList
      }
      admin_save_announcement: {
        /** Créer (p_id null) ou modifier un brouillon ; rien n'est envoyé */
        Args: { p_id: string | null; p_audience: AnnouncementAudience; p_body: AnnouncementBody }
        Returns: AdminAnnouncement
      }
      admin_send_announcement: {
        /** Envoyer un brouillon : fenêtre dans l'appli + notification ; motif obligatoire (3 caractères) */
        Args: { p_id: string; p_reason: string }
        Returns: AdminAnnouncement
      }
      admin_withdraw_announcement: {
        /** Retirer une annonce envoyée ; motif obligatoire (3 caractères) */
        Args: { p_id: string; p_reason: string }
        Returns: AdminAnnouncement
      }
      get_profile_top_badges: {
        /** Liste vide avant le nombre minimal de notes */
        Args: { p_user_id: string }
        Returns: RatingBadgeCount[]
      }
      admin_get_user_ratings: {
        Args: { p_user_id: string; p_limit?: number }
        Returns: AdminUserRatings
      }
      admin_save_rating_badge: {
        /** p_badge_key null = nouveau badge ; motif obligatoire */
        Args: {
          p_badge_key: string | null
          p_labels: RatingBadgeLabels
          p_emoji: string | null
          p_is_active: boolean
          p_sort_order: number
          p_reason?: string | null
        }
        Returns: RatingBadge & { created: boolean }
      }
      check_invite_code: {
        /** Formulaire d'inscription : le code appartient-il à une femme vérifiée ? (ouvert sans compte) */
        Args: { p_code: string }
        Returns: boolean
      }
      get_my_invite: {
        /** Page Inviter (femmes) ; crée le code de la femme vérifiée s'il n'existe pas encore */
        Args: Record<PropertyKey, never>
        Returns: MyInvite
      }
      admin_referral_stats: {
        Args: { p_days?: number }
        Returns: AdminReferralStats
      }
      admin_get_user_referrals: {
        /** Fiche admin d'une femme : sa marraine, ses filleules, ses bonus, et si « Rattacher un code oublié » est possible */
        Args: { p_user_id: string }
        Returns: AdminUserReferrals
      }
      admin_list_referrals: {
        /** Admin › Finances « Parrainages » (marraines et parrains) : recherche par prénom ou par code */
        Args: { p_search?: string | null; p_status?: AdminReferralListStatus | 'all'; p_limit?: number; p_offset?: number; p_kind?: AdminReferralKind | 'all' }
        Returns: AdminReferralList
      }
      check_signup_invite_code: {
        /** Inscription : le code peut-il servir ? Homme : code d'un homme ; femme : code d'une femme vérifiée ou d'un homme (ouvert sans compte) */
        Args: { p_code: string; p_gender?: 'male' | 'female' | null }
        Returns: boolean
      }
      get_my_man_invite: {
        /** Page Inviter (hommes) ; crée son code s'il n'existe pas encore */
        Args: Record<PropertyKey, never>
        Returns: MyManInvite
      }
      admin_get_user_man_referrals: {
        /** Fiche admin : parrainage des hommes (homme : son code et ses filleuls ; femme ou homme : son parrain) */
        Args: { p_user_id: string }
        Returns: AdminUserManReferrals
      }
      admin_decide_man_referral: {
        /** « À revoir » : verser ou refuser le bonus du parrain ; rôle 'admin', motif obligatoire, journal admin */
        Args: { p_referee_id: string; p_action: 'grant' | 'refuse'; p_reason: string }
        Returns: AdminManReferral
      }
      admin_preview_referral_code: {
        /** Vérifie un code avant le rattachement (rien n'est écrit) ; rôle 'admin' seulement */
        Args: { p_user_id: string; p_code: string }
        Returns: AdminReferralPreview
      }
      admin_attach_referral: {
        /** Rattache un code oublié (délai après l'inscription fixé par le serveur) ; motif obligatoire, journal admin */
        Args: { p_user_id: string; p_code: string; p_reason: string }
        Returns: AdminReferralAttachResult
      }
      admin_get_female_level: {
        /** Fiche admin d'une femme : niveau (recalculé), niveau manuel en cours, badge « Choisie par Karea » */
        Args: { p_user_id: string }
        Returns: AdminFemaleLevel
      }
      admin_set_female_manual_level: {
        /** p_level null = retirer le niveau manuel ; p_until = dernier jour inclus (null = sans fin) ; motif obligatoire */
        Args: { p_user_id: string; p_level: number | null; p_until?: string | null; p_reason?: string | null }
        Returns: AdminFemaleLevel
      }
      admin_set_karea_pick: {
        /** Activer ou retirer le badge « Choisie par Karea » ; motif obligatoire */
        Args: { p_user_id: string; p_enabled: boolean; p_reason?: string | null }
        Returns: { karea_pick: boolean }
      }
      // --- Vérification manuelle d'une femme (verification_manuelle_admin.sql) : rôle « admin », motif obligatoire ---
      admin_get_verification_state: {
        Args: { p_user_id: string }
        Returns: AdminVerificationState
      }
      admin_verify_female_manually: {
        Args: { p_user_id: string; p_reason: string }
        Returns: AdminVerificationResult
      }
      admin_cancel_female_verification: {
        Args: { p_user_id: string; p_reason: string }
        Returns: AdminVerificationResult
      }
      // --- Paiements SasPay (paiements_saspay.sql) : les fonctions saspay_* sont réservées au serveur (clé service) ---
      saspay_create_payment: {
        Args: { p_user_id: string; p_pack_id: string; p_country_code: string | null; p_environment: SaspayEnvironment }
        Returns: SaspayCreatedPayment
      }
      saspay_attach_session: {
        Args: { p_payment_id: string; p_session_id: string; p_checkout_url: string }
        Returns: undefined
      }
      saspay_checkout_failed: {
        Args: { p_payment_id: string; p_problem: string | null }
        Returns: undefined
      }
      saspay_find_candidates: {
        Args: { p_environment: SaspayEnvironment; p_transaction_id: string; p_currency: string | null; p_amount: string | null }
        Returns: { payment_id: string; checkout_session_id: string | null; linked: boolean }[]
      }
      saspay_link_transaction: {
        Args: { p_payment_id: string; p_transaction_id: string }
        Returns: boolean
      }
      saspay_record_result: {
        /** Montants en chaînes décimales (« 4200.00 ») : jamais de flottant */
        Args: {
          p_payment_id: string
          p_transaction_id: string
          p_status: string
          p_currency: string | null
          p_requested_amount: string | null
          p_charged_amount: string | null
          p_fee_amount: string | null
          p_net_amount: string | null
          p_fee_charge_mode: string | null
          p_network: string | null
          p_reference: string | null
        }
        Returns: SaspayRecordResult
      }
      get_my_saspay_payment: {
        /** L'homme suit son paiement au retour dans la boutique (null : pas le sien ou inconnu) */
        Args: { p_payment_id: string }
        Returns: MySaspayPayment | null
      }
      admin_list_saspay_payments: {
        Args: { p_status?: string | null; p_environment?: string | null; p_limit?: number }
        Returns: AdminSaspayPayments
      }
      admin_list_welcome_bonuses: {
        Args: { p_status?: 'all' | AdminWelcomeBonusStatus; p_limit?: number }
        Returns: AdminWelcomeBonuses
      }
      admin_decide_welcome_bonus: {
        /** « Verser » ou « Refuser » : motif obligatoire (3 caractères au moins), journal admin */
        Args: { p_user_id: string; p_action: 'grant' | 'refuse'; p_reason: string }
        Returns: { user_id: string; status: AdminWelcomeBonusStatus; tokens: number | null }
      }
      admin_welcome_bonus_withdrawal_flags: {
        /** Retraits dont le numéro a déjà servi à un AUTRE compte qui a reçu le bonus */
        Args: { p_withdrawal_ids: string[] }
        Returns: { withdrawal_id: string; shared_with: { user_id: string; label: string | null }[] }[]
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

export type MessageType = 'text' | 'gift' | 'call' | 'image' | 'video'

/** Raison pour laquelle l’envoi de photos et vidéos est refusé (null : permis) */
export type MessageMediaBlockReason = 'auth' | 'disabled' | 'restricted' | 'not_member' | 'locked' | 'daily_limit' | 'storage_full'

export interface MessageMediaStatus {
  allowed: boolean
  reason: MessageMediaBlockReason | null
  photo_max_mb: number
  video_max_mb: number
  video_max_seconds: number
  daily_limit: number
}

export interface AdminReportMedia {
  id: string
  message_type: 'image' | 'video'
  media_path: string
  media_mime: string | null
  media_size: number | null
  media_duration_seconds: number | null
  media_width: number | null
  media_height: number | null
}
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
  /** Motif d'un refus automatique, traduit par le site (absent pour un refus manuel) */
  reason_code?: VerificationReasonCode | null
  submitted_at?: string | null
  reviewed_at?: string | null
  has_photo: boolean
}

/** Motif d'un refus automatique, ou 'manual_review' : demande en attente d'un contrôle manuel (message neutre) */
export type VerificationReasonCode = 'no_face' | 'multiple_faces' | 'profile_photo_changed' | 'manual_review'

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
// Visiteurs du profil (supabase/sql/visiteurs_profil.sql)
// ------------------------------------------------------------------------------
/** Une personne qui a vu mon profil (dernière visite). total_count = nombre total de mes visiteurs. */
export interface ProfileVisitor {
  visitor_id: string
  first_name: string | null
  avatar_url: string | null
  country: string | null
  gender: 'male' | 'female'
  is_verified: boolean
  visited_at: string
  total_count: number
}

// ------------------------------------------------------------------------------
// Admin › Photos (supabase/sql/admin_photos_recentes.sql)
// ------------------------------------------------------------------------------
/**
 * Une photo récente d'un membre. `gallery` : photo de galerie (photo_id, chemins dans
 * `profile-photos`) ; `avatar` : photo de profil importée (chemin dans `avatars`, pas de photo_id).
 */
export interface AdminRecentPhoto {
  source: 'gallery' | 'avatar'
  photo_id: string | null
  user_id: string
  first_name: string | null
  gender: 'male' | 'female'
  is_verified: boolean
  avatar_url: string | null
  storage_path: string
  thumb_path: string | null
  uploaded_at: string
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
  warning?: {
    id: string
    reason: string
    created_at: string
    /** Avertissement automatique après un signalement (étape 3) : motif du signalement, traduit dans l'appli */
    automatic?: boolean
    report_reason?: ReportReason | null
  } | null
  /** Accès refusé parce que cet appareil a été bloqué lors d'un bannissement */
  device_blocked?: boolean
}

/** Admin › Vue d'ensemble : installations de Karea. « Personnes » = comptes différents (admin_app_install_stats) */
export interface AdminAppInstallStats {
  people: number
  devices: number
  /** Date du premier comptage (null tant qu'aucune installation n'est comptée) */
  since: string | null
  people_by_platform: { android: number; ios: number; desktop: number }
  people_by_gender: { male: number; female: number }
  people_by_platform_gender: Record<'android' | 'ios' | 'desktop', { male: number; female: number }>
  devices_by_source: { appinstalled: number; standalone: number }
  new_people_7_days: number
  new_devices_7_days: number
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
    /** 7 et 30 derniers jours glissants (SQL de l'étape 1) */
    d7?: number
    d30?: number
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
    d7?: number
    d30?: number
    minutes_today?: number
    minutes_d7?: number
    minutes_d30?: number
    attempts_today?: number
    avg_duration_seconds?: number
    in_progress?: number
  }
  money: { available: boolean; revenue_month?: number; revenue_total?: number; spent_month?: number; earnings_month?: number }
  /** Tokens dépensés par les hommes, gagnés par les femmes, cadeaux (SQL de l'étape 1) */
  tokens?: {
    available: boolean
    spent_today?: number
    spent_d7?: number
    spent_d30?: number
    earned_today?: number
    earned_d7?: number
    earned_d30?: number
    gifts_today?: number
    gifts_d7?: number
    gifts_d30?: number
    gift_tokens_d30?: number
  }
  purchases: { available: boolean; count_month?: number; tokens_month?: number }
  withdrawals: { available: boolean; pending_count?: number; pending_amount?: number }
  /** Dette envers les femmes : leurs tokens × withdrawal_rate_usd (null si le taux manque) */
  debt?: { female_tokens: number; rate_usd: number | null; amount_usd: number | null }
  /** Marge estimée en dollars, en fourchette selon le prix d'un token dans les packs */
  margin?: {
    available: boolean
    price_per_token_min: number | null
    price_per_token_max: number | null
    rate_usd: number | null
    d30: AdminMarginWindow
    total: AdminMarginWindow
  }
  /** Dernier montant saisi à la main pour l'argent disponible */
  cash?: AdminCashBalance | null
  verifications: { pending: number; verified: number; rejected: number }
  reports: { open: number; open_minor: number; flagged_profiles: number }
  series: { day: string; signups: number; calls: number | null }[]
  missing_tables: string[]
}

export interface AdminMarginWindow {
  spent_tokens: number
  earned_tokens: number
  min_usd: number | null
  max_usd: number | null
}

export interface AdminCashBalance {
  amount_usd: number
  note: string | null
  updated_at: string
  updated_by: string | null
}

export interface AdminUserRow {
  id: string
  first_name: string | null
  email: string | null
  phone: string | null
  gender: 'male' | 'female'
  country: string | null
  city: string | null
  avatar_url: string | null
  created_at: string
  last_seen_at: string | null
  last_sign_in_at: string | null
  status: UserStatus
  in_call: boolean
  is_verified: boolean
  verification_status: VerificationStatus | null
  account_status: AccountStatus
  suspended_until: string | null
  token_balance: number
  earned_tokens: number
  open_reports: number
  total_reports: number
  warnings: number
  uses_banned_device: boolean
  is_admin: boolean
  total_count: number
}

/** Totaux d'une fiche (en tokens) */
export interface AdminUserSummary {
  calls_count?: number
  call_seconds?: number
  spent_calls?: number
  spent_gifts?: number
  gifts_sent_count?: number
  earned_calls?: number
  earned_gifts?: number
  gifts_received_count?: number
  admin_credits?: number
}

export interface AdminUserDevice {
  device_id: string
  user_agent: string | null
  first_seen_at: string
  last_seen_at: string
  banned: boolean
  other_accounts: number
}

export interface AdminSanction {
  id: string
  user_id: string
  /** warning_cancelled : avertissement automatique annulé (signalement rejeté) */
  kind: 'warning' | 'warning_cancelled' | 'suspension' | 'ban' | 'reactivation'
  reason: string
  ends_at: string | null
  report_id: string | null
  /** null : avertissement automatique (système) */
  created_by: string | null
  created_at: string
  acknowledged_at: string | null
  cancelled_at?: string | null
  cancel_reason?: string | null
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
  credit_adjustments: { created_at: string; reason: string | null; admin: string | null; details: { wallet: string; amount: number; before: number; after: number; via?: string } }[]
  // Étape 2 (supabase/sql/admin_etape2_utilisateurs.sql) : absents tant que le fichier n'est pas exécuté
  phone?: string | null
  warnings_count?: number
  summary?: AdminUserSummary
  gifts_received?: { id: string; created_at: string; sender_id: string; sender_name: string | null; amount: number; earnings: number; description: string | null }[]
  devices?: AdminUserDevice[]
  banned_phones?: { value: string; created_at: string }[]
  logs: { created_at: string; action: string; reason: string | null; admin: string | null; details: Record<string, unknown> }[]
}

export interface AdminVerificationRow extends PendingVerification {
  status: 'pending' | 'verified' | 'rejected'
  rejection_reason: string | null
  reviewed_at: string | null
  // Vérification automatique (supabase/sql/verification_automatique_rekognition.sql) : absents tant que le fichier n'est pas exécuté
  decision_mode?: 'auto' | 'manual' | null
  auto_result?: AutoVerificationOutcome | null
  similarity?: number | null
  auto_threshold?: number | null
  auto_checked_at?: string | null
  attempts_24h?: number
  max_attempts?: number
  recent_attempts?: AutoVerificationAttempt[]
  // Contrôle du genre (supabase/sql/verification_genre_selfie.sql)
  gender_value?: 'Male' | 'Female' | null
  gender_confidence?: number | null
  gender_threshold?: number | null
}

/** Résultat d'une analyse automatique (Face++, ou Amazon Rekognition s'il est rebranché) */
export type AutoVerificationOutcome =
  | 'running'
  | 'verified'
  | 'no_face'
  | 'multiple_faces'
  | 'below_threshold'
  | 'profile_no_face'
  | 'no_profile_photo'
  | 'photo_changed'
  | 'service_error'
  | 'limit_reached'
  | 'disabled'
  | 'profile_photo_changed'
  | 'superseded'
  | 'gender_male'
  | 'gender_uncertain'

export interface AutoVerificationAttempt {
  created_at: string
  outcome: AutoVerificationOutcome
  similarity?: number
  threshold?: number
  selfie_faces?: number
  gender?: 'Male' | 'Female'
  gender_confidence?: number
  error?: string
}

/** Filtres de la liste : Nouveau, En cours, non traités (les deux), Traités, Rejetés, Tous */
export type AdminReportFilter = 'new' | 'in_progress' | 'open' | 'resolved' | 'dismissed' | 'all'
/** Statut affiché : Nouveau, En cours, Traité, Rejeté */
export type ReportStage = 'new' | 'in_progress' | 'resolved' | 'dismissed'

export interface AdminReportRow {
  id: string
  reason: ReportReason
  details: string | null
  status: Report['status']
  /** Absent tant que le SQL de l'étape 3 n'est pas exécuté */
  stage?: ReportStage
  resolution: string | null
  resolution_reason?: string | null
  created_at: string
  taken_at?: string | null
  taken_by_label?: string | null
  handled_at: string | null
  handled_by_label?: string | null
  call_session_id: string | null
  call_type?: 'direct' | 'random' | null
  call_started_at?: string | null
  call_duration_seconds?: number | null
  conversation_id?: string | null
  conversation_messages?: number | null
  /** Conversation gardée jusqu'au traitement (pas de suppression après 7 jours) */
  conversation_held?: boolean
  reporter_id: string | null
  reporter_name: string | null
  reporter_avatar?: string | null
  reporter_gender?: 'male' | 'female' | null
  reported_id: string
  reported_name: string | null
  reported_avatar: string | null
  reported_gender: 'male' | 'female'
  reported_account_status: AccountStatus
  reported_open_reports: number
  /** Personnes différentes ayant signalé ce membre (signalements rejetés exclus) */
  reported_reporters?: number
  review_threshold?: number
  /** Dossier « À étudier » (seuil atteint) */
  to_review?: boolean
  /** Avertissement automatique lié : actif ou annulé */
  auto_warning?: 'warning' | 'warning_cancelled' | null
  total_count: number
}

export interface AdminReportConversation {
  available: boolean
  conversation_id?: string
  man?: { id: string; name: string | null }
  woman?: { id: string; name: string | null }
  messages?: {
    id: string
    sender_id: string
    content: string
    message_type: string
    gift: { name: string; emoji: string; price: number } | null
    created_at: string | null
  }[]
  messages_count?: number
  held?: boolean
  retention_days?: number | null
}

export interface AdminFinanceTotals {
  spent_calls: number
  spent_gifts: number
  spent_unlocks: number
  earned: number
  admin_added: number
  admin_removed: number
  bonus: number
}

export interface AdminFinanceMarginPeriod {
  spent_tokens: number
  earned_tokens: number
  min_usd: number | null
  max_usd: number | null
  /** Marge réelle : uniquement quand les achats seront enregistrés */
  revenue_usd: number | null
  real_usd: number | null
}

export interface AdminFinanceStats {
  generated_at: string
  days: 7 | 30
  debt: { female_tokens: number; rate_usd: number | null; amount_usd: number | null }
  margin: {
    /** estimate : achats pas encore enregistrés ; real : calculée à partir des achats */
    mode: 'estimate' | 'real'
    available: boolean
    price_per_token_min: number | null
    price_per_token_max: number | null
    rate_usd: number | null
    period: AdminFinanceMarginPeriod
    total: AdminFinanceMarginPeriod
  }
  cash: AdminCashBalance | null
  cash_history: { id: string; amount_usd: number; note: string | null; created_at: string; created_by: string | null }[]
  circulation: { men_balance: number; women_earned: number; women_balance: number; other_balance: number }
  totals: AdminFinanceTotals
  period: AdminFinanceTotals
  series: { day: string; spent_calls: number; spent_gifts: number; spent_unlocks: number; earned: number; admin_added: number }[]
}

/** Contrôle anti-perte : ce que la femme reçoit par token doit rester inférieur au prix minimum d'un token */
export interface PricingSafety {
  evaluable: boolean
  safe: boolean
  call_pct: number | null
  gift_pct: number | null
  /** Part des femmes sur les appels Hasard (app_config.hasard_female_share_percentage) */
  hasard_pct?: number | null
  rate_usd: number | null
  min_price_per_token: number | null
  woman_usd_per_token?: number
  margin_usd_per_token?: number
  margin_pct?: number
}

export interface AdminTokenPack {
  id: string
  tokens: number
  price: number
  currency: string
  is_popular: boolean
  display_order: number
  is_active: boolean
}

export interface AdminGift {
  id: string
  name: string
  emoji: string
  price: number
  sort_order: number
  is_active: boolean
}

export interface AdminCountryCurrency {
  country_code: string
  country_name: string
  currency_code: string
  currency_symbol: string
  usd_rate: number
  rounding_step: number
  updated_at: string | null
}

export interface AdminSettings {
  config: { key: string; value: Json; description: string | null; updated_at: string | null }[]
  packs: AdminTokenPack[]
  gifts: AdminGift[]
  currencies: AdminCountryCurrency[]
  safety: PricingSafety
  message_purge: { scheduled: boolean; retention_days: number | null }
}

/** Aperçu (p_dry_run) ou résultat d'une modification de réglage */
export interface AdminSettingChange {
  key?: string
  id?: string
  country_code?: string
  before: Json | null
  after: Json
  changed?: boolean
  platform_before?: Json
  platform_after?: Json
  safety?: PricingSafety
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

// ---- Retraits des femmes (supabase/sql/retraits_femmes.sql) ----
export type WithdrawalMethod = 'mobile_money' | 'binance' | 'epay'
export type WithdrawalStatus = 'pending' | 'paid' | 'rejected'

/** Informations de paiement : Mobile Money (pays, réseau, nom, numéro) ou Binance / ePay (identifiant) */
export type WithdrawalDetails = {
  country?: string
  network?: string
  full_name?: string
  phone?: string
  account?: string
}

export type Withdrawal = {
  id: string
  user_id: string | null
  method: WithdrawalMethod
  details: WithdrawalDetails
  tokens: number
  /** Taux de retrait (dollars par token) au moment de la demande */
  rate_usd: number
  /** Montant en dollars US */
  amount: number
  currency_code: string | null
  local_amount: number | null
  status: WithdrawalStatus
  /** Message de l'équipe, visible par la membre (raison du refus, référence du paiement) */
  note: string | null
  created_at: string
  processed_at: string | null
  processed_by: string | null
}

/** Un niveau des femmes (table female_levels) : gains de la semaine requis et prix maximum débloqué. */
export interface FemaleLevel {
  level: number
  min_weekly_credits: number
  max_price_per_minute: number
}

/** Niveau d'une femme, calculé par le serveur (get_my_female_level). */
export interface FemaleLevelInfo {
  level: number
  /** Niveau final de la semaine dernière ; le niveau ne descend pas sous floor_level cette semaine */
  previous_week_level: number
  floor_level: number
  /** Semaine en cours, du lundi au dimanche (heure de Kinshasa), dates AAAA-MM-JJ */
  week_start: string
  week_end: string
  this_week_credits: number
  last_week_credits: number
  /** Prix choisi, déjà remis dans les limites du niveau */
  price_per_minute: number
  max_price_per_minute: number
  next_level: number | null
  next_level_credits: number | null
  next_level_max_price: number | null
  /** Crédits à gagner cette semaine pour le niveau suivant (null au niveau le plus haut) */
  credits_to_next: number | null
  progress_percent: number
  /** Prix que la femme peut choisir (ceux des niveaux atteints) */
  allowed_prices: number[]
  accepts_video_calls: boolean
  levels: FemaleLevel[]
}

/** Les quatre tâches des femmes (table female_tasks). */
export type FemaleTaskKey = 'daily_online' | 'daily_calls' | 'daily_replies' | 'weekly_credits'

/** Une tâche et sa récompense, telles que réglées dans l'admin. */
export interface FemaleTask {
  task_key: FemaleTaskKey
  /** 'day' : remise à zéro chaque jour à minuit ; 'week' : chaque lundi (heure de Kinshasa) */
  period: 'day' | 'week'
  target: number
  reward_credits: number
  /** Tâche des appels seulement : durée minimale d'un appel pour qu'il compte */
  min_call_seconds: number | null
  is_active: boolean
  sort_order: number
}

/** Une tâche vue par la femme, calculée par le serveur. */
export interface FemaleTaskProgress {
  task_key: FemaleTaskKey
  period: 'day' | 'week'
  target: number
  /** Jamais plus haut que l'objectif */
  progress: number
  reward_credits: number
  min_call_seconds: number | null
  /** in_progress : pas finie · completed : à réclamer · claimed : déjà réclamée (« Terminé ») */
  status: 'in_progress' | 'completed' | 'claimed'
  claimed_at: string | null
}

/** Page Tâches (get_my_female_tasks) : tout est calculé par le serveur. */
export interface FemaleTasksState {
  /** Seule une femme vérifiée peut réclamer */
  verified: boolean
  /** Jour et semaine en cours (heure de Kinshasa), dates AAAA-MM-JJ */
  day: string
  week_start: string
  week_end: string
  earned_tokens: number
  claimable_count: number
  claimable_credits: number
  tasks: FemaleTaskProgress[]
}

export interface FemaleTasksClaimResult extends FemaleTasksState {
  /** Crédits versés par cette réclamation */
  credited: number
  claimed_count: number
}

/** Admin › Finances : bonus tâches versés (table female_task_claims). */
export interface AdminFemaleTaskStats {
  days: number
  total_credits: number
  total_claims: number
  period_credits: number
  period_claims: number
  period_women: number
  by_task: { task_key: FemaleTaskKey; total_credits: number; period_credits: number; period_claims: number }[]
}

/** Nom d'un badge dans chaque langue ; le français est toujours présent. */
export type RatingBadgeLabels = { fr: string } & Partial<Record<'en' | 'ar' | 'es' | 'mg' | 'pt' | 'sw', string>>

/** Un badge de notation (table rating_badges). */
export interface RatingBadge {
  badge_key: string
  emoji: string | null
  labels: RatingBadgeLabels
  is_active: boolean
  sort_order: number
}

/** Un badge et le nombre de fois où il a été reçu. */
export interface RatingBadgeCount {
  badge_key: string
  emoji: string | null
  labels: RatingBadgeLabels
  count: number
}

/** Les cinq points notés de 1 à 5 étoiles. */
export type RatingCriterion = 'video' | 'messages' | 'behavior' | 'charm' | 'profile'

/** Moyennes calculées par le serveur (arrondies à une décimale). */
export interface RatingSummary {
  count: number
  average: number | null
  criteria: Record<RatingCriterion, number | null>
  /** Les plus reçus d'abord */
  badges: RatingBadgeCount[]
}

/** Fenêtre de notation (get_call_rating_form). */
export type CallRatingForm =
  | { eligible: false; reason: 'men_only' | 'not_found' | 'not_ended' | 'too_short' | 'already_rated' }
  | {
      eligible: true
      session_id: string
      woman: { id: string; first_name: string | null; avatar_url: string | null }
      max_badges: number
      badges: Omit<RatingBadge, 'is_active' | 'sort_order'>[]
    }

/** Bonus de bienvenue vu par la femme (get_my_welcome_bonus) : jamais de dollars. */
export type WelcomeBonus =
  | { status: 'pending' }
  | { status: 'granted'; tokens: number; granted_at: string; seen: boolean }

/**
 * Comment la Charte a été acceptée : 'signup' = case cochée à l'inscription ;
 * 'existing' = déjà inscrite, elle avait accepté les conditions avant que la Charte en fasse partie.
 */
export type CreatorCharterSource = 'signup' | 'existing'

/** Charte des créatrices vue par la personne connectée (get_my_creator_charter). Elle ne bloque aucun appel. */
export interface CreatorCharterStatus {
  /** C'est une femme */
  applies: boolean
  /** Version en vigueur (AAAA-MM-JJ) */
  version: string
  /** Version en vigueur acceptée */
  accepted: boolean
  accepted_at: string | null
  source: CreatorCharterSource | null
  /** Déjà inscrite et fenêtre « Nos règles évoluent » pas encore fermée */
  notice: boolean
}

/** Admin › fiche d'une femme : Charte des créatrices (admin_get_creator_charter). */
export interface AdminCreatorCharter {
  applies: boolean
  version: string
  accepted: boolean
  accepted_at: string | null
  source: CreatorCharterSource | null
  /** Fenêtre « Nos règles évoluent » fermée le… (femmes déjà inscrites) */
  notice_seen_at: string | null
  history: { version: string; accepted_at: string; source: CreatorCharterSource }[]
}

/** Page Notation de la femme (get_my_rating) : rien avant min_count notes. */
export type MyRating = { enough: false; min_count: number } | ({ enough: true; min_count: number } & RatingSummary)

/** Une note vue par l'équipe (fiche d'une femme). */
export interface AdminRatingEntry extends Record<RatingCriterion, number> {
  id: string
  created_at: string
  session_id: string
  call_type: 'direct' | 'random' | null
  duration_seconds: number | null
  rater_id: string
  rater_name: string | null
  rater_avatar_url: string | null
  average: number
  badges: string[]
}

/** Admin › fiche d'une femme (admin_get_user_ratings). */
export interface AdminUserRatings extends RatingSummary {
  min_count: number
  enough: boolean
  recent: AdminRatingEntry[]
}

export interface WithdrawalRequestResult {
  id: string
  status: WithdrawalStatus
  tokens: number
  amount: number
  currency_code: string | null
  local_amount: number | null
  /** Solde de gains après la demande */
  earned_tokens: number
}

/** Minimum de retrait (get_withdrawal_minimum) : available = false si le taux de retrait n'est pas réglé. */
export type WithdrawalMinimum =
  | { available: false }
  | {
      available: true
      /** Minimum en dollars (0 = pas de minimum) */
      min_usd: number
      /** Le même minimum en tokens, au taux de retrait */
      min_tokens: number
    }

/**
 * Retrait de la femme connectée (get_my_withdrawal_status), tout calculé par la base.
 * Avec le bonus de bienvenue : il compte pour atteindre le minimum, mais pas seul (vrais gains = appels et cadeaux).
 */
export type WithdrawalStatusInfo =
  | { available: false; can_withdraw: false }
  | {
      available: true
      /** Compte suspendu ou banni */
      restricted: boolean
      can_withdraw: boolean
      min_usd: number
      min_tokens: number
      /** Plus petite demande acceptée (au moins 1 token) */
      request_min_tokens: number
      balance_tokens: number
      /** Progression vers le minimum, en dollars (au plus min_usd) et en pourcentage */
      progress_usd: number
      progress_percent: number
      /** Ce qui manque encore pour pouvoir retirer (0 quand c'est possible) */
      missing_tokens: number
      missing_usd: number
      below_minimum: boolean
      has_welcome_bonus: boolean
      /** Avec le bonus : vrais gains (appels, cadeaux) encore insuffisants */
      needs_real_earnings: boolean
      /** Vrais gains nécessaires et vrais gains déjà faits, en dollars */
      real_required_usd: number
      real_usd: number
    }

export interface AdminWithdrawalRow extends Omit<Withdrawal, 'processed_by'> {
  first_name: string | null
  avatar_url: string | null
  profile_country: string | null
  /** Solde de gains actuel de la membre */
  earned_tokens_now: number | null
  member_label: string | null
  processed_by_label: string | null
  sort_key: number
}

export interface AdminWithdrawalList {
  counts: { pending: number; paid: number; rejected: number; pending_amount: number }
  items: AdminWithdrawalRow[]
}

/** Page Inviter (get_my_invite) : pas de code tant que la femme n'est pas vérifiée. */
export type MyInvite =
  | { verified: false; percent: number; days: number }
  | {
      verified: true
      percent: number
      days: number
      code: string
      /** Filleules vérifiées (le parrainage compte) */
      verified_count: number
      /** Filleules inscrites avec le code, pas encore vérifiées */
      pending_count: number
      /** Filleules dont les jours de bonus ne sont pas finis */
      active_count: number
      week_start: string
      /** Crédits entiers ajoutés cette semaine (lundi–dimanche, heure de Kinshasa) */
      week_bonus: number
      total_bonus: number
    }

/** Admin › Finances : case « Bonus parrainage » (admin_referral_stats). */
export interface AdminReferralStats {
  days: number
  percent: number
  bonus_days: number
  total_credits: number
  period_credits: number
  period_women: number
  referrals_verified: number
  referrals_pending: number
  referrals_active: number
}

/** Parrainage vu par l'admin (parrainage_admin.sql) : en attente de vérification, actif (bonus en cours), terminé. */
export type AdminReferralStatus = 'pending' | 'active' | 'ended'

/** État d'un parrainage calculé par le serveur ; days_left null tant que la filleule n'est pas vérifiée */
export interface AdminReferralState {
  status: AdminReferralStatus
  ends_at: string | null
  days_left: number | null
}

/** Sa marraine (fiche d'une femme) */
export interface AdminUserReferrer extends AdminReferralState {
  referrer_id: string
  name: string | null
  code: string
  created_at: string
  verified_at: string | null
  bonus_credited: number
  /** Marraine bannie, plus vérifiée ou plus une femme : le serveur ne lui verse plus rien */
  referrer_suspended: boolean
  /** Rattachée à la main par l'équipe (dernier rattachement du journal), sinon null */
  attached_by_admin: { at: string; admin_label: string | null; reason: string | null } | null
}

/** Une de ses filleules (fiche d'une femme) */
export interface AdminUserReferee extends AdminReferralState {
  referee_id: string
  name: string | null
  created_at: string
  verified_at: string | null
  bonus_credited: number
  attached_by_admin: boolean
}

export interface AdminUserReferrals {
  user_id: string
  percent: number
  bonus_days: number
  code: string | null
  signed_up_at: string | null
  referrer: AdminUserReferrer | null
  referees: AdminUserReferee[]
  total_bonus: number
  attach: {
    /** Rôle 'admin' (les autres rôles ne rattachent pas) */
    can_edit: boolean
    allowed: boolean
    reason: 'has_referrer' | 'too_late' | null
    deadline: string | null
    window_days: number
  }
}

export interface AdminReferralRow extends AdminReferralState {
  referee_id: string
  referee_name: string | null
  referrer_id: string
  referrer_name: string | null
  code: string
  created_at: string
  verified_at: string | null
  bonus_credited: number
  referrer_suspended: boolean
  attached_by_admin: boolean
}

/** Liste Finances : 'woman' = parrainage des femmes (marraine), 'man' = parrainage des hommes (parrain). */
export type AdminReferralKind = 'woman' | 'man'
/** Statuts de la liste : ceux des marraines (pending, active, ended) et ceux des parrains (pending, review, rewarded, no_bonus) */
export type AdminReferralListStatus = AdminReferralStatus | 'review' | 'rewarded' | 'no_bonus'

/** Ligne d'une marraine : exactement celle d'avant, avec son type */
export interface AdminWomanReferralRow extends AdminReferralRow {
  kind: 'woman'
  unit: 'credits'
  referee_gender: 'female'
}

/** Ligne d'un parrain (parrainage_hommes.sql) */
export interface AdminManReferralRow {
  kind: 'man'
  unit: 'tokens'
  status: 'pending' | 'review' | 'rewarded' | 'no_bonus'
  ends_at: null
  days_left: null
  referee_id: string
  referee_name: string | null
  referee_gender: 'male' | 'female'
  referrer_id: string
  referrer_name: string | null
  code: string
  created_at: string
  /** Moment où la condition a été remplie (achat qui atteint le minimum, ou vérification) */
  verified_at: string | null
  /** Tokens versés au parrain (0 tant que rien n'est versé) */
  bonus_credited: number
  /** Parrain banni */
  referrer_suspended: boolean
  attached_by_admin: false
  reason: ManReferralReason | null
  waiting_for: ManReferralWaitingFor | null
  decided_at: string | null
}

export type AdminReferralListRow = AdminWomanReferralRow | AdminManReferralRow

export interface AdminReferralList {
  percent: number
  bonus_days: number
  man_bonus_tokens: number
  man_min_purchase_tokens: number
  status: AdminReferralListStatus | 'all'
  kind: AdminReferralKind | 'all'
  limit: number
  offset: number
  total: number
  counts: Record<AdminReferralListStatus | 'all', number>
  kind_counts: Record<AdminReferralKind, number>
  rows: AdminReferralListRow[]
}

/** Parrainage des hommes (parrainage_hommes.sql) : en attente, à revoir par l'admin, bonus versé, pas de bonus (définitif). */
export type ManReferralStatus = 'waiting' | 'review' | 'rewarded' | 'no_bonus'
/** Pourquoi pas de bonus, ou pourquoi c'est à revoir (contrôle du visage impossible) */
export type ManReferralReason =
  | 'same_device'
  | 'banned'
  | 'same_face'
  | 'bonus_off'
  | 'refused_by_admin'
  | 'no_welcome_check'
  | 'no_selfie'
  | 'no_threshold'
  | 'welcome_same_device'
  | 'welcome_decided_by_admin'
/** En attente de quoi : premier achat (homme), vérification ou contrôle du visage (femme) */
export type ManReferralWaitingFor = 'purchase' | 'verification' | 'face_check'

/** Page Inviter des hommes (get_my_man_invite) : tout est compté par le serveur */
export interface MyManInvite {
  bonus_tokens: number
  /** 0 = n'importe quel achat */
  min_purchase_tokens: number
  code: string
  invited_count: number
  /** En attente, « à revoir » compris */
  waiting_count: number
  rewarded_count: number
  no_bonus_count: number
  total_tokens: number
}

/** Un parrainage d'homme vu par l'admin (admin_get_user_man_referrals, admin_decide_man_referral) */
export interface AdminManReferral {
  referee_id: string
  referee_name: string | null
  referee_gender: 'male' | 'female'
  referee_banned: boolean
  referrer_id: string
  referrer_name: string | null
  referrer_banned: boolean
  code: string
  created_at: string
  status: ManReferralStatus
  waiting_for: ManReferralWaitingFor | null
  reason: ManReferralReason | null
  tokens: number | null
  qualified_at: string | null
  purchase_tokens: number | null
  decided_at: string | null
  decision_reason: string | null
  decided_by_label: string | null
  last_error: string | null
}

export interface AdminUserManReferrals {
  user_id: string
  gender: string | null
  bonus_tokens: number
  min_purchase_tokens: number
  /** Code d'un homme (null pour une femme, ou s'il n'a jamais ouvert sa page Inviter) */
  code: string | null
  referrer: AdminManReferral | null
  referees: AdminManReferral[]
  total_tokens: number
  /** Rôle 'admin' : peut verser ou refuser un bonus « à revoir » */
  can_edit: boolean
}

export interface AdminReferralPreview extends Partial<AdminReferralState> {
  ok: boolean
  /** Code KAREA_… du refus, null si le rattachement est possible */
  error: string | null
  code: string | null
  referrer: { id: string; name: string | null } | null
  is_verified: boolean
  verified_at: string | null
  bonus_days: number
}

export interface AdminReferralAttachResult extends AdminReferralState {
  referee_id: string
  referrer_id: string
  code: string
  verified_at: string | null
}

/** Admin › fiche d'une femme : niveau et badge (admin_get_female_level, niveau_manuel_et_choix_karea.sql). */
export interface AdminFemaleLevel {
  /** Niveau appliqué (le plus haut entre ses gains et le niveau manuel en cours) */
  level: number
  /** Niveau donné par ses gains seuls */
  computed_level: number
  this_week_credits: number
  last_week_credits: number
  week_start: string
  price_per_minute: number
  /** Niveau fixé par l'admin, encore en cours (null s'il n'y en a pas) */
  manual: {
    level: number
    /** Dernier jour inclus (AAAA-MM-JJ, heure de Kinshasa) ; null = sans date de fin */
    until: string | null
    reason: string
    set_at: string
    set_by: string | null
  } | null
  karea_pick: boolean
  levels: FemaleLevel[]
  /** Aujourd'hui (AAAA-MM-JJ, heure de Kinshasa) : date de fin minimale */
  today: string
  can_edit: boolean
}

/** Selfie de vérification d'une femme : 'none' = jamais envoyé */
export type AdminSelfieState = 'none' | 'pending' | 'verified' | 'rejected'

/**
 * Comment une femme vérifiée l'a été : 'manual' = bouton « Vérifier manuellement », 'face' = Face++,
 * 'admin_selfie' = selfie validé dans Admin › Vérifications, 'other' = avant ces outils.
 */
export type AdminVerificationMethod = 'manual' | 'face' | 'admin_selfie' | 'other'

/** Admin › fiche d'une femme : section « Vérification » (admin_get_verification_state, verification_manuelle_admin.sql). */
export interface AdminVerificationState {
  user_id: string
  is_verified: boolean
  has_profile_photo: boolean
  can_edit: boolean
  /** null si elle n'est pas vérifiée */
  method: AdminVerificationMethod | null
  selfie: AdminSelfieState
  selfie_auto_result: string | null
  submitted_at: string | null
  reviewed_at: string | null
  /** Un selfie validé existe : le contrôle Face++ du bonus de bienvenue peut se faire */
  face_list_checkable: boolean
  /** En appel en ce moment (l'annulation attend la fin de l'appel) */
  in_call: boolean
  /** Dernière vérification manuelle ou annulation */
  last_manual: {
    action: 'manual_verification' | 'manual_verification_cancel'
    at: string
    admin_label: string | null
    reason: string | null
    selfie: AdminSelfieState | null
  } | null
  welcome_bonus: {
    status: AdminWelcomeBonusStatus | 'not_eligible'
    reason: 'same_device' | 'same_face' | 'verified_before_launch' | null
    last_error: string | null
    face_indexed: boolean
    tokens: number | null
    granted_at: string | null
    decided_at: string | null
  } | null
  welcome_bonus_remaining: number | null
}

/** Résultat de admin_verify_female_manually et admin_cancel_female_verification */
export interface AdminVerificationResult {
  user_id: string
  is_verified: boolean
  selfie: AdminSelfieState
  welcome_bonus: AdminWelcomeBonusStatus | 'not_eligible' | null
}

// ---------------------------------------------------------------------------------------------
// Paiements SasPay (paiements_saspay.sql)
// ---------------------------------------------------------------------------------------------

/** 'sandbox' : clé sk_test_ (aucun argent réel) ; 'live' : clé sk_live_ */
export type SaspayEnvironment = 'sandbox' | 'live'

/** Statut affiché : « expired » = en attente après la fin de validité de la page de paiement */
export type SaspayDisplayStatus = 'pending' | 'succeeded' | 'failed' | 'review' | 'expired'

/** saspay_create_payment : prix calculé par la base (token_packs × country_currencies) */
export interface SaspayCreatedPayment {
  id: string
  tokens: number
  currency: string
  /** Chaîne décimale « 4200.00 », envoyée telle quelle à SasPay */
  amount: string
  country: string | null
  first_name: string | null
  expires_at: string
}

export interface SaspayRecordResult {
  result: 'credited' | 'already_credited' | 'review' | 'failed' | 'pending' | 'transaction_in_use'
  payment_id: string
  tokens?: number
  balance?: number
  problem?: string | null
}

export interface MySaspayPayment {
  id: string
  status: SaspayDisplayStatus
  tokens: number
  currency: string
  amount: number
  created_at: string
  credited_at: string | null
}

export interface AdminSaspayPayment {
  id: string
  user_id: string | null
  first_name: string | null
  avatar_url: string | null
  member_label: string | null
  environment: SaspayEnvironment
  status: SaspayDisplayStatus
  problem: string | null
  tokens: number
  price_usd: number
  country_code: string | null
  currency: string
  amount: number
  paid_currency: string | null
  requested_amount: number | null
  charged_amount: number | null
  fee_amount: number | null
  net_amount: number | null
  fee_charge_mode: string | null
  network: string | null
  transaction_reference: string | null
  transaction_id: string | null
  checkout_session_id: string | null
  created_at: string
  expires_at: string
  paid_at: string | null
  credited_at: string | null
}

/** Admin › Finances « Paiements SasPay » (admin_list_saspay_payments) */
export interface AdminSaspayPayments {
  payments: AdminSaspayPayment[]
  counts: Record<SaspayDisplayStatus, number>
  /** Paiements réussis, par mode et par devise */
  totals: {
    environment: SaspayEnvironment
    currency: string
    payments: number
    tokens: number
    amount: number
    charged: number | null
    net: number | null
  }[]
}

/** Admin › Finances « Bonus de bienvenue » (admin_list_welcome_bonuses) */
export type AdminWelcomeBonusStatus = 'pending' | 'granted' | 'blocked' | 'refused'

export interface AdminWelcomeBonus {
  user_id: string
  status: AdminWelcomeBonusStatus
  /** Doublon : même appareil ou même visage qu'un compte qui a le bonus */
  reason: 'same_device' | 'same_face' | null
  tokens: number | null
  usd_value: number | null
  duplicate_of: string | null
  /** Plus forte ressemblance trouvée dans la liste privée et seuil de Face++ de cette recherche */
  face_confidence: number | null
  face_threshold: number | null
  face_indexed: boolean
  check_attempts: number
  last_check_at: string | null
  last_error: string | null
  created_at: string
  granted_at: string | null
  decided_at: string | null
  seen_at: string | null
  member_label: string | null
  first_name: string | null
  avatar_url: string | null
  duplicate_label: string | null
  decided_by_label: string | null
}

export interface AdminWelcomeBonuses {
  counts: Record<AdminWelcomeBonusStatus | 'not_eligible', number> & { granted_tokens: number; granted_usd: number }
  /** Places restantes (app_config.welcome_bonus_remaining) */
  remaining: number | null
  /** Valeur du bonus en dollars et crédits au taux de retrait d'aujourd'hui (null si un réglage manque) */
  usd_value: number | null
  tokens_now: number | null
  items: AdminWelcomeBonus[]
}

/** Annonces de l'équipe Karea (supabase/sql/annonces.sql) : public visé */
export type AnnouncementAudience = 'female' | 'male' | 'all'
export type AnnouncementStatus = 'draft' | 'sent' | 'withdrawn'
/** Texte par langue de l'appli ; le français est toujours présent (texte de secours) */
export type AnnouncementBody = Partial<Record<Locale, string>> & { fr: string }

/** Annonce à montrer à la personne connectée (get_my_announcement) */
export interface MyAnnouncement {
  id: string
  body: AnnouncementBody
  sent_at: string
}

export interface AdminAnnouncement {
  id: string
  audience: AnnouncementAudience
  body: AnnouncementBody
  status: AnnouncementStatus
  created_at: string
  created_by: string | null
  updated_at: string
  updated_by: string | null
  sent_at: string | null
  sent_by: string | null
  withdrawn_at: string | null
  withdrawn_by: string | null
  /** Figés à l'envoi : personnes concernées, personnes à qui une notification a été préparée */
  recipient_count: number | null
  push_count: number | null
  /** Personnes qui ont touché « J'ai compris » (ou fermé la fenêtre) */
  seen_count: number
  /** File des notifications (gardée 7 jours), null une fois vidée */
  push_status: { sent: number; waiting: number; failed: number; expired: number } | null
}

export interface AnnouncementAudienceCount {
  /** Personnes concernées maintenant (comptes bannis ou suspendus retirés) */
  people: number
  /** Dont avec au moins un appareil abonné aux notifications */
  with_push: number
  devices: number
}

export interface AdminAnnouncementList {
  announcements: AdminAnnouncement[]
  audience_now: Record<AnnouncementAudience, AnnouncementAudienceCount>
}

// ---------------------------------------------------------------------------
// Nouveaux hommes : minute d'appel offerte (minute_offerte_hommes.sql)
// ---------------------------------------------------------------------------

/** Raison renvoyée par get_my_free_call ('not_eligible' : homme d'avant la mise en ligne, appareil déjà servi…) */
export type FreeCallReason = 'ok' | 'used' | 'off' | 'no_device' | 'not_eligible'

export interface MyFreeCall {
  available: boolean
  /** Minutes offertes (0 si pas disponible) */
  minutes: number
  reason: FreeCallReason
}

export interface AdminFreeCallRecent {
  created_at: string
  minutes: number
  man_id: string
  man_name: string
  woman_id: string | null
  woman_name: string
  /** Crédits versés à la femme pour ces minutes */
  credits: number
  /** L'homme a fait un achat réel après sa minute offerte */
  bought_after: boolean
}

export interface AdminFreeCallStats {
  settings: { minutes: number; max_per_woman_per_day: number; since: string | null }
  granted: number
  granted_today: number
  granted_d7: number
  free_minutes: number
  free_tokens: number
  women_credits: number
  /** Crédits des femmes en dollars (valeur d'un crédit) ; null si la valeur est illisible */
  women_usd: number | null
  buyers: number
  buyers_tokens: number
  recent: AdminFreeCallRecent[]
}

// ---------------------------------------------------------------------------
// Nouveaux hommes : messages d'accueil des femmes et rappel du profil (messages_accueil_femmes.sql)
// ---------------------------------------------------------------------------

/** Ce qui manque au profil d'une femme : bandeau en haut du profil et rappel de la semaine */
export type ProfileMissing = 'bio' | 'welcome' | 'both'

export interface MyWelcomeMessage {
  body: string | null
  updated_at?: string | null
  max_length: number
  missing: ProfileMissing | null
}

export type WelcomeDeliveryReason =
  | 'ok'
  | 'no_candidate'
  | 'wait'
  | 'done'
  | 'off'
  | 'not_male'
  | 'not_new'
  | 'window_over'
  | 'not_ready'

export interface WelcomeDeliveryResult {
  delivered: number
  total: number
  reason: WelcomeDeliveryReason
  /** 'wait' : prochaine vague possible */
  next_at?: string
  conversations?: string[]
}

export interface AdminWelcomeMessage {
  body: string | null
  updated_at: string | null
  deliveries: number
  deliveries_d7: number
  last_reminder_at: string | null
}

export interface AdminWelcomeDeliveryRecent {
  created_at: string
  man_id: string
  man_name: string
  woman_id: string
  woman_name: string
  called: boolean
  answered: boolean
  replied: boolean
}

export interface AdminWelcomeMessageStats {
  settings: {
    enabled: boolean
    max_per_man: number
    wave_minutes: number
    new_man_days: number
    reminder_enabled: boolean
    reminder_interval_days: number
    since: string | null
  }
  women_with_message: number
  verified_women: number
  verified_women_with_message: number
  verified_women_without_bio: number
  deliveries: number
  deliveries_d7: number
  men_reached: number
  called: number
  answered: number
  replied: number
  reminders_sent: number
  reminders_d7: number
  recent: AdminWelcomeDeliveryRecent[]
}
