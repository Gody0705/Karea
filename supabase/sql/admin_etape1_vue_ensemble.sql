-- ==============================================================================
-- KAREA - TABLEAU DE BORD ADMIN - ÉTAPE 1
-- Fichier : supabase/sql/admin_etape1_vue_ensemble.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : migration 20261128120000_admin_dashboard.sql (déjà appliquée).
--
--  1. Rôles des administrateurs : colonne `role` dans admin_users
--     ('admin' = accès complet ; 'moderateur' = prévu pour plus tard, AUCUN droit pour l'instant).
--  2. Taux de retrait des femmes dans app_config : withdrawal_rate_usd = 0.0038 $ par token.
--  3. Argent réellement disponible sur le compte de paiement : saisie manuelle par l'admin,
--     avec historique (table admin_cash_balance + fonction admin_set_cash_balance).
--  4. Vue d'ensemble enrichie (admin_dashboard_stats) : 7 / 30 jours glissants, minutes d'appel,
--     tokens gagnés par les femmes, cadeaux, dette envers les femmes, marge estimée.
--
-- Ce script ne modifie AUCUN calcul de facturation, de tokens ni de cadeaux :
-- il ne fait que LIRE ces données pour les afficher.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.admin_users') IS NULL
       OR to_regclass('public.admin_logs') IS NULL
       OR to_regclass('public.app_config') IS NULL
       OR to_regprocedure('public._admin_log(text, uuid, text, jsonb)') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : appliquez d''abord la migration 20261128120000_admin_dashboard.sql.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÔLES DES ADMINISTRATEURS
-- ------------------------------------------------------------------------------
-- Les comptes déjà présents dans admin_users deviennent automatiquement « admin ».
ALTER TABLE public.admin_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'admin';

ALTER TABLE public.admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check;
ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_role_check
    CHECK (role IN ('admin', 'moderateur'));

COMMENT ON COLUMN public.admin_users.role IS
    'admin : accès complet au tableau de bord. moderateur : prévu pour plus tard, ne donne encore aucun droit.';

-- Seul le rôle « admin » ouvre /admin et les fonctions d'administration.
-- (Toutes les règles RLS et fonctions admin existantes passent par is_admin().)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'admin');
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- La table reste invisible pour les membres : aucune lecture ni écriture directe.
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_users FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. TAUX DE RETRAIT DES FEMMES (en dollars US par token)
-- ------------------------------------------------------------------------------
-- Valeur d'un token pour la femme au moment du retrait. Sert à calculer la dette
-- dans l'admin et le montant estimé affiché sur la page Retrait (converti en monnaie locale).
-- Si la clé existe déjà, sa valeur n'est PAS écrasée.
INSERT INTO public.app_config (key, value, description)
VALUES (
    'withdrawal_rate_usd',
    '0.0038'::JSONB,
    'Valeur d''un token pour la femme au retrait, en dollars US (dette envers les femmes, page Retrait)'
)
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. ARGENT RÉELLEMENT DISPONIBLE SUR LE COMPTE DE PAIEMENT (saisie manuelle)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_cash_balance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    amount_usd NUMERIC(14, 2) NOT NULL CHECK (amount_usd >= 0),
    note TEXT CHECK (note IS NULL OR char_length(note) <= 300),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_by_label TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_cash_balance_created_at ON public.admin_cash_balance (created_at DESC);

ALTER TABLE public.admin_cash_balance ENABLE ROW LEVEL SECURITY;

-- Lecture réservée aux admins ; écriture uniquement par la fonction admin_set_cash_balance().
REVOKE ALL ON public.admin_cash_balance FROM anon, authenticated;
GRANT SELECT ON public.admin_cash_balance TO authenticated;

DROP POLICY IF EXISTS "Argent disponible : lecture par les admins" ON public.admin_cash_balance;
CREATE POLICY "Argent disponible : lecture par les admins"
ON public.admin_cash_balance FOR SELECT TO authenticated
USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.admin_set_cash_balance(p_amount_usd NUMERIC, p_note TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
    v_row public.admin_cash_balance%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF p_amount_usd IS NULL OR p_amount_usd < 0 OR p_amount_usd >= 1000000000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_AMOUNT';
    END IF;

    INSERT INTO public.admin_cash_balance (amount_usd, note, created_by, created_by_label)
    VALUES (round(p_amount_usd, 2), left(v_note, 300), auth.uid(), public._account_label(auth.uid()))
    RETURNING * INTO v_row;

    PERFORM public._admin_log('set_cash_balance', NULL, v_row.note,
        jsonb_build_object('amount_usd', v_row.amount_usd));

    RETURN jsonb_build_object(
        'amount_usd', v_row.amount_usd,
        'note', v_row.note,
        'updated_at', v_row.created_at,
        'updated_by', v_row.created_by_label
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_cash_balance(NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_cash_balance(NUMERIC, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. VUE D'ENSEMBLE (remplace la version de la migration 20261128120000)
-- ------------------------------------------------------------------------------
-- Les anciennes clés (week, month, money…) sont conservées pour que la version en ligne
-- du site continue de fonctionner tant que le nouveau code n'est pas déployé.
--   * d7 / d30 : 7 et 30 derniers jours glissants.
--   * Tokens : chaque cadeau crée deux lignes (gift_sent / gift_received) : une seule est comptée ;
--     les crédits/débits manuels des admins (admin_credit / admin_debit) sont exclus.
--   * Dette : total des gains (earned_tokens) de toutes les femmes × withdrawal_rate_usd.
--   * Marge estimée (fourchette) : tokens dépensés par les hommes × prix d'un token selon les packs
--     actifs en USD (du moins cher au plus cher), moins tokens gagnés par les femmes × withdrawal_rate_usd.
CREATE OR REPLACE FUNCTION public.admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today TIMESTAMPTZ := date_trunc('day', NOW());
    v_week TIMESTAMPTZ := date_trunc('week', NOW());
    v_month TIMESTAMPTZ := date_trunc('month', NOW());
    v_d7 TIMESTAMPTZ := NOW() - INTERVAL '7 days';
    v_d30 TIMESTAMPTZ := NOW() - INTERVAL '30 days';
    v_start TIMESTAMPTZ := date_trunc('day', NOW()) - INTERVAL '29 days';
    v_users JSONB;
    v_countries JSONB;
    v_calls JSONB := jsonb_build_object('available', false);
    v_money JSONB := jsonb_build_object('available', false);
    v_tokens JSONB := jsonb_build_object('available', false);
    v_purchases JSONB := jsonb_build_object('available', false);
    v_withdrawals JSONB := jsonb_build_object('available', false);
    v_verifications JSONB;
    v_reports JSONB;
    v_series JSONB;
    v_cash JSONB;
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_has_calls BOOLEAN := to_regclass('public.call_sessions') IS NOT NULL;
    v_has_tx BOOLEAN := to_regclass('public.transactions') IS NOT NULL;
    -- Dette et marge
    v_rate NUMERIC;
    v_female_tokens NUMERIC := 0;
    v_price_min NUMERIC;
    v_price_max NUMERIC;
    v_spent_d30 NUMERIC := 0;
    v_spent_total NUMERIC := 0;
    v_earned_d30 NUMERIC := 0;
    v_earned_total NUMERIC := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    -- Utilisateurs
    SELECT jsonb_build_object(
        'total', count(*),
        'male', count(*) FILTER (WHERE gender = 'male'),
        'female', count(*) FILTER (WHERE gender = 'female'),
        'today', count(*) FILTER (WHERE created_at >= v_today),
        'week', count(*) FILTER (WHERE created_at >= v_week),
        'month', count(*) FILTER (WHERE created_at >= v_month),
        'd7', count(*) FILTER (WHERE created_at >= v_d7),
        'd30', count(*) FILTER (WHERE created_at >= v_d30),
        'online', count(*) FILTER (WHERE status <> 'offline' AND last_seen_at >= NOW() - INTERVAL '60 seconds'),
        'suspended', count(*) FILTER (WHERE account_status = 'suspended' AND (suspended_until IS NULL OR suspended_until > NOW())),
        'banned', count(*) FILTER (WHERE account_status = 'banned')
    ) INTO v_users
    FROM public.profiles;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('country', c, 'count', n) ORDER BY n DESC, c), '[]'::JSONB)
    INTO v_countries
    FROM (
        SELECT COALESCE(NULLIF(upper(btrim(country)), ''), '?') AS c, count(*) AS n
        FROM public.profiles
        GROUP BY 1
        ORDER BY 2 DESC, 1
        LIMIT 12
    ) t;

    -- Appels (un appel compte s'il a vraiment démarré)
    IF v_has_calls THEN
        SELECT jsonb_build_object(
            'available', true,
            'today', count(*) FILTER (WHERE started_at >= v_today),
            'week', count(*) FILTER (WHERE started_at >= v_week),
            'month', count(*) FILTER (WHERE started_at >= v_month),
            'd7', count(*) FILTER (WHERE started_at >= v_d7),
            'd30', count(*) FILTER (WHERE started_at >= v_d30),
            'minutes_today', COALESCE(round(sum(duration_seconds) FILTER (WHERE started_at >= v_today) / 60.0), 0),
            'minutes_d7', COALESCE(round(sum(duration_seconds) FILTER (WHERE started_at >= v_d7) / 60.0), 0),
            'minutes_d30', COALESCE(round(sum(duration_seconds) FILTER (WHERE started_at >= v_d30) / 60.0), 0),
            'attempts_today', count(*) FILTER (WHERE created_at >= v_today),
            'avg_duration_seconds', COALESCE(round(avg(duration_seconds) FILTER (
                WHERE duration_seconds > 0 AND started_at >= v_start)), 0),
            'in_progress', count(*) FILTER (WHERE status = 'in_progress'
                AND COALESCE(started_at, created_at) >= NOW() - INTERVAL '3 hours')
        ) INTO v_calls
        FROM public.call_sessions;
    ELSE
        v_missing := array_append(v_missing, 'call_sessions (appels)');
    END IF;

    -- Tokens dépensés par les hommes, gagnés par les femmes, cadeaux
    IF v_has_tx THEN
        SELECT jsonb_build_object(
            'available', true,
            'revenue_month', COALESCE(sum(platform_fee) FILTER (WHERE created_at >= v_month), 0),
            'revenue_total', COALESCE(sum(platform_fee), 0),
            'spent_month', COALESCE(sum(amount) FILTER (WHERE created_at >= v_month), 0),
            'earnings_month', COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_month), 0)
        ) INTO v_money
        FROM public.transactions
        WHERE type NOT IN ('gift_received', 'admin_credit', 'admin_debit');

        SELECT
            COALESCE(sum(amount) FILTER (WHERE created_at >= v_d30), 0),
            COALESCE(sum(amount), 0),
            COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_d30), 0),
            COALESCE(sum(payee_earnings), 0),
            jsonb_build_object(
                'available', true,
                'spent_today', COALESCE(sum(amount) FILTER (WHERE created_at >= v_today), 0),
                'spent_d7', COALESCE(sum(amount) FILTER (WHERE created_at >= v_d7), 0),
                'spent_d30', COALESCE(sum(amount) FILTER (WHERE created_at >= v_d30), 0),
                'earned_today', COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_today), 0),
                'earned_d7', COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_d7), 0),
                'earned_d30', COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_d30), 0),
                'gifts_today', count(*) FILTER (WHERE type IN ('gift', 'gift_sent') AND created_at >= v_today),
                'gifts_d7', count(*) FILTER (WHERE type IN ('gift', 'gift_sent') AND created_at >= v_d7),
                'gifts_d30', count(*) FILTER (WHERE type IN ('gift', 'gift_sent') AND created_at >= v_d30),
                'gift_tokens_d30', COALESCE(sum(amount) FILTER (WHERE type IN ('gift', 'gift_sent') AND created_at >= v_d30), 0)
            )
        INTO v_spent_d30, v_spent_total, v_earned_d30, v_earned_total, v_tokens
        FROM public.transactions
        WHERE type NOT IN ('gift_received', 'admin_credit', 'admin_debit');
    ELSE
        v_missing := array_append(v_missing, 'transactions (mouvements de crédits)');
    END IF;

    -- Achats de crédits : aucune table d'achats n'existe encore (paiement pas branché)
    IF to_regclass('public.token_purchases') IS NOT NULL THEN
        BEGIN
            EXECUTE 'SELECT jsonb_build_object(''available'', true, ''count_month'', count(*), ''tokens_month'', COALESCE(sum(tokens), 0))
                     FROM public.token_purchases WHERE created_at >= $1'
            INTO v_purchases USING v_month;
        EXCEPTION WHEN undefined_column THEN
            v_purchases := jsonb_build_object('available', false);
        END;
    ELSE
        v_missing := array_append(v_missing, 'token_purchases (achats de crédits)');
    END IF;

    -- Retraits des femmes : aucune table de retraits n'existe encore
    IF to_regclass('public.withdrawals') IS NOT NULL THEN
        BEGIN
            EXECUTE 'SELECT jsonb_build_object(''available'', true, ''pending_count'', count(*), ''pending_amount'', COALESCE(sum(amount), 0))
                     FROM public.withdrawals WHERE status = ''pending'''
            INTO v_withdrawals;
        EXCEPTION WHEN undefined_column THEN
            v_withdrawals := jsonb_build_object('available', false);
        END;
    ELSE
        v_missing := array_append(v_missing, 'withdrawals (retraits des femmes)');
    END IF;

    -- Taux de retrait (app_config) : NULL s'il est absent, invalide ou nul
    BEGIN
        SELECT (value #>> '{}')::NUMERIC INTO v_rate FROM public.app_config WHERE key = 'withdrawal_rate_usd';
    EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        v_rate := NULL;
    END;
    IF v_rate IS NOT NULL AND v_rate <= 0 THEN
        v_rate := NULL;
    END IF;

    -- Dette : tokens détenus par toutes les femmes (gains retirables)
    SELECT COALESCE(sum(earned_tokens), 0) INTO v_female_tokens
    FROM public.profiles
    WHERE gender = 'female';

    -- Prix d'un token selon les packs actifs en dollars US
    IF to_regclass('public.token_packs') IS NOT NULL THEN
        SELECT min(price / tokens), max(price / tokens)
        INTO v_price_min, v_price_max
        FROM public.token_packs
        WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD';
    ELSE
        v_missing := array_append(v_missing, 'token_packs (prix des packs)');
    END IF;

    -- Dernier montant saisi pour l'argent disponible
    SELECT jsonb_build_object(
        'amount_usd', amount_usd,
        'note', note,
        'updated_at', created_at,
        'updated_by', created_by_label
    ) INTO v_cash
    FROM public.admin_cash_balance
    ORDER BY created_at DESC
    LIMIT 1;

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE v.status = 'pending'),
        'verified', (SELECT count(*) FROM public.profiles WHERE gender = 'female' AND is_verified),
        'rejected', count(*) FILTER (WHERE v.status = 'rejected')
    ) INTO v_verifications
    FROM public.profile_verifications v;

    SELECT jsonb_build_object(
        'open', count(*) FILTER (WHERE status = 'open'),
        'open_minor', count(*) FILTER (WHERE status = 'open' AND reason = 'minor'),
        'flagged_profiles', (SELECT count(*) FROM (
            SELECT reported_id FROM public.reports WHERE status = 'open'
            GROUP BY reported_id HAVING count(*) >= 3) f)
    ) INTO v_reports
    FROM public.reports;

    SELECT jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'signups', (SELECT count(*) FROM public.profiles p WHERE p.created_at >= d AND p.created_at < d + INTERVAL '1 day'),
        'calls', CASE WHEN v_has_calls THEN (SELECT count(*) FROM public.call_sessions cs
                      WHERE cs.started_at >= d AND cs.started_at < d + INTERVAL '1 day') END
    ) ORDER BY d)
    INTO v_series
    FROM generate_series(v_start, v_today, INTERVAL '1 day') AS d;

    RETURN jsonb_build_object(
        'generated_at', NOW(),
        'users', v_users || jsonb_build_object('by_country', v_countries),
        'calls', v_calls,
        'money', v_money,
        'tokens', v_tokens,
        'purchases', v_purchases,
        'withdrawals', v_withdrawals,
        'debt', jsonb_build_object(
            'female_tokens', v_female_tokens,
            'rate_usd', v_rate,
            'amount_usd', CASE WHEN v_rate IS NOT NULL THEN round(v_female_tokens * v_rate, 2) END
        ),
        'margin', jsonb_build_object(
            'available', v_has_tx AND v_rate IS NOT NULL AND v_price_min IS NOT NULL,
            'price_per_token_min', v_price_min,
            'price_per_token_max', v_price_max,
            'rate_usd', v_rate,
            'd30', jsonb_build_object(
                'spent_tokens', v_spent_d30,
                'earned_tokens', v_earned_d30,
                'min_usd', round(v_spent_d30 * v_price_min - v_earned_d30 * v_rate, 2),
                'max_usd', round(v_spent_d30 * v_price_max - v_earned_d30 * v_rate, 2)
            ),
            'total', jsonb_build_object(
                'spent_tokens', v_spent_total,
                'earned_tokens', v_earned_total,
                'min_usd', round(v_spent_total * v_price_min - v_earned_total * v_rate, 2),
                'max_usd', round(v_spent_total * v_price_max - v_earned_total * v_rate, 2)
            )
        ),
        'cash', v_cash,
        'verifications', v_verifications,
        'reports', v_reports,
        'series', COALESCE(v_series, '[]'::JSONB),
        'missing_tables', to_jsonb(v_missing)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_stats() TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. VÉRIFICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'admin_users' AND column_name = 'role') THEN
        RAISE EXCEPTION 'ERREUR : la colonne admin_users.role est absente.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.app_config WHERE key = 'withdrawal_rate_usd') THEN
        RAISE EXCEPTION 'ERREUR : la clé withdrawal_rate_usd est absente de app_config.';
    END IF;
    IF to_regclass('public.admin_cash_balance') IS NULL
       OR to_regprocedure('public.admin_set_cash_balance(numeric, text)') IS NULL THEN
        RAISE EXCEPTION 'ERREUR : la saisie de l''argent disponible n''est pas installée.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : étape 1 du tableau de bord admin installée.';
END $$;

NOTIFY pgrst, 'reload schema';

-- Résumé affiché après l'exécution
SELECT
    (SELECT count(*) FROM public.admin_users WHERE role = 'admin') AS comptes_admin,
    (SELECT count(*) FROM public.admin_users WHERE role = 'moderateur') AS comptes_moderateur,
    (SELECT value FROM public.app_config WHERE key = 'withdrawal_rate_usd') AS taux_retrait_usd,
    (to_regclass('public.token_packs') IS NOT NULL) AS table_des_packs_presente,
    (to_regclass('public.country_currencies') IS NOT NULL) AS table_des_devises_presente;

-- ------------------------------------------------------------------------------
-- (Optionnel) Donner le rôle admin à un compte : remplacez l'adresse puis exécutez.
-- ------------------------------------------------------------------------------
-- INSERT INTO public.admin_users (user_id, role)
-- SELECT id, 'admin' FROM auth.users WHERE email = 'adresse@exemple.com'
-- ON CONFLICT (user_id) DO UPDATE SET role = 'admin';
