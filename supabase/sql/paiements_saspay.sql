-- ==============================================================================
-- KAREA - PAIEMENTS SASPAY (achat de tokens par la page de paiement hébergée SasPay)
-- Fichier : supabase/sql/paiements_saspay.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Table « saspay_payments » : une ligne par paiement commencé dans la boutique
--     (en attente, réussi, échoué, à vérifier ; test ou réel). Aucune lecture ni écriture
--     depuis le navigateur : seulement le serveur de Karea (clé service) et l'équipe (fonctions admin).
--  2. Table « token_purchases » : uniquement les achats RÉUSSIS et RÉELS (une ligne par paiement crédité).
--     Admin › Vue d'ensemble (« Tokens achetés ») et Admin › Finances (marge réelle) la lisent déjà :
--     ces chiffres s'activent tout seuls. Les paiements de test n'y vont jamais.
--     amount_usd = ce que Karea reçoit après les frais SasPay, en dollars au taux de l'achat.
--  3. Fonctions appelées SEULEMENT par le serveur de Karea (clé service, jamais par le navigateur) :
--       saspay_create_payment   : prix calculé par la base à partir de token_packs et country_currencies,
--                                 avec le même calcul que la boutique ; hommes seulement, compte actif ;
--                                 en mode test (clé sk_test_) seulement pour les comptes admin,
--                                 en réel (clé sk_live_) ouvert à tous les hommes ;
--                                 nombre de paiements en attente limité par personne.
--       saspay_attach_session   : enregistre la page de paiement SasPay créée pour ce paiement.
--       saspay_checkout_failed  : la page de paiement SasPay n'a pas pu être créée.
--       saspay_find_candidates  : paiements qui peuvent correspondre à une transaction annoncée par SasPay.
--       saspay_link_transaction : rattache une transaction SasPay à son paiement (sans rien créditer).
--       saspay_record_result    : résultat VÉRIFIÉ chez SasPay. Crédite les tokens UNE SEULE FOIS, et
--                                 seulement si la devise et le montant sont exactement ceux demandés ;
--                                 sinon le paiement passe « à vérifier » (aucun crédit automatique).
--  4. get_my_saspay_payment : l'homme suit son paiement au retour dans la boutique.
--  5. admin_list_saspay_payments : Admin › Finances « Paiements SasPay » (liste, compteurs, totaux).
--  6. Réglages app_config : durée de validité d'une page de paiement (60 min) et
--     nombre de paiements en attente en même temps par personne (5).
--  7. Ouverture à tous les hommes (22 décembre 2026, après l'essai réel réussi) : le réglage provisoire
--     « saspay_open_to_all » (seuls les admins payaient en réel) et sa fonction sont retirés,
--     avec une ligne dans le journal admin. Le mode test reste réservé aux comptes admin.
--
-- Rien ne change dans token_packs, country_currencies, transactions, ni dans la facturation
-- des appels et des cadeaux. Les frais SasPay sont « déduits » (réglage du tableau de bord SasPay) :
-- le client paie exactement le prix de la boutique.
-- Script idempotent : peut être ré-exécuté sans risque (les paiements existants sont conservés).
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
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'first_name'), ('profiles', 'avatar_url'),
        ('profiles', 'token_balance'), ('profiles', 'account_status'), ('profiles', 'updated_at'),
        ('token_packs', 'id'), ('token_packs', 'tokens'), ('token_packs', 'price'), ('token_packs', 'is_active'),
        ('country_currencies', 'country_code'), ('country_currencies', 'currency_code'),
        ('country_currencies', 'usd_rate'), ('country_currencies', 'rounding_step'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description'),
        ('admin_users', 'user_id'), ('admin_users', 'role'),
        ('admin_logs', 'admin_label'), ('admin_logs', 'action'), ('admin_logs', 'reason'), ('admin_logs', 'details')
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
                      'public._account_label(uuid)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Les scripts admin (étapes 1 à 3) doivent être appliqués avant. Rien n''a été modifié.', v_missing;
    END IF;

    -- Une table « token_purchases » d'une autre forme serait un conflit : on s'arrête
    IF to_regclass('public.token_purchases') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'token_purchases' AND column_name = 'payment_id'
    ) THEN
        RAISE EXCEPTION 'Arrêt : une table public.token_purchases existe déjà avec une autre structure. Rien n''a été modifié.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (lus par la base, modifiables dans app_config)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('saspay_checkout_minutes', '60'::JSONB,
     'Durée de validité d''une page de paiement SasPay, en minutes (ensuite elle expire et le paiement est « expiré »)'),
    ('saspay_max_pending', '5'::JSONB,
     'Nombre de paiements SasPay en attente en même temps, au plus, par personne (double-clics, abus)')
ON CONFLICT (key) DO NOTHING;

-- Ouverture à tous les hommes : le réglage provisoire « saspay_open_to_all » (seuls les admins payaient
-- en réel pendant l'essai) n'est plus lu par personne. Retiré, avec une ligne dans le journal admin.
DO $$
DECLARE
    v_old JSONB;
BEGIN
    DELETE FROM public.app_config
    WHERE key = 'saspay_open_to_all'
    RETURNING value INTO v_old;

    IF FOUND THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'update_setting', NULL, NULL,
                'Paiements SasPay ouverts à tous les hommes après l''essai réel réussi : réglage provisoire saspay_open_to_all retiré',
                jsonb_build_object('key', 'saspay_open_to_all', 'before', v_old, 'after', NULL));
        RAISE NOTICE 'Réglage saspay_open_to_all retiré (ancienne valeur : %).', v_old;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. TABLE DES PAIEMENTS SASPAY
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saspay_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Compte supprimé plus tard : le paiement reste dans l'historique
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    -- 'sandbox' (clé sk_test_, aucun argent réel) ou 'live' (argent réel)
    environment TEXT NOT NULL CHECK (environment IN ('sandbox', 'live')),
    -- pending = en attente ; succeeded = payé et crédité ; failed = échoué ;
    -- review = payé mais devise ou montant différents : à vérifier par l'équipe, rien n'est crédité.
    -- (« expiré » = en attente après expires_at, calculé à la lecture.)
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'review')),
    -- Pack au moment de l'achat (copie : le pack peut changer ou disparaître ensuite)
    pack_id UUID,
    tokens INTEGER NOT NULL CHECK (tokens > 0),
    price_usd NUMERIC(10, 2) NOT NULL CHECK (price_usd > 0),
    -- Prix demandé au client : devise du pays de son profil (dollars si le pays n'a pas de devise)
    country_code TEXT,
    currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    usd_rate NUMERIC NOT NULL CHECK (usd_rate > 0),
    rounding_step INTEGER NOT NULL DEFAULT 0,
    -- Page de paiement SasPay (checkout hébergé)
    checkout_session_id TEXT UNIQUE CHECK (checkout_session_id IS NULL OR char_length(checkout_session_id) <= 200),
    checkout_url TEXT CHECK (checkout_url IS NULL OR char_length(checkout_url) <= 2000),
    expires_at TIMESTAMPTZ NOT NULL,
    -- Transaction SasPay (connue quand le client a payé ou essayé de payer)
    transaction_id TEXT UNIQUE CHECK (transaction_id IS NULL OR char_length(transaction_id) <= 200),
    transaction_reference TEXT CHECK (transaction_reference IS NULL OR char_length(transaction_reference) <= 200),
    network TEXT CHECK (network IS NULL OR char_length(network) <= 100),
    -- Montants vérifiés chez SasPay (comptabilité : charged = déboursé par le client, net = reçu par Karea)
    paid_currency TEXT,
    requested_amount NUMERIC(14, 2),
    charged_amount NUMERIC(14, 2),
    fee_amount NUMERIC(14, 2),
    net_amount NUMERIC(14, 2),
    fee_charge_mode TEXT CHECK (fee_charge_mode IS NULL OR char_length(fee_charge_mode) <= 20),
    -- Raison d'un échec ou d'une vérification (code court : currency_mismatch, amount_mismatch, failed…)
    problem TEXT CHECK (problem IS NULL OR char_length(problem) <= 200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    credited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_saspay_payments_status_created ON public.saspay_payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saspay_payments_user_created ON public.saspay_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saspay_payments_match ON public.saspay_payments (environment, currency, amount, created_at DESC);

-- Aucun accès direct : tout passe par les fonctions ci-dessous
ALTER TABLE public.saspay_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saspay_payments FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. TABLE DES ACHATS RÉUSSIS ET RÉELS (lue par Admin › Vue d'ensemble et Admin › Finances)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.token_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    -- Un seul achat par paiement : impossible de créditer deux fois le même paiement
    payment_id UUID NOT NULL UNIQUE REFERENCES public.saspay_payments(id) ON DELETE RESTRICT,
    provider TEXT NOT NULL DEFAULT 'saspay',
    tokens INTEGER NOT NULL CHECK (tokens > 0),
    -- Prix du pack en dollars (référence de la boutique)
    price_usd NUMERIC(10, 2) NOT NULL,
    -- Prix payé par le client, dans sa devise, et ce que Karea reçoit après les frais SasPay
    currency TEXT NOT NULL,
    amount NUMERIC(14, 2) NOT NULL,
    net_amount NUMERIC(14, 2),
    -- Reçu par Karea, en dollars au taux de l'achat (sert à la marge réelle d'Admin › Finances)
    amount_usd NUMERIC(14, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_token_purchases_created ON public.token_purchases (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_token_purchases_user_created ON public.token_purchases (user_id, created_at DESC);

ALTER TABLE public.token_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.token_purchases FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. PRIX : MÊME CALCUL QUE LA BOUTIQUE (RechargeView)
--    Avec un pas d'arrondi : prix en dollars × taux, arrondi au pas le plus proche (4 209 → 4 200 CDF).
--    Sans pas : arrondi au centime. Pays sans devise : dollars (taux 1, sans pas).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._saspay_price(p_price_usd NUMERIC, p_usd_rate NUMERIC, p_step INTEGER)
RETURNS NUMERIC
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN COALESCE(p_step, 0) > 0 THEN round(p_price_usd * p_usd_rate / p_step) * p_step
        ELSE round(p_price_usd * p_usd_rate, 2)
    END;
$$;

-- Réglage entier positif d'app_config, sinon la valeur de départ
CREATE OR REPLACE FUNCTION public._saspay_setting(p_key TEXT, p_default INTEGER)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN s.v IS NULL OR s.v < 1 THEN p_default ELSE floor(s.v)::INTEGER END
    FROM (SELECT public._config_numeric(p_key) AS v) s;
$$;

-- Statut affiché : un paiement en attente dont la page a expiré est « expired »
CREATE OR REPLACE FUNCTION public._saspay_display_status(p_status TEXT, p_expires_at TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT CASE WHEN p_status = 'pending' AND p_expires_at <= NOW() THEN 'expired' ELSE p_status END;
$$;

-- ------------------------------------------------------------------------------
-- 5. CRÉATION D'UN PAIEMENT (serveur de Karea, au toucher de « Acheter »)
--    p_country_code : pays du profil, converti par le serveur avec la même fonction que la boutique
--    (toCountryCode), pour que la devise soit exactement celle affichée.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saspay_create_payment(
    p_user_id UUID,
    p_pack_id UUID,
    p_country_code TEXT,
    p_environment TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile RECORD;
    v_pack RECORD;
    v_currency RECORD;
    v_country TEXT := NULLIF(upper(btrim(COALESCE(p_country_code, ''))), '');
    v_currency_code TEXT := 'USD';
    v_rate NUMERIC := 1;
    v_step INTEGER := 0;
    v_amount NUMERIC;
    v_pending INTEGER;
    v_expires TIMESTAMPTZ;
    v_id UUID;
BEGIN
    IF p_environment IS NULL OR p_environment NOT IN ('sandbox', 'live') THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_ENVIRONMENT';
    END IF;
    IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN
        v_country := NULL;
    END IF;

    -- Verrou sur le profil : deux « Acheter » en même temps ne dépassent pas la limite
    SELECT id, gender, first_name INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_NO_PROFILE';
    END IF;
    -- La boutique est réservée aux hommes (comme la page Recharge)
    IF v_profile.gender IS DISTINCT FROM 'male' THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_MEN_ONLY';
    END IF;
    IF public.is_account_restricted(p_user_id) THEN
        RAISE EXCEPTION 'KAREA_ACCOUNT_RESTRICTED';
    END IF;
    -- Mode test : seuls les comptes admin paient (sinon n'importe qui aurait des tokens avec un numéro de test).
    -- En réel : ouvert à tous les hommes.
    IF p_environment = 'sandbox' AND NOT EXISTS (
        SELECT 1 FROM public.admin_users WHERE user_id = p_user_id AND role = 'admin'
    ) THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_TEST_ADMIN_ONLY';
    END IF;

    SELECT id, tokens, price INTO v_pack FROM public.token_packs WHERE id = p_pack_id AND is_active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_PACK_UNAVAILABLE';
    END IF;
    IF v_pack.price IS NULL OR v_pack.price <= 0 OR v_pack.tokens IS NULL OR v_pack.tokens <= 0 THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_PACK_UNAVAILABLE';
    END IF;

    -- Devise du pays (même règle que la boutique : pays sans devise configurée = dollars)
    IF v_country IS NOT NULL THEN
        SELECT currency_code, usd_rate, rounding_step INTO v_currency
        FROM public.country_currencies
        WHERE upper(country_code) = v_country
        LIMIT 1;
        IF FOUND THEN
            IF v_currency.usd_rate > 0 AND upper(btrim(v_currency.currency_code)) ~ '^[A-Z]{3}$' THEN
                v_currency_code := upper(btrim(v_currency.currency_code));
                v_rate := v_currency.usd_rate;
                v_step := COALESCE(v_currency.rounding_step, 0);
            END IF;
        END IF;
    END IF;

    v_amount := public._saspay_price(v_pack.price, v_rate, v_step);
    IF v_amount IS NULL OR v_amount <= 0 THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_PRICE';
    END IF;

    SELECT count(*) INTO v_pending
    FROM public.saspay_payments
    WHERE user_id = p_user_id AND status = 'pending' AND expires_at > NOW();
    IF v_pending >= public._saspay_setting('saspay_max_pending', 5) THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_TOO_MANY';
    END IF;

    v_expires := NOW() + make_interval(mins => public._saspay_setting('saspay_checkout_minutes', 60));

    INSERT INTO public.saspay_payments (
        user_id, environment, pack_id, tokens, price_usd, country_code, currency, amount,
        usd_rate, rounding_step, expires_at
    )
    VALUES (
        p_user_id, p_environment, v_pack.id, v_pack.tokens, v_pack.price, v_country, v_currency_code, v_amount,
        v_rate, v_step, v_expires
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'tokens', v_pack.tokens,
        'currency', v_currency_code,
        -- Chaîne décimale, comme l'exige SasPay (« 4200.00 »)
        'amount', round(v_amount, 2)::TEXT,
        'country', v_country,
        'first_name', v_profile.first_name,
        'expires_at', v_expires
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. PAGE DE PAIEMENT SASPAY CRÉÉE, OU PAS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saspay_attach_session(p_payment_id UUID, p_session_id TEXT, p_checkout_url TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF COALESCE(btrim(p_session_id), '') = '' OR char_length(p_session_id) > 200
       OR p_checkout_url IS NULL OR p_checkout_url !~ '^https://' OR char_length(p_checkout_url) > 2000 THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_BAD_SESSION';
    END IF;

    UPDATE public.saspay_payments
    SET checkout_session_id = btrim(p_session_id), checkout_url = p_checkout_url, updated_at = NOW()
    WHERE id = p_payment_id AND status = 'pending' AND checkout_session_id IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_NOT_FOUND';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.saspay_checkout_failed(p_payment_id UUID, p_problem TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.saspay_payments
    SET status = 'failed',
        problem = left(COALESCE(NULLIF(btrim(p_problem), ''), 'checkout_error'), 200),
        updated_at = NOW()
    WHERE id = p_payment_id AND status = 'pending' AND checkout_session_id IS NULL;
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. RETROUVER LE PAIEMENT D'UNE TRANSACTION ANNONCÉE PAR SASPAY
--    Le message de SasPay donne le numéro de la transaction, pas celui de la page de paiement.
--    Ordre : le paiement déjà rattaché à cette transaction, puis ceux de même devise et même montant,
--    puis les autres paiements récents. Le serveur interroge SasPay sur chaque page de paiement
--    (GET /checkout-sessions/{id}/status/) et garde celle dont la transaction est la bonne.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saspay_find_candidates(
    p_environment TEXT,
    p_transaction_id TEXT,
    p_currency TEXT,
    p_amount NUMERIC
)
RETURNS TABLE (payment_id UUID, checkout_session_id TEXT, linked BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT c.id, c.checkout_session_id, c.linked
    FROM (
        SELECT sp.id, sp.checkout_session_id, TRUE AS linked, 0 AS prio, sp.created_at
        FROM public.saspay_payments sp
        WHERE sp.environment = p_environment AND sp.transaction_id = p_transaction_id
        UNION ALL
        SELECT sp.id, sp.checkout_session_id, FALSE,
               CASE WHEN sp.currency = upper(COALESCE(p_currency, '')) AND sp.amount = p_amount THEN 1 ELSE 2 END,
               sp.created_at
        FROM public.saspay_payments sp
        WHERE sp.environment = p_environment
          AND sp.status IN ('pending', 'failed')
          AND sp.checkout_session_id IS NOT NULL
          AND sp.transaction_id IS DISTINCT FROM p_transaction_id
          AND sp.created_at > NOW() - INTERVAL '3 days'
    ) c
    ORDER BY c.prio, c.created_at DESC
    LIMIT 30;
$$;

-- Rattache la transaction SasPay de la page de paiement (sans rien créditer).
-- Un nouvel essai après un échec peut créer une nouvelle transaction : elle remplace l'ancienne.
CREATE OR REPLACE FUNCTION public.saspay_link_transaction(p_payment_id UUID, p_transaction_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF COALESCE(btrim(p_transaction_id), '') = '' OR char_length(p_transaction_id) > 200 THEN
        RETURN FALSE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.saspay_payments WHERE transaction_id = p_transaction_id AND id <> p_payment_id) THEN
        RETURN FALSE;
    END IF;

    UPDATE public.saspay_payments
    SET transaction_id = p_transaction_id, updated_at = NOW()
    WHERE id = p_payment_id
      AND status IN ('pending', 'failed')
      AND transaction_id IS DISTINCT FROM p_transaction_id;
    RETURN FOUND;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RÉSULTAT VÉRIFIÉ CHEZ SASPAY (GET /payments/{id}/verify/) : CRÉDIT UNE SEULE FOIS
--    Appelée par le serveur seulement après un message SasPay à la signature vérifiée,
--    avec les valeurs renvoyées par la vérification (jamais celles du message seul).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saspay_record_result(
    p_payment_id UUID,
    p_transaction_id TEXT,
    p_status TEXT,
    p_currency TEXT,
    p_requested_amount NUMERIC,
    p_charged_amount NUMERIC,
    p_fee_amount NUMERIC,
    p_net_amount NUMERIC,
    p_fee_charge_mode TEXT,
    p_network TEXT,
    p_reference TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pay public.saspay_payments%ROWTYPE;
    v_status TEXT := upper(btrim(COALESCE(p_status, '')));
    v_currency TEXT := upper(btrim(COALESCE(p_currency, '')));
    v_problem TEXT;
    v_balance NUMERIC;
BEGIN
    IF COALESCE(btrim(p_transaction_id), '') = '' OR char_length(p_transaction_id) > 200 THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_BAD_TRANSACTION';
    END IF;

    -- Verrou : deux messages SasPay en même temps pour ce paiement sont traités l'un après l'autre
    SELECT * INTO v_pay FROM public.saspay_payments WHERE id = p_payment_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_PAYMENT_NOT_FOUND';
    END IF;

    -- Déjà crédité : rien de plus, jamais deux fois
    IF v_pay.status = 'succeeded' THEN
        RETURN jsonb_build_object('result', 'already_credited', 'payment_id', v_pay.id, 'tokens', v_pay.tokens);
    END IF;

    -- Une transaction ne sert qu'à un seul paiement
    IF EXISTS (SELECT 1 FROM public.saspay_payments WHERE transaction_id = p_transaction_id AND id <> p_payment_id) THEN
        RETURN jsonb_build_object('result', 'transaction_in_use', 'payment_id', v_pay.id);
    END IF;

    UPDATE public.saspay_payments
    SET transaction_id = p_transaction_id,
        transaction_reference = COALESCE(left(NULLIF(btrim(p_reference), ''), 200), transaction_reference),
        network = COALESCE(left(NULLIF(btrim(p_network), ''), 100), network),
        paid_currency = NULLIF(v_currency, ''),
        requested_amount = p_requested_amount,
        charged_amount = p_charged_amount,
        fee_amount = p_fee_amount,
        net_amount = p_net_amount,
        fee_charge_mode = left(NULLIF(btrim(p_fee_charge_mode), ''), 20),
        updated_at = NOW()
    WHERE id = v_pay.id;

    IF v_status = 'SUCCESS' THEN
        -- Déjà signalé « à vérifier » : l'équipe décide, aucun crédit automatique
        IF v_pay.status = 'review' THEN
            RETURN jsonb_build_object('result', 'review', 'payment_id', v_pay.id, 'problem', v_pay.problem);
        END IF;

        IF v_currency IS DISTINCT FROM v_pay.currency THEN
            v_problem := 'currency_mismatch';
        ELSIF p_requested_amount IS NULL OR p_requested_amount <> v_pay.amount THEN
            v_problem := 'amount_mismatch';
        ELSIF v_pay.user_id IS NULL THEN
            v_problem := 'account_deleted';
        END IF;

        IF v_problem IS NULL THEN
            -- Drapeau du trigger de protection des soldes (comme le bonus quotidien et l'admin)
            PERFORM set_config('karea.internal_billing', 'true', true);
            UPDATE public.profiles
            SET token_balance = COALESCE(token_balance, 0) + v_pay.tokens, updated_at = NOW()
            WHERE id = v_pay.user_id
            RETURNING token_balance INTO v_balance;
            PERFORM set_config('karea.internal_billing', 'false', true);
            -- Profil introuvable (aucune ligne modifiée) : rien n'a été crédité
            IF v_balance IS NULL THEN
                v_problem := 'account_deleted';
            END IF;
        END IF;

        IF v_problem IS NOT NULL THEN
            UPDATE public.saspay_payments
            SET status = 'review', problem = v_problem, paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
            WHERE id = v_pay.id;
            RETURN jsonb_build_object('result', 'review', 'payment_id', v_pay.id, 'problem', v_problem);
        END IF;

        UPDATE public.saspay_payments
        SET status = 'succeeded', problem = NULL, paid_at = COALESCE(paid_at, NOW()), credited_at = NOW(), updated_at = NOW()
        WHERE id = v_pay.id;

        -- Achat réel seulement : les paiements de test ne comptent jamais dans les chiffres
        IF v_pay.environment = 'live' THEN
            INSERT INTO public.token_purchases (
                user_id, payment_id, provider, tokens, price_usd, currency, amount, net_amount, amount_usd
            )
            VALUES (
                v_pay.user_id, v_pay.id, 'saspay', v_pay.tokens, v_pay.price_usd, v_pay.currency, v_pay.amount,
                p_net_amount, round(COALESCE(p_net_amount, v_pay.amount) / v_pay.usd_rate, 2)
            )
            ON CONFLICT (payment_id) DO NOTHING;
        END IF;

        RETURN jsonb_build_object('result', 'credited', 'payment_id', v_pay.id, 'tokens', v_pay.tokens, 'balance', v_balance);
    END IF;

    IF v_status IN ('FAILED', 'CANCELLED') THEN
        IF v_pay.status IN ('pending', 'failed') THEN
            UPDATE public.saspay_payments
            SET status = 'failed', problem = lower(v_status), updated_at = NOW()
            WHERE id = v_pay.id;
        END IF;
        RETURN jsonb_build_object('result', 'failed', 'payment_id', v_pay.id);
    END IF;

    -- PENDING : rien à faire, SasPay enverra la suite
    RETURN jsonb_build_object('result', 'pending', 'payment_id', v_pay.id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. L'HOMME SUIT SON PAIEMENT (retour dans la boutique)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_saspay_payment(p_payment_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'id', sp.id,
        'status', public._saspay_display_status(sp.status, sp.expires_at),
        'tokens', sp.tokens,
        'currency', sp.currency,
        'amount', sp.amount,
        'created_at', sp.created_at,
        'credited_at', sp.credited_at
    )
    FROM public.saspay_payments sp
    WHERE sp.id = p_payment_id AND sp.user_id = auth.uid();
$$;

-- ------------------------------------------------------------------------------
-- 10. ADMIN › FINANCES « PAIEMENTS SASPAY »
--     p_status : pending | succeeded | failed | review | expired (vide = tous)
--     p_environment : live | sandbox (vide = tous)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_saspay_payments(
    p_status TEXT DEFAULT NULL,
    p_environment TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT := NULLIF(lower(btrim(COALESCE(p_status, ''))), '');
    v_env TEXT := NULLIF(lower(btrim(COALESCE(p_environment, ''))), '');
    v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
    v_rows JSONB;
    v_counts JSONB;
    v_totals JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT COALESCE(jsonb_agg(r ORDER BY r.created_at DESC), '[]'::JSONB) INTO v_rows
    FROM (
        SELECT
            sp.id, sp.user_id, p.first_name, p.avatar_url, public._account_label(sp.user_id) AS member_label,
            sp.environment, public._saspay_display_status(sp.status, sp.expires_at) AS status, sp.problem,
            sp.tokens, sp.price_usd, sp.country_code, sp.currency, sp.amount,
            sp.paid_currency, sp.requested_amount, sp.charged_amount, sp.fee_amount, sp.net_amount, sp.fee_charge_mode,
            sp.network, sp.transaction_reference, sp.transaction_id, sp.checkout_session_id,
            sp.created_at, sp.expires_at, sp.paid_at, sp.credited_at
        FROM public.saspay_payments sp
        LEFT JOIN public.profiles p ON p.id = sp.user_id
        WHERE (v_env IS NULL OR sp.environment = v_env)
          AND (v_status IS NULL OR public._saspay_display_status(sp.status, sp.expires_at) = v_status)
        ORDER BY sp.created_at DESC
        LIMIT v_limit
    ) r;

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE d.s = 'pending'),
        'succeeded', count(*) FILTER (WHERE d.s = 'succeeded'),
        'failed', count(*) FILTER (WHERE d.s = 'failed'),
        'review', count(*) FILTER (WHERE d.s = 'review'),
        'expired', count(*) FILTER (WHERE d.s = 'expired')
    ) INTO v_counts
    FROM (
        SELECT public._saspay_display_status(sp.status, sp.expires_at) AS s
        FROM public.saspay_payments sp
        WHERE v_env IS NULL OR sp.environment = v_env
    ) d;

    -- Totaux des paiements réussis, par mode et par devise (déboursé par les clients, reçu par Karea)
    SELECT COALESCE(jsonb_agg(t ORDER BY t.environment, t.currency), '[]'::JSONB) INTO v_totals
    FROM (
        SELECT sp.environment, sp.currency, count(*) AS payments, sum(sp.tokens) AS tokens,
               sum(sp.amount) AS amount, sum(sp.charged_amount) AS charged, sum(sp.net_amount) AS net
        FROM public.saspay_payments sp
        WHERE sp.status = 'succeeded' AND (v_env IS NULL OR sp.environment = v_env)
        GROUP BY sp.environment, sp.currency
    ) t;

    RETURN jsonb_build_object('payments', v_rows, 'counts', v_counts, 'totals', v_totals);
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. DROITS D'ACCÈS
--     Fonctions de paiement : serveur seulement (clé service). Jamais le navigateur.
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._saspay_price(NUMERIC, NUMERIC, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._saspay_setting(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._saspay_display_status(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
-- Réglage provisoire « admins seulement » retiré : sa fonction aussi (après la nouvelle saspay_create_payment)
DROP FUNCTION IF EXISTS public._saspay_open_to_all();

REVOKE ALL ON FUNCTION public.saspay_create_payment(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_create_payment(UUID, UUID, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.saspay_attach_session(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_attach_session(UUID, TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.saspay_checkout_failed(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_checkout_failed(UUID, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.saspay_find_candidates(TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_find_candidates(TEXT, TEXT, TEXT, NUMERIC) TO service_role;
REVOKE ALL ON FUNCTION public.saspay_link_transaction(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_link_transaction(UUID, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.saspay_record_result(UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saspay_record_result(UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_saspay_payment(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_saspay_payment(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_list_saspay_payments(TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_saspay_payments(TEXT, TEXT, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 12. CONTRÔLE : tout doit être « true »
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.saspay_payments') IS NOT NULL AS table_paiements,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.saspay_payments'::regclass) AS paiements_proteges,
    to_regclass('public.token_purchases') IS NOT NULL AS table_achats,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.token_purchases'::regclass) AS achats_proteges,
    to_regprocedure('public.saspay_create_payment(uuid,uuid,text,text)') IS NOT NULL AS creation_paiement,
    to_regprocedure('public.saspay_record_result(uuid,text,text,text,numeric,numeric,numeric,numeric,text,text,text)') IS NOT NULL AS credit_unique,
    to_regprocedure('public.admin_list_saspay_payments(text,text,integer)') IS NOT NULL AS admin_liste,
    NOT has_function_privilege('authenticated', 'public.saspay_record_result(uuid,text,text,text,numeric,numeric,numeric,numeric,text,text,text)', 'EXECUTE') AS credit_interdit_au_navigateur,
    public._saspay_setting('saspay_checkout_minutes', 60) AS minutes_page_paiement,
    public._saspay_setting('saspay_max_pending', 5) AS paiements_en_attente_max,
    (NOT EXISTS (SELECT 1 FROM public.app_config WHERE key = 'saspay_open_to_all')
        AND to_regprocedure('public._saspay_open_to_all()') IS NULL) AS ouvert_a_tous_les_hommes,
    (SELECT count(*) FROM public.token_packs WHERE is_active) AS packs_actifs,
    (SELECT count(*) FROM public.saspay_payments) AS paiements_existants;
