-- ==============================================================================
-- KAREA - DEMANDES DE RETRAIT DES FEMMES (Mobile Money, Binance, ePay Wallet)
-- Fichier : supabase/sql/retraits_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Table « withdrawals » : une ligne par demande de retrait
--     (mode, informations de paiement, tokens, montant, statut « pending / paid / rejected »).
--  2. request_withdrawal(...) : la femme envoie sa demande depuis la page Retrait.
--       - Réservé aux femmes, compte non suspendu ni banni.
--       - Tokens demandés : nombre entier, au plus son solde de gains, au moins le
--         « Minimum pour un retrait » d'Admin › Réglages (withdrawal_min_tokens) s'il est défini.
--       - Les tokens demandés sont retirés de son solde de gains dès la demande
--         (ils lui sont rendus si la demande est refusée).
--       - Montant enregistré au taux de retrait du moment (app_config.withdrawal_rate_usd),
--         en dollars et dans la monnaie locale (country_currencies), arrondi vers le bas,
--         exactement comme l'« Équivalent estimé » déjà affiché sur la page.
--  3. Admin › Retraits : admin_list_withdrawals (liste + compteurs) et
--     admin_process_withdrawal (« payée » ou « refusée »). Un refus rend les tokens.
--     Chaque décision est notée dans le journal admin (admin_logs).
--
-- Rien ne change pour les prix, le taux de retrait, les achats ni la facturation des appels.
-- Script idempotent : peut être ré-exécuté sans risque (les demandes existantes sont conservées).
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
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'earned_tokens'), ('profiles', 'country'),
        ('profiles', 'first_name'), ('profiles', 'account_status'), ('profiles', 'updated_at'),
        ('app_config', 'key'), ('app_config', 'value'),
        ('country_currencies', 'country_code'), ('country_currencies', 'currency_code'),
        ('country_currencies', 'usd_rate'), ('country_currencies', 'rounding_step'),
        ('admin_logs', 'action')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_admin()', 'public.is_account_restricted(uuid)', 'public._config_numeric(text)',
                      'public._admin_log(text,uuid,text,jsonb)', 'public._account_label(uuid)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Les scripts admin (étapes 1 à 3) doivent être appliqués avant. Rien n''a été modifié.', v_missing;
    END IF;

    -- Une ancienne table « withdrawals » d'une autre forme serait un conflit : on s'arrête
    IF to_regclass('public.withdrawals') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'withdrawals' AND column_name = 'details'
    ) THEN
        RAISE EXCEPTION 'Arrêt : une table public.withdrawals existe déjà avec une autre structure. Rien n''a été modifié.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. TABLE DES DEMANDES DE RETRAIT
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.withdrawals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Compte supprimé plus tard : la demande reste dans l'historique des paiements
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    method TEXT NOT NULL CHECK (method IN ('mobile_money', 'binance', 'epay')),
    -- Mobile Money : country, network, full_name, phone ; Binance / ePay : account (ID ou e-mail)
    details JSONB NOT NULL,
    tokens INTEGER NOT NULL CHECK (tokens > 0),
    -- Taux de retrait (dollars par token) au moment de la demande
    rate_usd NUMERIC(14, 8) NOT NULL CHECK (rate_usd > 0),
    -- Montant en dollars US (tokens × taux, arrondi vers le bas au centime)
    amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
    -- Équivalent en monnaie locale (pays Mobile Money, sinon pays du profil), si la devise est configurée
    currency_code TEXT,
    local_amount NUMERIC(18, 2),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
    -- Message de l'équipe, visible par la membre (raison du refus, référence du paiement…)
    note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    processed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_status_created ON public.withdrawals (status, created_at);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user_created ON public.withdrawals (user_id, created_at DESC);

-- Lecture : chaque membre voit seulement ses demandes. Aucune écriture directe :
-- tout passe par les fonctions ci-dessous.
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Retraits : lecture de mes demandes" ON public.withdrawals;
CREATE POLICY "Retraits : lecture de mes demandes"
ON public.withdrawals FOR SELECT TO authenticated
USING (user_id = auth.uid());

REVOKE ALL ON public.withdrawals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.withdrawals TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. DEMANDE DE RETRAIT (page Retrait, côté femme)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_withdrawal(p_method TEXT, p_details JSONB, p_tokens INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_available BIGINT;
    v_min NUMERIC := COALESCE(public._config_numeric('withdrawal_min_tokens'), 0);
    v_rate NUMERIC := public._config_numeric('withdrawal_rate_usd');
    v_details JSONB;
    v_country TEXT;
    v_network TEXT;
    v_name TEXT;
    v_phone TEXT;
    v_account TEXT;
    v_currency public.country_currencies;
    v_local NUMERIC;
    v_amount NUMERIC;
    v_row public.withdrawals;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF v_profile.id IS NULL OR v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_WOMEN_ONLY';
    END IF;
    IF public.is_account_restricted(v_uid) THEN
        RAISE EXCEPTION 'KAREA_ACCOUNT_RESTRICTED';
    END IF;
    IF v_rate IS NULL OR v_rate <= 0 THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_UNAVAILABLE';
    END IF;

    -- Nombre de tokens
    v_available := floor(COALESCE(v_profile.earned_tokens, 0))::BIGINT;
    IF p_tokens IS NULL OR p_tokens <= 0 THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_AMOUNT';
    END IF;
    IF v_min > 0 AND p_tokens < v_min THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_BELOW_MIN' USING DETAIL = trunc(v_min)::TEXT;
    END IF;
    IF p_tokens > v_available THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_INSUFFICIENT' USING DETAIL = v_available::TEXT;
    END IF;

    -- Informations de paiement, nettoyées et vérifiées
    IF p_method = 'mobile_money' THEN
        v_country := upper(btrim(COALESCE(p_details->>'country', '')));
        v_network := btrim(regexp_replace(COALESCE(p_details->>'network', ''), '\s+', ' ', 'g'));
        v_name := btrim(regexp_replace(COALESCE(p_details->>'full_name', ''), '\s+', ' ', 'g'));
        v_phone := regexp_replace(COALESCE(p_details->>'phone', ''), '[\s().-]', '', 'g');
        IF v_country !~ '^[A-Z]{2}$' THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_DETAILS' USING DETAIL = 'country';
        END IF;
        IF char_length(v_network) NOT BETWEEN 2 AND 40 THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_DETAILS' USING DETAIL = 'network';
        END IF;
        IF char_length(v_name) NOT BETWEEN 3 AND 80 THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_DETAILS' USING DETAIL = 'full_name';
        END IF;
        IF v_phone !~ '^\+?[0-9]{6,15}$' THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_DETAILS' USING DETAIL = 'phone';
        END IF;
        v_details := jsonb_build_object('country', v_country, 'network', v_network, 'full_name', v_name, 'phone', v_phone);
    ELSIF p_method IN ('binance', 'epay') THEN
        v_account := btrim(COALESCE(p_details->>'account', ''));
        -- Identifiant (chiffres, lettres, . _ -) ou adresse e-mail
        IF char_length(v_account) NOT BETWEEN 3 AND 100
           OR NOT (v_account ~ '^[A-Za-z0-9._-]+$' OR v_account ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
            RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_DETAILS' USING DETAIL = 'account';
        END IF;
        v_details := jsonb_build_object('account', v_account);
        v_country := upper(btrim(COALESCE(v_profile.country, '')));
    ELSE
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_INVALID_METHOD';
    END IF;

    -- Montant : même calcul que l'« Équivalent estimé » de la page (arrondi vers le bas)
    v_amount := floor(p_tokens * v_rate * 100) / 100;
    SELECT * INTO v_currency FROM public.country_currencies WHERE upper(country_code) = v_country LIMIT 1;
    IF v_currency.country_code IS NOT NULL AND COALESCE(v_currency.usd_rate, 0) > 0 THEN
        v_local := p_tokens * v_rate * v_currency.usd_rate;
        IF COALESCE(v_currency.rounding_step, 0) > 0 THEN
            v_local := floor(v_local / v_currency.rounding_step) * v_currency.rounding_step;
        ELSE
            v_local := floor(v_local * 100) / 100;
        END IF;
    END IF;

    -- Les tokens demandés quittent le solde de gains dès la demande
    -- (drapeau du trigger de protection des soldes, comme admin_adjust_credits)
    PERFORM set_config('karea.internal_billing', 'true', true);
    UPDATE public.profiles SET earned_tokens = earned_tokens - p_tokens, updated_at = NOW() WHERE id = v_uid;
    PERFORM set_config('karea.internal_billing', 'false', true);

    INSERT INTO public.withdrawals (user_id, method, details, tokens, rate_usd, amount, currency_code, local_amount)
    VALUES (v_uid, p_method, v_details, p_tokens, v_rate, v_amount,
            CASE WHEN v_local IS NULL THEN NULL ELSE v_currency.currency_code END, v_local)
    RETURNING * INTO v_row;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'status', v_row.status,
        'tokens', v_row.tokens,
        'amount', v_row.amount,
        'currency_code', v_row.currency_code,
        'local_amount', v_row.local_amount,
        'earned_tokens', COALESCE(v_profile.earned_tokens, 0) - p_tokens
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. ADMIN › RETRAITS : LISTE
-- ------------------------------------------------------------------------------
-- p_status : 'pending' (les plus anciennes d'abord, à payer dans l'ordre), 'paid', 'rejected' ou 'all'
CREATE OR REPLACE FUNCTION public.admin_list_withdrawals(p_status TEXT DEFAULT 'pending', p_limit INTEGER DEFAULT 200)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT := COALESCE(p_status, 'pending');
    v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
    v_counts JSONB;
    v_items JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_status NOT IN ('pending', 'paid', 'rejected', 'all') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE status = 'pending'),
        'paid', count(*) FILTER (WHERE status = 'paid'),
        'rejected', count(*) FILTER (WHERE status = 'rejected'),
        'pending_amount', COALESCE(sum(amount) FILTER (WHERE status = 'pending'), 0)
    ) INTO v_counts
    FROM public.withdrawals;

    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.sort_key), '[]'::JSONB) INTO v_items
    FROM (
        SELECT
            w.id, w.user_id, w.method, w.details, w.tokens, w.rate_usd, w.amount, w.currency_code, w.local_amount,
            w.status, w.note, w.created_at, w.processed_at,
            p.first_name, p.avatar_url, p.country AS profile_country,
            floor(COALESCE(p.earned_tokens, 0))::BIGINT AS earned_tokens_now,
            public._account_label(w.user_id) AS member_label,
            public._account_label(w.processed_by) AS processed_by_label,
            row_number() OVER (ORDER BY
                CASE WHEN v_status = 'pending' THEN w.created_at END ASC,
                w.created_at DESC) AS sort_key
        FROM public.withdrawals w
        LEFT JOIN public.profiles p ON p.id = w.user_id
        WHERE v_status = 'all' OR w.status = v_status
        ORDER BY sort_key
        LIMIT v_limit
    ) x;

    RETURN jsonb_build_object('counts', v_counts, 'items', v_items);
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. ADMIN › RETRAITS : MARQUER « PAYÉE » OU « REFUSÉE »
-- ------------------------------------------------------------------------------
-- p_action : 'paid' (payée à la main par l'équipe) ou 'rejected' (refusée : les tokens sont rendus).
-- p_note : message visible par la membre (obligatoire pour un refus).
CREATE OR REPLACE FUNCTION public.admin_process_withdrawal(p_withdrawal_id UUID, p_action TEXT, p_note TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.withdrawals;
    v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
    v_refunded BOOLEAN := false;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF p_action NOT IN ('paid', 'rejected') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    IF p_action = 'rejected' AND v_note IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
        RAISE EXCEPTION 'KAREA_NOTE_TOO_LONG';
    END IF;

    SELECT * INTO v_row FROM public.withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
    IF v_row.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_NOT_FOUND';
    END IF;
    IF v_row.status <> 'pending' THEN
        RAISE EXCEPTION 'KAREA_WITHDRAWAL_ALREADY_PROCESSED' USING DETAIL = v_row.status;
    END IF;

    -- Refus : les tokens reviennent dans le solde de gains (si le compte existe encore)
    IF p_action = 'rejected' AND v_row.user_id IS NOT NULL THEN
        PERFORM set_config('karea.internal_billing', 'true', true);
        UPDATE public.profiles SET earned_tokens = earned_tokens + v_row.tokens, updated_at = NOW() WHERE id = v_row.user_id;
        v_refunded := FOUND;
        PERFORM set_config('karea.internal_billing', 'false', true);
    END IF;

    UPDATE public.withdrawals
    SET status = p_action, note = v_note, processed_at = NOW(), processed_by = auth.uid()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    PERFORM public._admin_log(
        CASE WHEN p_action = 'paid' THEN 'withdrawal_paid' ELSE 'withdrawal_rejected' END,
        v_row.user_id, v_note,
        jsonb_build_object('withdrawal_id', v_row.id, 'method', v_row.method, 'tokens', v_row.tokens,
                           'amount_usd', v_row.amount, 'currency_code', v_row.currency_code,
                           'local_amount', v_row.local_amount, 'tokens_refunded', v_refunded));

    RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status, 'tokens_refunded', v_refunded);
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.request_withdrawal(TEXT, JSONB, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(TEXT, JSONB, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_list_withdrawals(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_withdrawals(TEXT, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_process_withdrawal(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_process_withdrawal(UUID, TEXT, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. CONTRÔLE : tout doit être « true »
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.withdrawals') IS NOT NULL AS table_retraits,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.withdrawals'::regclass) AS lecture_protegee,
    to_regprocedure('public.request_withdrawal(text,jsonb,integer)') IS NOT NULL AS demande_retrait,
    to_regprocedure('public.admin_list_withdrawals(text,integer)') IS NOT NULL AS admin_liste,
    to_regprocedure('public.admin_process_withdrawal(uuid,text,text)') IS NOT NULL AS admin_payee_refusee,
    COALESCE(public._config_numeric('withdrawal_rate_usd'), 0) > 0 AS taux_retrait_defini,
    COALESCE(public._config_numeric('withdrawal_min_tokens'), 0) AS minimum_retrait_tokens,
    (SELECT count(*) FROM public.withdrawals) AS demandes_existantes;
