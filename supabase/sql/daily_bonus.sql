-- ==============================================================================
-- KAREA - MIGRATION : BONUS QUOTIDIEN (DAILY BONUS)
-- Fichier : supabase/sql/daily_bonus.sql
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- ÉTAPE 1 — CLÉS DE CONFIGURATION DANS app_config
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES 
    ('daily_bonus_enabled', 'true'::jsonb, 'Activation du bonus quotidien (hommes)'),
    ('daily_bonus_amount_normal', '2'::jsonb, 'Montant standard du bonus quotidien en tokens'),
    ('daily_bonus_amount_streak', '3'::jsonb, 'Montant du bonus avec série consécutive en tokens'),
    ('daily_bonus_streak_days', '3'::jsonb, 'Nombre de jours consécutifs pour atteindre le palier supérieur')
ON CONFLICT (key) DO UPDATE SET
    value = EXCLUDED.value,
    description = EXCLUDED.description,
    updated_at = NOW();

-- ------------------------------------------------------------------------------
-- ÉTAPE 2 — EXTENSION DU TYPE DE TRANSACTION
-- ------------------------------------------------------------------------------
-- Assouplissement du type dans transactions pour autoriser 'daily_bonus'
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check 
    CHECK (type IN ('call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final', 'gift', 'unlock', 'daily_bonus'));

-- ------------------------------------------------------------------------------
-- ÉTAPE 3 — TABLE D'HISTORIQUE DES RÉCLAMATIONS (daily_bonus_claims)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_bonus_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    claim_date DATE NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    streak_day INTEGER NOT NULL CHECK (streak_day >= 1),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_daily_bonus_user_date UNIQUE (user_id, claim_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_bonus_claims_user_date 
    ON public.daily_bonus_claims(user_id, claim_date DESC);

-- Activation de la Row Level Security (RLS)
ALTER TABLE public.daily_bonus_claims ENABLE ROW LEVEL SECURITY;

-- Les utilisateurs peuvent uniquement lire leurs propres réclamations
DROP POLICY IF EXISTS "Lecture de ses propres bonus" ON public.daily_bonus_claims;
CREATE POLICY "Lecture de ses propres bonus"
ON public.daily_bonus_claims FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- Aucune politique d'INSERT/UPDATE/DELETE directe depuis le client (uniquement via RPC)

-- ------------------------------------------------------------------------------
-- ÉTAPE 4 — FONCTION DE CONSULTATION DU STATUT (get_daily_bonus_status)
-- Permet à l'interface de savoir si le bonus est réclamable, la série et les montants
-- en se basant strictement sur le fuseau horaire Africa/Kinshasa
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_daily_bonus_status()
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_gender TEXT;
    v_today DATE;
    v_yesterday DATE;
    v_enabled BOOLEAN;
    v_amount_normal INTEGER;
    v_amount_streak INTEGER;
    v_streak_target INTEGER;
    v_claimed_today BOOLEAN := FALSE;
    v_last_claim RECORD;
    v_current_streak INTEGER := 0;
    v_next_streak INTEGER := 1;
    v_next_amount INTEGER := 2;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Non authentifié');
    END IF;

    -- Vérifier le profil et le genre
    SELECT gender INTO v_gender FROM public.profiles WHERE id = v_user_id;
    IF v_gender IS NULL OR v_gender <> 'male' THEN
        RETURN jsonb_build_object(
            'success', false, 
            'error', 'Le bonus quotidien est réservé aux comptes masculins',
            'is_eligible', false
        );
    END IF;

    -- Date du jour à Kinshasa
    v_today := (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
    v_yesterday := v_today - 1;

    -- Récupération de la configuration
    SELECT COALESCE((value#>>'{}')::BOOLEAN, TRUE) INTO v_enabled 
    FROM public.app_config WHERE key = 'daily_bonus_enabled';
    
    SELECT COALESCE((value#>>'{}')::INTEGER, 2) INTO v_amount_normal 
    FROM public.app_config WHERE key = 'daily_bonus_amount_normal';
    
    SELECT COALESCE((value#>>'{}')::INTEGER, 3) INTO v_amount_streak 
    FROM public.app_config WHERE key = 'daily_bonus_amount_streak';
    
    SELECT COALESCE((value#>>'{}')::INTEGER, 3) INTO v_streak_target 
    FROM public.app_config WHERE key = 'daily_bonus_streak_days';

    -- Récupération de la dernière réclamation
    SELECT claim_date, streak_day, amount INTO v_last_claim
    FROM public.daily_bonus_claims
    WHERE user_id = v_user_id
    ORDER BY claim_date DESC
    LIMIT 1;

    IF v_last_claim.claim_date IS NOT NULL THEN
        IF v_last_claim.claim_date = v_today THEN
            -- Déjà pris aujourd'hui
            v_claimed_today := TRUE;
            v_current_streak := v_last_claim.streak_day;
            v_next_streak := v_current_streak + 1;
        ELSIF v_last_claim.claim_date = v_yesterday THEN
            -- Pas encore pris aujourd'hui, série continue depuis hier
            v_claimed_today := FALSE;
            v_current_streak := v_last_claim.streak_day;
            v_next_streak := v_current_streak + 1;
        ELSE
            -- Série interrompue
            v_claimed_today := FALSE;
            v_current_streak := 0;
            v_next_streak := 1;
        END IF;
    ELSE
        -- Première fois
        v_claimed_today := FALSE;
        v_current_streak := 0;
        v_next_streak := 1;
    END IF;

    -- Calcul du montant de la prochaine réclamation
    IF v_next_streak >= v_streak_target THEN
        v_next_amount := v_amount_streak;
    ELSE
        v_next_amount := v_amount_normal;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'is_eligible', true,
        'enabled', COALESCE(v_enabled, true),
        'today', v_today,
        'claimed_today', v_claimed_today,
        'current_streak', v_current_streak,
        'next_streak', v_next_streak,
        'next_amount', v_next_amount,
        'amount_normal', v_amount_normal,
        'amount_streak', v_amount_streak,
        'streak_target', v_streak_target
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Permissions pour le statut
REVOKE ALL ON FUNCTION public.get_daily_bonus_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_bonus_status() TO authenticated;

-- ------------------------------------------------------------------------------
-- ÉTAPE 5 — FONCTION DE RÉCLAMATION DU BONUS (claim_daily_bonus)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_daily_bonus()
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_gender TEXT;
    v_enabled BOOLEAN;
    v_amount_normal INTEGER;
    v_amount_streak INTEGER;
    v_streak_target INTEGER;
    v_today DATE;
    v_yesterday DATE;
    v_last_streak INTEGER;
    v_new_streak INTEGER := 1;
    v_bonus_amount INTEGER := 2;
    v_new_balance NUMERIC;
BEGIN
    -- 1. Identification sécurisée
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Non authentifié');
    END IF;

    -- 2. Vérification que le compte est bien un homme
    SELECT gender INTO v_gender FROM public.profiles WHERE id = v_user_id;
    IF v_gender IS NULL OR v_gender <> 'male' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Le bonus quotidien est réservé aux comptes masculins');
    END IF;

    -- 3. Vérification de l'activation du bonus dans app_config
    SELECT COALESCE((value#>>'{}')::BOOLEAN, TRUE) INTO v_enabled 
    FROM public.app_config WHERE key = 'daily_bonus_enabled';
    
    IF v_enabled IS NOT TRUE THEN
        RETURN jsonb_build_object('success', false, 'error', 'Le bonus quotidien est temporairement désactivé');
    END IF;

    -- 4. Lecture des règles depuis app_config (JAMAIS en dur)
    SELECT COALESCE((value#>>'{}')::INTEGER, 2) INTO v_amount_normal 
    FROM public.app_config WHERE key = 'daily_bonus_amount_normal';
    
    SELECT COALESCE((value#>>'{}')::INTEGER, 3) INTO v_amount_streak 
    FROM public.app_config WHERE key = 'daily_bonus_amount_streak';
    
    SELECT COALESCE((value#>>'{}')::INTEGER, 3) INTO v_streak_target 
    FROM public.app_config WHERE key = 'daily_bonus_streak_days';

    -- 5. Calcul de la date du jour selon le fuseau horaire Africa/Kinshasa
    v_today := (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
    v_yesterday := v_today - 1;

    -- 6. Vérification si déjà réclamé aujourd'hui
    IF EXISTS (
        SELECT 1 FROM public.daily_bonus_claims 
        WHERE user_id = v_user_id AND claim_date = v_today
    ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Vous avez déjà récupéré votre bonus aujourd''hui. Revenez demain !');
    END IF;

    -- 7. Calcul de la série consécutive côté serveur
    SELECT streak_day INTO v_last_streak
    FROM public.daily_bonus_claims
    WHERE user_id = v_user_id AND claim_date = v_yesterday;

    IF v_last_streak IS NOT NULL THEN
        v_new_streak := v_last_streak + 1;
    ELSE
        v_new_streak := 1;
    END IF;

    -- 8. Calcul du montant selon la série
    IF v_new_streak >= v_streak_target THEN
        v_bonus_amount := v_amount_streak;
    ELSE
        v_bonus_amount := v_amount_normal;
    END IF;

    -- 9. Enregistrement de la réclamation (protection UNIQUE contre doublons)
    INSERT INTO public.daily_bonus_claims (user_id, claim_date, amount, streak_day)
    VALUES (v_user_id, v_today, v_bonus_amount, v_new_streak);

    -- 10. Crédit du solde de tokens (token_balance UNIQUEMENT, JAMAIS earned_tokens)
    -- Activation du drapeau interne pour passer le trigger de protection
    PERFORM set_config('karea.internal_billing', 'true', true);

    UPDATE public.profiles
    SET token_balance = COALESCE(token_balance, 0) + v_bonus_amount,
        updated_at = NOW()
    WHERE id = v_user_id
    RETURNING token_balance INTO v_new_balance;

    -- 11. Enregistrement de la transaction comptable
    INSERT INTO public.transactions (
        payer_id,
        payee_id,
        amount,
        payee_earnings,
        platform_fee,
        type,
        seconds_billed
    ) VALUES (
        v_user_id,
        v_user_id,
        v_bonus_amount,
        0,
        0,
        'daily_bonus',
        0
    );

    -- 12. Réponse détaillée au client
    RETURN jsonb_build_object(
        'success', true,
        'amount', v_bonus_amount,
        'streak_day', v_new_streak,
        'streak_target', v_streak_target,
        'new_balance', FLOOR(v_new_balance),
        'claim_date', v_today
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- ÉTAPE 6 — PERMISSIONS DE SÉCURITÉ
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.claim_daily_bonus() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_daily_bonus() TO authenticated;
