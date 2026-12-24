-- ==============================================================================
-- KAREA - MINIMUM DE RETRAIT EN DOLLARS + LE BONUS DE BIENVENUE NE SUFFIT PAS SEUL
-- Fichier : supabase/sql/retrait_minimum_dollars.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Le problème : le minimum était réglé en tokens (withdrawal_min_tokens = 1000). Au taux de
-- retrait (withdrawal_rate_usd), 1000 tokens ne valent que quelques dollars, moins que le bonus
-- de bienvenue : une femme pouvait donc retirer son bonus seul (environ 5 $).
--
-- Ce que fait ce script :
--  1. Nouveau réglage « withdrawal_min_usd » = 20 (dollars), modifiable dans Admin › Réglages.
--     Le nombre de tokens correspondant est calculé par la base : arrondi au token supérieur
--     de (minimum en dollars ÷ taux de retrait). Une valeur déjà présente n'est jamais écrasée.
--  2. L'ancien réglage « withdrawal_min_tokens » est supprimé (valeur gardée dans le journal admin) :
--     il n'y a plus qu'un seul minimum, en dollars.
--  3. Déclencheur « trg_withdrawal_minimum_guard » sur la table withdrawals : toute nouvelle demande
--     est refusée par le serveur si :
--       - elle vaut moins que le minimum (KAREA_WITHDRAWAL_BELOW_MIN) ;
--       - la femme a reçu le bonus de bienvenue et que ses vrais gains ne suffisent pas
--         (KAREA_WITHDRAWAL_NEEDS_REAL_EARNINGS). Vrais gains = sa part des appels (directs et Hasard)
--         et des cadeaux reçus, depuis toujours : les mêmes transactions que les niveaux. Les bonus de
--         tâches et de parrainage n'en font pas partie. Règle : vrais gains + bonus de bienvenue
--         ≥ minimum, avec au moins 1 token de vrais gains. Exemple : 5 $ de bonus + 15 $ d'appels.
--     La fonction request_withdrawal (déjà en production) n'est PAS modifiée : le déclencheur
--     annule toute la demande, le solde n'est donc jamais touché quand elle est refusée.
--  4. get_my_withdrawal_status() : ce que la page Retrait affiche (minimum en dollars, progression,
--     ce qui manque), calculé par la base. get_withdrawal_minimum() : le minimum, pour la page Crédits
--     et les pages légales.
--
-- Rien ne change pour les prix, le taux de retrait, le bonus de bienvenue, les achats ni la facturation
-- des appels. Les demandes déjà faites ne sont ni modifiées ni supprimées (le contrôle final liste
-- celles qui sont en attente sous le nouveau minimum).
-- Script idempotent : peut être ré-exécuté sans risque.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'earned_tokens'), ('profiles', 'first_name'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description'),
        ('withdrawals', 'user_id'), ('withdrawals', 'tokens'), ('withdrawals', 'rate_usd'),
        ('withdrawals', 'amount'), ('withdrawals', 'status'), ('withdrawals', 'created_at'),
        ('transactions', 'payee_id'), ('transactions', 'payer_id'), ('transactions', 'payee_earnings'),
        ('transactions', 'type'),
        ('welcome_bonuses', 'user_id'), ('welcome_bonuses', 'status'), ('welcome_bonuses', 'tokens'),
        ('admin_logs', 'action'), ('admin_logs', 'details')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Les scripts des retraits et du bonus de bienvenue doivent être appliqués avant. Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public._config_numeric(text)', 'public.is_account_restricted(uuid)',
                      'public.request_withdrawal(text,jsonb,integer)', 'public._account_label(uuid)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    IF COALESCE(public._config_numeric('withdrawal_rate_usd'), 0) <= 0 THEN
        RAISE EXCEPTION 'Arrêt : le taux de retrait (withdrawal_rate_usd) est absent ou nul. Rien n''a été modifié.';
    END IF;
END $$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGE : MINIMUM DE RETRAIT EN DOLLARS (une valeur déjà présente n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES ('withdrawal_min_usd', '20'::JSONB,
        'Minimum pour une demande de retrait, en dollars. Le nombre de tokens est calculé par la base au taux de retrait (withdrawal_rate_usd). 0 = pas de minimum.')
ON CONFLICT (key) DO NOTHING;

-- Valeur contrôlée par la base, quel que soit le chemin (Réglages, SQL Editor…)
CREATE OR REPLACE FUNCTION public.validate_withdrawal_min_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
BEGIN
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : un nombre de dollars.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;
    IF v_num < 0 OR v_num > 10000 OR v_num <> round(v_num, 2) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Montant en dollars, de 0 à 10000, au centime près.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_withdrawal_min_config ON public.app_config;
CREATE TRIGGER trg_validate_withdrawal_min_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key = 'withdrawal_min_usd')
EXECUTE FUNCTION public.validate_withdrawal_min_config();

-- ------------------------------------------------------------------------------
-- 2. ANCIEN MINIMUM EN TOKENS : SUPPRIMÉ (valeur gardée dans le journal admin)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_old JSONB;
BEGIN
    DELETE FROM public.app_config WHERE key = 'withdrawal_min_tokens' RETURNING value INTO v_old;
    IF FOUND THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'update_setting', NULL, NULL,
                'Minimum de retrait désormais en dollars (withdrawal_min_usd) : suppression de l''ancien minimum en tokens',
                jsonb_build_object('key', 'withdrawal_min_tokens', 'before', v_old, 'after', NULL));
        RAISE NOTICE 'Ancien minimum en tokens supprimé (valeur : %).', v_old;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. CALCULS COMMUNS (lus par le déclencheur et par la page Retrait)
-- ------------------------------------------------------------------------------
-- Minimum en tokens pour un taux donné : arrondi au token supérieur (le montant payé, arrondi
-- vers le bas au centime, atteint donc toujours le minimum en dollars). 0 = pas de minimum.
CREATE OR REPLACE FUNCTION public._withdrawal_min_tokens(p_rate NUMERIC)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_rate IS NULL OR p_rate <= 0 THEN 0
        ELSE ceil(GREATEST(COALESCE(public._config_numeric('withdrawal_min_usd'), 0), 0) / p_rate)::BIGINT
    END;
$$;

-- Vrais gains d'une femme depuis toujours : sa part des appels (directs et Hasard) et des cadeaux
-- reçus. Mêmes transactions que les niveaux (_female_week_credits), sans limite de dates.
CREATE OR REPLACE FUNCTION public._female_lifetime_real_credits(p_user UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(FLOOR(SUM(t.payee_earnings)), 0)::BIGINT
    FROM public.transactions t
    WHERE t.payee_id = p_user
      AND t.payer_id <> p_user
      AND t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final',
                     'hasard_intro', 'hasard_minute', 'gift', 'gift_received');
$$;

-- Crédits du bonus de bienvenue versés à la femme (0 si elle ne l'a pas reçu)
CREATE OR REPLACE FUNCTION public._withdrawal_welcome_bonus_tokens(p_user UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT GREATEST(COALESCE(b.tokens, 0), 0) FROM public.welcome_bonuses b
                     WHERE b.user_id = p_user AND b.status = 'granted'), 0)::BIGINT;
$$;

-- Vrais gains nécessaires : avec le bonus de bienvenue, minimum − bonus (au moins 1 token) ;
-- sans bonus, 0 (le minimum suffit).
CREATE OR REPLACE FUNCTION public._withdrawal_real_required(p_min_tokens BIGINT, p_bonus_tokens BIGINT)
RETURNS BIGINT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT CASE WHEN COALESCE(p_bonus_tokens, 0) > 0
                THEN GREATEST(COALESCE(p_min_tokens, 0) - p_bonus_tokens, 1)
                ELSE 0 END;
$$;

-- ------------------------------------------------------------------------------
-- 4. CONTRÔLE DE CHAQUE NOUVELLE DEMANDE (côté serveur, quel que soit l'écran)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._withdrawal_minimum_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_min_tokens BIGINT := public._withdrawal_min_tokens(NEW.rate_usd);
    v_bonus BIGINT;
    v_required BIGINT;
    v_real BIGINT;
BEGIN
    IF v_min_tokens > 0 AND NEW.tokens < v_min_tokens THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_BELOW_MIN' USING DETAIL = v_min_tokens::TEXT;
    END IF;

    -- Le bonus de bienvenue compte pour atteindre le minimum, mais jamais seul
    v_bonus := public._withdrawal_welcome_bonus_tokens(NEW.user_id);
    v_required := public._withdrawal_real_required(v_min_tokens, v_bonus);
    IF v_required > 0 THEN
        v_real := public._female_lifetime_real_credits(NEW.user_id);
        IF v_real < v_required THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_NEEDS_REAL_EARNINGS' USING DETAIL = (v_required - v_real)::TEXT;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_withdrawal_minimum_guard ON public.withdrawals;
CREATE TRIGGER trg_withdrawal_minimum_guard
BEFORE INSERT ON public.withdrawals
FOR EACH ROW
EXECUTE FUNCTION public._withdrawal_minimum_guard();

-- ------------------------------------------------------------------------------
-- 5. CE QUE LES PAGES AFFICHENT (aucun calcul dans le navigateur)
-- ------------------------------------------------------------------------------
-- Minimum de retrait (page Crédits, pages légales)
CREATE OR REPLACE FUNCTION public.get_withdrawal_minimum()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rate NUMERIC := public._config_numeric('withdrawal_rate_usd');
BEGIN
    IF v_rate IS NULL OR v_rate <= 0 THEN
        RETURN jsonb_build_object('available', false);
    END IF;
    RETURN jsonb_build_object(
        'available', true,
        'min_usd', GREATEST(COALESCE(public._config_numeric('withdrawal_min_usd'), 0), 0),
        'min_tokens', public._withdrawal_min_tokens(v_rate)
    );
END;
$$;

-- Page Retrait de la femme connectée : minimum, progression vers le minimum, ce qui manque
CREATE OR REPLACE FUNCTION public.get_my_withdrawal_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_rate NUMERIC := public._config_numeric('withdrawal_rate_usd');
    v_min_usd NUMERIC := GREATEST(COALESCE(public._config_numeric('withdrawal_min_usd'), 0), 0);
    v_min_tokens BIGINT;
    v_floor BIGINT;
    v_balance BIGINT;
    v_bonus BIGINT;
    v_real BIGINT;
    v_required BIGINT;
    v_missing BIGINT;
    v_progress_usd NUMERIC;
    v_missing_usd NUMERIC;
    v_restricted BOOLEAN;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
    IF v_profile.id IS NULL OR v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_WOMEN_ONLY';
    END IF;
    IF v_rate IS NULL OR v_rate <= 0 THEN
        RETURN jsonb_build_object('available', false, 'can_withdraw', false);
    END IF;

    v_restricted := public.is_account_restricted(v_uid);
    v_min_tokens := public._withdrawal_min_tokens(v_rate);
    -- Au moins 1 token pour une demande, même sans minimum
    v_floor := GREATEST(v_min_tokens, 1);
    v_balance := floor(GREATEST(COALESCE(v_profile.earned_tokens, 0), 0))::BIGINT;
    v_bonus := public._withdrawal_welcome_bonus_tokens(v_uid);
    v_real := public._female_lifetime_real_credits(v_uid);
    v_required := public._withdrawal_real_required(v_min_tokens, v_bonus);
    -- Ce qui manque : de quoi atteindre le minimum ET (avec le bonus) les vrais gains nécessaires.
    -- Un gain d'appel ou de cadeau fait avancer les deux à la fois.
    v_missing := GREATEST(v_floor - v_balance, v_required - v_real, 0);

    -- Montants arrondis vers le bas au centime ; « ce qui manque » complète toujours jusqu'au minimum
    IF v_min_usd > 0 THEN
        v_progress_usd := LEAST(floor((v_min_tokens - LEAST(v_missing, v_min_tokens)) * v_rate * 100) / 100, v_min_usd);
        v_missing_usd := CASE WHEN v_missing = 0 THEN 0 ELSE GREATEST(v_min_usd - v_progress_usd, 0.01) END;
    ELSE
        v_progress_usd := 0;
        v_missing_usd := CASE WHEN v_missing = 0 THEN 0 ELSE ceil(v_missing * v_rate * 100) / 100 END;
    END IF;

    RETURN jsonb_build_object(
        'available', true,
        'restricted', v_restricted,
        'can_withdraw', NOT v_restricted AND v_missing = 0,
        'min_usd', v_min_usd,
        'min_tokens', v_min_tokens,
        'request_min_tokens', v_floor,
        'balance_tokens', v_balance,
        'progress_usd', v_progress_usd,
        'progress_percent', floor((v_floor - LEAST(v_missing, v_floor)) * 100.0 / v_floor)::INTEGER,
        'missing_tokens', v_missing,
        'missing_usd', v_missing_usd,
        'below_minimum', v_balance < v_floor,
        'has_welcome_bonus', v_bonus > 0,
        'needs_real_earnings', v_real < v_required,
        'real_required_usd', round(v_required * v_rate, 2),
        'real_usd', floor(v_real * v_rate * 100) / 100
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. DROITS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.validate_withdrawal_min_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._withdrawal_min_tokens(NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_lifetime_real_credits(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._withdrawal_welcome_bonus_tokens(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._withdrawal_real_required(BIGINT, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._withdrawal_minimum_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_withdrawal_minimum() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_withdrawal_minimum() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_withdrawal_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_withdrawal_status() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 7. CONTRÔLE : tout doit être « true » ; lisez aussi les nombres et la dernière colonne
-- ------------------------------------------------------------------------------
SELECT
    public._config_numeric('withdrawal_min_usd') AS minimum_en_dollars,
    public._withdrawal_min_tokens(public._config_numeric('withdrawal_rate_usd')) AS minimum_en_tokens,
    public._config_numeric('withdrawal_rate_usd') AS taux_retrait,
    NOT EXISTS (SELECT 1 FROM public.app_config WHERE key = 'withdrawal_min_tokens') AS ancien_minimum_supprime,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_withdrawal_minimum_guard'
            AND tgrelid = 'public.withdrawals'::regclass AND tgenabled <> 'D') AS controle_des_demandes,
    has_function_privilege('authenticated', 'public.get_my_withdrawal_status()', 'EXECUTE') AS page_retrait_peut_lire,
    NOT has_function_privilege('anon', 'public.get_my_withdrawal_status()', 'EXECUTE') AS fermee_sans_compte,
    (SELECT count(*) FROM public.withdrawals WHERE status = 'pending') AS demandes_en_attente,
    COALESCE((
        SELECT string_agg(
            left(w.id::TEXT, 8) || ' · ' || COALESCE(public._account_label(w.user_id), 'compte supprimé') || ' · '
                || w.amount::TEXT || ' $ · ' || to_char(w.created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI'),
            ' | ' ORDER BY w.created_at)
        FROM public.withdrawals w
        WHERE w.status = 'pending'
          AND w.tokens < public._withdrawal_min_tokens(w.rate_usd)
    ), 'aucune') AS en_attente_sous_le_minimum;
