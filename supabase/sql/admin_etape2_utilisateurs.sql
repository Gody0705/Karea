-- ==============================================================================
-- KAREA - TABLEAU DE BORD ADMIN - ÉTAPE 2 : UTILISATEURS, VÉRIFICATIONS, BANNISSEMENTS
-- Fichier : supabase/sql/admin_etape2_utilisateurs.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois,
-- APRÈS supabase/sql/admin_etape1_vue_ensemble.sql.
--
--  1. Journal admin conservé 5 ans : impossible à modifier, impossible à effacer avant 5 ans
--  2. Appareils des membres + liste noire (appareils, numéros de téléphone)
--  3. Sanctions : motif obligatoire partout (y compris pour lever une sanction),
--     suspension de 1 à 365 jours, bannissement qui bloque aussi téléphone et appareils
--  4. Ajout de tokens par l'admin : passe par la fonction existante admin_grant_tokens
--  5. Liste des utilisateurs : recherche par ID et téléphone, filtre « signalés »
--  6. Fiche utilisateur : dépenses, gains, cadeaux reçus, appareils, téléphones bloqués
--
-- Rien n'est automatique : un bannissement est toujours décidé à la main par un admin.
-- Toutes les fonctions admin vérifient is_admin() côté serveur (rôle « admin » uniquement).
-- Script idempotent : peut être ré-exécuté sans risque.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'admin_users' AND column_name = 'role'
    ) THEN
        RAISE EXCEPTION 'Exécutez d''abord supabase/sql/admin_etape1_vue_ensemble.sql.';
    END IF;
    IF to_regclass('public.admin_logs') IS NULL OR to_regclass('public.account_sanctions') IS NULL THEN
        RAISE EXCEPTION 'Appliquez d''abord la migration 20261128120000_admin_dashboard.sql.';
    END IF;
    IF to_regprocedure('public.admin_grant_tokens(uuid, numeric, text)') IS NULL THEN
        RAISE EXCEPTION 'La fonction admin_grant_tokens est introuvable.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. JOURNAL ADMIN CONSERVÉ 5 ANS
--    Aucune ligne ne peut être modifiée. Une ligne ne peut être effacée qu'après 5 ans.
--    Seule exception : si le compte de l'admin auteur est supprimé, la base remplace
--    son identifiant par NULL (le nom « admin_label » reste lisible).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_admin_logs()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.admin_id IS NULL AND OLD.admin_id IS NOT NULL
           AND (NEW.id, NEW.admin_label, NEW.action, NEW.target_user_id, NEW.target_label, NEW.reason, NEW.details, NEW.created_at)
               IS NOT DISTINCT FROM
               (OLD.id, OLD.admin_label, OLD.action, OLD.target_user_id, OLD.target_label, OLD.reason, OLD.details, OLD.created_at) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'KAREA_LOG_IMMUTABLE';
    END IF;

    IF OLD.created_at > NOW() - INTERVAL '5 years' THEN
        RAISE EXCEPTION 'KAREA_LOG_RETENTION';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_admin_logs ON public.admin_logs;
CREATE TRIGGER trg_protect_admin_logs
BEFORE UPDATE OR DELETE ON public.admin_logs
FOR EACH ROW EXECUTE FUNCTION public.protect_admin_logs();

CREATE OR REPLACE FUNCTION public.protect_admin_logs_truncate()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'KAREA_LOG_RETENTION';
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_admin_logs_truncate ON public.admin_logs;
CREATE TRIGGER trg_protect_admin_logs_truncate
BEFORE TRUNCATE ON public.admin_logs
FOR EACH STATEMENT EXECUTE FUNCTION public.protect_admin_logs_truncate();

COMMENT ON TABLE public.admin_logs IS
    'Journal des actions admin (qui, quoi, quand, motif). Conservé au moins 5 ans : aucune modification, aucune suppression avant 5 ans.';

REVOKE ALL ON FUNCTION public.protect_admin_logs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_admin_logs_truncate() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. APPAREILS ET LISTE NOIRE
-- ------------------------------------------------------------------------------
-- Appareils utilisés par chaque compte (identifiant aléatoire gardé dans le navigateur)
CREATE TABLE IF NOT EXISTS public.user_devices (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL CHECK (device_id ~ '^[A-Za-z0-9-]{16,64}$'),
    user_agent TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_device ON public.user_devices(device_id);

ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_devices FROM anon, authenticated;
GRANT SELECT ON public.user_devices TO authenticated;

DROP POLICY IF EXISTS "Appareils : lecture par les admins" ON public.user_devices;
CREATE POLICY "Appareils : lecture par les admins"
ON public.user_devices FOR SELECT TO authenticated
USING (public.is_admin());

-- Liste noire : appareils et numéros de téléphone bloqués lors d'un bannissement.
-- Pas de clé étrangère sur user_id : le blocage reste actif même si le compte est supprimé.
CREATE TABLE IF NOT EXISTS public.banned_identifiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL CHECK (kind IN ('device', 'phone')),
    value TEXT NOT NULL CHECK (char_length(value) BETWEEN 6 AND 64),
    user_id UUID,
    user_label TEXT,
    reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lifted_at TIMESTAMPTZ,
    lifted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    lift_reason TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_banned_identifiers_active
    ON public.banned_identifiers(kind, value) WHERE lifted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_banned_identifiers_user ON public.banned_identifiers(user_id);

ALTER TABLE public.banned_identifiers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.banned_identifiers FROM anon, authenticated;
GRANT SELECT ON public.banned_identifiers TO authenticated;

DROP POLICY IF EXISTS "Liste noire : lecture par les admins" ON public.banned_identifiers;
CREATE POLICY "Liste noire : lecture par les admins"
ON public.banned_identifiers FOR SELECT TO authenticated
USING (public.is_admin());

-- Numéro de téléphone réduit à ses chiffres (« +225 07 00 », « 00225 0700 » → « 2250700 »)
CREATE OR REPLACE FUNCTION public._normalize_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE WHEN d ~ '^[0-9]{6,15}$' THEN d END
    FROM (SELECT regexp_replace(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), '^00', '') AS d) t;
$$;

-- Identifiant bloqué ? (appareil : identifiant brut ; téléphone : chiffres seulement)
CREATE OR REPLACE FUNCTION public._is_identifier_banned(p_kind TEXT, p_value TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p_value IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.banned_identifiers b
        WHERE b.kind = p_kind AND b.lifted_at IS NULL
          AND b.value = CASE WHEN p_kind = 'phone' THEN public._normalize_phone(p_value) ELSE p_value END
    );
$$;

REVOKE ALL ON FUNCTION public._normalize_phone(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._is_identifier_banned(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Membre connecté : enregistre l'appareil utilisé et indique s'il est bloqué.
-- N'applique AUCUNE sanction au compte : l'appareil bloqué empêche seulement l'accès depuis ce navigateur.
CREATE OR REPLACE FUNCTION public.register_device(p_device_id TEXT, p_user_agent TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_device TEXT := btrim(COALESCE(p_device_id, ''));
BEGIN
    IF v_uid IS NULL OR v_device !~ '^[A-Za-z0-9-]{16,64}$' THEN
        RETURN jsonb_build_object('registered', false, 'banned', false);
    END IF;

    -- Au plus 50 appareils par compte (évite de remplir la table)
    IF EXISTS (SELECT 1 FROM public.user_devices WHERE user_id = v_uid AND device_id = v_device)
       OR (SELECT count(*) FROM public.user_devices WHERE user_id = v_uid) < 50 THEN
        INSERT INTO public.user_devices AS ud (user_id, device_id, user_agent)
        VALUES (v_uid, v_device, left(NULLIF(btrim(COALESCE(p_user_agent, '')), ''), 300))
        ON CONFLICT (user_id, device_id) DO UPDATE
        SET last_seen_at = NOW(),
            user_agent = COALESCE(EXCLUDED.user_agent, ud.user_agent);
    END IF;

    RETURN jsonb_build_object(
        'registered', true,
        'banned', NOT public.is_admin() AND public._is_identifier_banned('device', v_device)
    );
END;
$$;

-- Avant une inscription (pas encore de compte) : cet appareil est-il bloqué ?
CREATE OR REPLACE FUNCTION public.is_device_banned(p_device_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._is_identifier_banned('device', btrim(COALESCE(p_device_id, '')));
$$;

-- Pour les futurs formulaires avec téléphone (retraits, vérification par SMS…)
CREATE OR REPLACE FUNCTION public.is_phone_banned(p_phone TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._is_identifier_banned('phone', p_phone);
$$;

-- Statut du compte vu depuis un appareil précis (le middleware transmet l'identifiant du cookie).
-- La version sans argument est inchangée.
CREATE OR REPLACE FUNCTION public.get_my_account_status(p_device_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status JSONB := public.get_my_account_status();
BEGIN
    IF COALESCE(v_status->>'status', 'active') = 'active'
       AND auth.uid() IS NOT NULL
       AND NOT public.is_admin()
       AND public._is_identifier_banned('device', btrim(COALESCE(p_device_id, ''))) THEN
        RETURN v_status || jsonb_build_object('status', 'banned', 'until', NULL, 'reason', NULL, 'device_blocked', true);
    END IF;
    RETURN v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device(TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_device_banned(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_phone_banned(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_account_status(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_device_banned(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_phone_banned(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_account_status(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. SANCTIONS : AVERTIR, SUSPENDRE (1 à 365 jours), BANNIR, LEVER
--    Motif obligatoire pour toutes les actions. Le bannissement bloque aussi les appareils
--    du compte (sauf ceux qu'un admin utilise) et, si l'admin le saisit, le téléphone.
--    Lever une sanction débloque les appareils et téléphones liés à ce compte.
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_set_account_status(UUID, TEXT, TEXT, INTEGER, UUID);

CREATE OR REPLACE FUNCTION public.admin_set_account_status(
    p_user_id UUID,
    p_action TEXT,
    p_reason TEXT,
    p_days INTEGER DEFAULT NULL,
    p_report_id UUID DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_ban_devices BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_phone TEXT;
    v_until TIMESTAMPTZ;
    v_kind TEXT;
    v_status TEXT;
    v_label TEXT;
    v_devices INTEGER := 0;
    v_lifted INTEGER := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF p_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_TARGET_IS_ADMIN';
    END IF;
    IF p_action NOT IN ('warn', 'suspend', 'ban', 'reactivate') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF p_action = 'suspend' AND (p_days IS NULL OR p_days < 1 OR p_days > 365) THEN
        RAISE EXCEPTION 'KAREA_INVALID_DURATION';
    END IF;
    IF p_action = 'ban' AND NULLIF(btrim(COALESCE(p_phone, '')), '') IS NOT NULL THEN
        v_phone := public._normalize_phone(p_phone);
        IF v_phone IS NULL THEN
            RAISE EXCEPTION 'KAREA_INVALID_PHONE';
        END IF;
    END IF;

    v_label := public._account_label(p_user_id);

    PERFORM set_config('karea.internal_admin', 'true', true);

    IF p_action = 'suspend' THEN
        v_until := NOW() + make_interval(days => p_days);
        UPDATE public.profiles SET account_status = 'suspended', suspended_until = v_until, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'suspension';
        v_status := 'suspended';
    ELSIF p_action = 'ban' THEN
        UPDATE public.profiles SET account_status = 'banned', suspended_until = NULL, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'ban';
        v_status := 'banned';
    ELSIF p_action = 'reactivate' THEN
        UPDATE public.profiles SET account_status = 'active', suspended_until = NULL, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'reactivation';
        v_status := 'active';
    ELSE
        v_kind := 'warning';
        v_status := CASE WHEN public.is_account_restricted(p_user_id) THEN NULL ELSE 'active' END;
    END IF;

    PERFORM set_config('karea.internal_admin', 'false', true);

    IF p_action = 'ban' THEN
        -- Appareils du compte, sauf ceux qu'utilise aussi un compte admin
        IF COALESCE(p_ban_devices, TRUE) THEN
            INSERT INTO public.banned_identifiers (kind, value, user_id, user_label, reason, created_by)
            SELECT 'device', d.device_id, p_user_id, v_label, v_reason, auth.uid()
            FROM public.user_devices d
            WHERE d.user_id = p_user_id
              AND NOT EXISTS (
                  SELECT 1 FROM public.user_devices a
                  JOIN public.admin_users au ON au.user_id = a.user_id
                  WHERE a.device_id = d.device_id)
            ON CONFLICT (kind, value) WHERE lifted_at IS NULL DO NOTHING;
            GET DIAGNOSTICS v_devices = ROW_COUNT;
        END IF;
        IF v_phone IS NOT NULL THEN
            INSERT INTO public.banned_identifiers (kind, value, user_id, user_label, reason, created_by)
            VALUES ('phone', v_phone, p_user_id, v_label, v_reason, auth.uid())
            ON CONFLICT (kind, value) WHERE lifted_at IS NULL DO NOTHING;
        END IF;
    ELSIF p_action = 'reactivate' THEN
        UPDATE public.banned_identifiers
        SET lifted_at = NOW(), lifted_by = auth.uid(), lift_reason = v_reason
        WHERE user_id = p_user_id AND lifted_at IS NULL;
        GET DIAGNOSTICS v_lifted = ROW_COUNT;
    END IF;

    INSERT INTO public.account_sanctions (user_id, kind, reason, ends_at, report_id, created_by)
    VALUES (p_user_id, v_kind, v_reason, v_until, p_report_id, auth.uid());

    -- Journal : le numéro n'y figure que masqué (4 derniers chiffres)
    PERFORM public._admin_log(
        CASE p_action WHEN 'warn' THEN 'warn_user' WHEN 'suspend' THEN 'suspend_user'
                      WHEN 'ban' THEN 'ban_user' ELSE 'reactivate_user' END,
        p_user_id, v_reason,
        jsonb_strip_nulls(jsonb_build_object(
            'days', p_days,
            'until', v_until,
            'report_id', p_report_id,
            'devices_banned', CASE WHEN p_action = 'ban' THEN v_devices END,
            'phone_banned', CASE WHEN v_phone IS NOT NULL THEN '••••' || right(v_phone, 4) END,
            'identifiers_lifted', CASE WHEN p_action = 'reactivate' THEN v_lifted END)));

    RETURN jsonb_strip_nulls(jsonb_build_object(
        'status', v_status,
        'until', v_until,
        'devices_banned', CASE WHEN p_action = 'ban' THEN v_devices END,
        'phone_banned', v_phone IS NOT NULL,
        'identifiers_lifted', CASE WHEN p_action = 'reactivate' THEN v_lifted END));
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. AJOUT DE TOKENS PAR L'ADMIN
--    Un ajout de tokens (portefeuille « tokens », montant positif) passe maintenant par la
--    fonction existante admin_grant_tokens : solde crédité + transaction « admin_credit ».
--    Les autres cas (retrait, correction des gains d'une femme) sont inchangés.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_adjust_credits(
    p_user_id UUID,
    p_amount INTEGER,
    p_reason TEXT,
    p_wallet TEXT DEFAULT 'tokens'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_before NUMERIC;
    v_after NUMERIC;
    v_via TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF p_amount IS NULL OR p_amount = 0 OR abs(p_amount) > 1000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_AMOUNT';
    END IF;
    IF p_wallet NOT IN ('tokens', 'earnings') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;

    v_before := CASE WHEN p_wallet = 'tokens' THEN v_profile.token_balance ELSE v_profile.earned_tokens END;

    IF p_wallet = 'tokens' AND p_amount > 0 THEN
        -- Fonction existante (réservée au serveur) : crédite le solde et écrit la transaction
        PERFORM public.admin_grant_tokens(p_user_id, p_amount::NUMERIC, left(v_reason, 1000));
        PERFORM set_config('karea.internal_billing', 'false', true);
        SELECT token_balance INTO v_after FROM public.profiles WHERE id = p_user_id;
        v_via := 'admin_grant_tokens';
    ELSE
        v_after := COALESCE(v_before, 0) + p_amount;
        IF v_after < 0 THEN
            RAISE EXCEPTION 'KAREA_BALANCE_NEGATIVE';
        END IF;

        -- Drapeau du trigger de protection des soldes (migration 20261009180000)
        PERFORM set_config('karea.internal_billing', 'true', true);
        IF p_wallet = 'tokens' THEN
            UPDATE public.profiles SET token_balance = v_after, updated_at = NOW() WHERE id = p_user_id;
        ELSE
            UPDATE public.profiles SET earned_tokens = v_after, updated_at = NOW() WHERE id = p_user_id;
        END IF;
        PERFORM set_config('karea.internal_billing', 'false', true);
    END IF;

    PERFORM public._admin_log('adjust_credits', p_user_id, left(v_reason, 1000), jsonb_strip_nulls(jsonb_build_object(
        'wallet', p_wallet, 'amount', p_amount, 'before', v_before, 'after', v_after, 'via', v_via)));

    RETURN jsonb_build_object('wallet', p_wallet, 'before', v_before, 'after', v_after);
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. LISTE DES UTILISATEURS
--    Recherche : pseudo, e-mail, ID (début de l'identifiant) ou téléphone.
--    Filtres : genre, pays, vérification, statut du compte, signalés (« open » ou « any »).
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.admin_list_users(
    p_search TEXT DEFAULT NULL,
    p_gender TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL,
    p_verification TEXT DEFAULT NULL,
    p_account_status TEXT DEFAULT NULL,
    p_sort TEXT DEFAULT 'newest',
    p_limit INTEGER DEFAULT 25,
    p_offset INTEGER DEFAULT 0,
    p_reported TEXT DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    first_name TEXT,
    email TEXT,
    phone TEXT,
    gender TEXT,
    country TEXT,
    city TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ,
    last_sign_in_at TIMESTAMPTZ,
    status TEXT,
    in_call BOOLEAN,
    is_verified BOOLEAN,
    verification_status TEXT,
    account_status TEXT,
    suspended_until TIMESTAMPTZ,
    token_balance NUMERIC,
    earned_tokens NUMERIC,
    open_reports BIGINT,
    total_reports BIGINT,
    warnings BIGINT,
    uses_banned_device BOOLEAN,
    is_admin BOOLEAN,
    total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_search TEXT := lower(NULLIF(btrim(COALESCE(p_search, '')), ''));
    v_digits TEXT;
    v_id_prefix TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    v_digits := NULLIF(regexp_replace(COALESCE(v_search, ''), '\D', '', 'g'), '');
    IF v_digits IS NOT NULL AND length(v_digits) < 4 THEN
        v_digits := NULL;
    END IF;
    IF v_search ~ '^[0-9a-f-]{4,36}$' THEN
        v_id_prefix := v_search;
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT
            p.id, p.first_name, u.email::TEXT AS email, NULLIF(u.phone::TEXT, '') AS phone,
            p.gender, p.country, p.city, p.avatar_url,
            p.created_at, p.last_seen_at, u.last_sign_in_at, p.status, p.in_call, p.is_verified,
            CASE
                WHEN p.gender <> 'female' THEN NULL
                WHEN p.is_verified THEN 'verified'
                WHEN v.status IN ('pending', 'rejected') THEN v.status
                ELSE 'not_submitted'
            END AS verification_status,
            CASE
                WHEN p.account_status = 'banned' THEN 'banned'
                WHEN p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW()) THEN 'suspended'
                ELSE 'active'
            END AS account_status,
            p.suspended_until,
            p.token_balance::NUMERIC AS token_balance,
            p.earned_tokens::NUMERIC AS earned_tokens,
            (SELECT count(*) FROM public.reports r WHERE r.reported_id = p.id AND r.status = 'open') AS open_reports,
            (SELECT count(*) FROM public.reports r WHERE r.reported_id = p.id) AS total_reports,
            (SELECT count(*) FROM public.account_sanctions s WHERE s.user_id = p.id AND s.kind = 'warning') AS warnings,
            EXISTS (
                SELECT 1 FROM public.user_devices d
                JOIN public.banned_identifiers b ON b.kind = 'device' AND b.value = d.device_id AND b.lifted_at IS NULL
                WHERE d.user_id = p.id
            ) AS uses_banned_device,
            EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p.id) AS is_admin
        FROM public.profiles p
        LEFT JOIN auth.users u ON u.id = p.id
        LEFT JOIN public.profile_verifications v ON v.user_id = p.id
    )
    SELECT b.*, count(*) OVER () AS total_count
    FROM base b
    WHERE (v_search IS NULL
           OR strpos(lower(COALESCE(b.first_name, '')), v_search) > 0
           OR strpos(lower(COALESCE(b.email, '')), v_search) > 0
           OR (v_id_prefix IS NOT NULL AND b.id::TEXT LIKE v_id_prefix || '%')
           OR (v_digits IS NOT NULL AND (
                  strpos(regexp_replace(COALESCE(b.phone, ''), '\D', '', 'g'), v_digits) > 0
                  OR EXISTS (SELECT 1 FROM public.banned_identifiers bi
                             WHERE bi.kind = 'phone' AND bi.user_id = b.id AND strpos(bi.value, v_digits) > 0))))
      AND (p_gender IS NULL OR b.gender = p_gender)
      AND (p_country IS NULL OR upper(b.country) = upper(p_country))
      AND (p_verification IS NULL OR b.verification_status = p_verification)
      AND (p_account_status IS NULL OR b.account_status = p_account_status)
      AND (p_reported IS NULL
           OR (p_reported = 'open' AND b.open_reports > 0)
           OR (p_reported = 'any' AND b.total_reports > 0))
    ORDER BY
        CASE WHEN p_sort = 'oldest' THEN b.created_at END ASC,
        CASE WHEN p_sort = 'reports' THEN b.open_reports END DESC,
        b.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. FICHE UTILISATEUR
--    Ajouts : téléphone, appareils, téléphones bloqués, nombre d'avertissements,
--    totaux (dépenses en appels et cadeaux, gains), cadeaux reçus.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_user(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_user auth.users;
    v_result JSONB;
    v_calls JSONB := '[]'::JSONB;
    v_transactions JSONB := '[]'::JSONB;
    v_gifts JSONB := '[]'::JSONB;
    v_summary JSONB := '{}'::JSONB;
    -- hasard_intro / hasard_minute : appels Hasard facturés par la production (process_call_billing_tick)
    v_call_types TEXT[] := ARRAY['call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final', 'hasard_intro', 'hasard_minute'];
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF v_profile.id IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_user FROM auth.users WHERE id = p_user_id;

    IF to_regclass('public.call_sessions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(c ORDER BY c->>'created_at' DESC), '[]'::JSONB) INTO v_calls
        FROM (
            SELECT jsonb_build_object(
                'id', cs.id,
                'created_at', cs.created_at,
                'started_at', cs.started_at,
                'ended_at', cs.ended_at,
                'status', cs.status,
                'call_type', cs.call_type,
                'duration_seconds', COALESCE(cs.duration_seconds, 0),
                'total_cost', COALESCE(cs.total_cost, 0),
                'is_caller', cs.caller_id = p_user_id,
                'partner_id', CASE WHEN cs.caller_id = p_user_id THEN cs.receiver_id ELSE cs.caller_id END,
                'partner_name', pp.first_name
            ) AS c
            FROM public.call_sessions cs
            LEFT JOIN public.profiles pp ON pp.id = CASE WHEN cs.caller_id = p_user_id THEN cs.receiver_id ELSE cs.caller_id END
            WHERE cs.caller_id = p_user_id OR cs.receiver_id = p_user_id
            ORDER BY cs.created_at DESC
            LIMIT 50
        ) t;

        SELECT v_summary || jsonb_build_object(
            'calls_count', count(*) FILTER (WHERE started_at IS NOT NULL),
            'call_seconds', COALESCE(sum(duration_seconds), 0))
        INTO v_summary
        FROM public.call_sessions
        WHERE caller_id = p_user_id OR receiver_id = p_user_id;
    END IF;

    IF to_regclass('public.transactions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(x ORDER BY x->>'created_at' DESC), '[]'::JSONB) INTO v_transactions
        FROM (
            SELECT to_jsonb(t) || jsonb_build_object('is_payer', t.payer_id = p_user_id) AS x
            FROM public.transactions t
            WHERE (t.payer_id = p_user_id AND t.type <> 'gift_received')
               OR (t.payee_id = p_user_id AND t.type NOT IN ('gift_sent'))
            ORDER BY t.created_at DESC
            LIMIT 50
        ) t;

        -- Cadeaux reçus (une seule ligne par cadeau : « gift » ou « gift_received »)
        SELECT COALESCE(jsonb_agg(g ORDER BY g->>'created_at' DESC), '[]'::JSONB) INTO v_gifts
        FROM (
            SELECT jsonb_build_object(
                'id', t.id,
                'created_at', t.created_at,
                'sender_id', t.payer_id,
                'sender_name', sp.first_name,
                'amount', t.amount,
                'earnings', t.payee_earnings,
                'description', t.description
            ) AS g
            FROM public.transactions t
            LEFT JOIN public.profiles sp ON sp.id = t.payer_id
            WHERE t.payee_id = p_user_id AND t.payer_id <> p_user_id AND t.type IN ('gift', 'gift_received')
            ORDER BY t.created_at DESC
            LIMIT 50
        ) t;

        SELECT v_summary || jsonb_build_object(
            'spent_calls', COALESCE(sum(amount) FILTER (WHERE payer_id = p_user_id AND type = ANY (v_call_types)), 0),
            'spent_gifts', COALESCE(sum(amount) FILTER (WHERE payer_id = p_user_id AND payee_id <> p_user_id AND type IN ('gift', 'gift_sent')), 0),
            'gifts_sent_count', count(*) FILTER (WHERE payer_id = p_user_id AND payee_id <> p_user_id AND type IN ('gift', 'gift_sent')),
            'earned_calls', COALESCE(sum(payee_earnings) FILTER (WHERE payee_id = p_user_id AND payer_id <> p_user_id AND type = ANY (v_call_types)), 0),
            'earned_gifts', COALESCE(sum(payee_earnings) FILTER (WHERE payee_id = p_user_id AND payer_id <> p_user_id AND type IN ('gift', 'gift_received')), 0),
            'gifts_received_count', count(*) FILTER (WHERE payee_id = p_user_id AND payer_id <> p_user_id AND type IN ('gift', 'gift_received')),
            'admin_credits', COALESCE(sum(amount) FILTER (WHERE payee_id = p_user_id AND type = 'admin_credit'), 0))
        INTO v_summary
        FROM public.transactions
        WHERE payer_id = p_user_id OR payee_id = p_user_id;
    END IF;

    SELECT jsonb_build_object(
        'profile', to_jsonb(v_profile),
        'email', v_user.email,
        'phone', NULLIF(v_user.phone::TEXT, ''),
        'provider', v_user.raw_app_meta_data->>'provider',
        'signed_up_at', v_user.created_at,
        'last_sign_in_at', v_user.last_sign_in_at,
        'is_admin', EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p_user_id),
        'account_status', CASE
            WHEN v_profile.account_status = 'banned' THEN 'banned'
            WHEN v_profile.account_status = 'suspended' AND (v_profile.suspended_until IS NULL OR v_profile.suspended_until > NOW()) THEN 'suspended'
            ELSE 'active' END,
        'verification', (SELECT to_jsonb(v) FROM public.profile_verifications v WHERE v.user_id = p_user_id),
        'photos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', ph.id, 'storage_path', ph.storage_path, 'thumb_path', ph.thumb_path,
                'status', ph.status, 'position', ph.position, 'created_at', ph.created_at
            ) ORDER BY ph.position)
            FROM public.profile_photos ph WHERE ph.user_id = p_user_id AND ph.status = 'ready'), '[]'::JSONB),
        'sanctions', COALESCE((
            SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC)
            FROM (SELECT * FROM public.account_sanctions WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 30) s), '[]'::JSONB),
        'warnings_count', (SELECT count(*) FROM public.account_sanctions WHERE user_id = p_user_id AND kind = 'warning'),
        'reports_received', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'resolution', r.resolution,
                'created_at', r.created_at, 'call_session_id', r.call_session_id,
                'reporter_id', r.reporter_id, 'reporter_name', rp.first_name
            ) ORDER BY r.created_at DESC)
            FROM public.reports r LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
            WHERE r.reported_id = p_user_id), '[]'::JSONB),
        'reports_made', (SELECT count(*) FROM public.reports r WHERE r.reporter_id = p_user_id),
        'calls', v_calls,
        'transactions', v_transactions,
        'gifts_received', v_gifts,
        'summary', v_summary,
        'devices', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'device_id', d.device_id,
                'user_agent', d.user_agent,
                'first_seen_at', d.first_seen_at,
                'last_seen_at', d.last_seen_at,
                'banned', EXISTS (SELECT 1 FROM public.banned_identifiers b
                                  WHERE b.kind = 'device' AND b.value = d.device_id AND b.lifted_at IS NULL),
                'other_accounts', (SELECT count(*) FROM public.user_devices o WHERE o.device_id = d.device_id AND o.user_id <> p_user_id)
            ) ORDER BY d.last_seen_at DESC)
            FROM (SELECT * FROM public.user_devices WHERE user_id = p_user_id ORDER BY last_seen_at DESC LIMIT 20) d), '[]'::JSONB),
        'banned_phones', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('value', b.value, 'created_at', b.created_at) ORDER BY b.created_at DESC)
            FROM public.banned_identifiers b
            WHERE b.user_id = p_user_id AND b.kind = 'phone' AND b.lifted_at IS NULL), '[]'::JSONB),
        'credit_adjustments', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('created_at', l.created_at, 'reason', l.reason, 'details', l.details, 'admin', l.admin_label)
                   ORDER BY l.created_at DESC)
            FROM public.admin_logs l WHERE l.target_user_id = p_user_id AND l.action = 'adjust_credits'), '[]'::JSONB),
        'logs', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('created_at', l.created_at, 'action', l.action, 'reason', l.reason,
                   'details', l.details, 'admin', l.admin_label) ORDER BY l.created_at DESC)
            FROM (SELECT * FROM public.admin_logs WHERE target_user_id = p_user_id ORDER BY created_at DESC LIMIT 50) l), '[]'::JSONB)
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. DROITS : appelables par les membres connectés, mais chaque fonction refuse les non-admins
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_fn TEXT;
BEGIN
    FOREACH v_fn IN ARRAY ARRAY[
        'public.admin_set_account_status(UUID, TEXT, TEXT, INTEGER, UUID, TEXT, BOOLEAN)',
        'public.admin_adjust_credits(UUID, INTEGER, TEXT, TEXT)',
        'public.admin_list_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT)',
        'public.admin_get_user(UUID)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_fn);
    END LOOP;
END $$;

-- admin_grant_tokens reste interdite depuis le navigateur (seule la clé serveur peut l'appeler)
REVOKE ALL ON FUNCTION public.admin_grant_tokens(UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 8. VÉRIFICATIONS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.user_devices') IS NULL OR to_regclass('public.banned_identifiers') IS NULL THEN
        RAISE EXCEPTION 'Tables de la liste noire manquantes.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_admin_logs') THEN
        RAISE EXCEPTION 'Protection du journal manquante.';
    END IF;
    IF to_regprocedure('public.admin_set_account_status(uuid, text, text, integer, uuid, text, boolean)') IS NULL
       OR to_regprocedure('public.admin_list_users(text, text, text, text, text, text, integer, integer, text)') IS NULL
       OR to_regprocedure('public.get_my_account_status(text)') IS NULL
       OR to_regprocedure('public.register_device(text, text)') IS NULL THEN
        RAISE EXCEPTION 'Fonctions de l''étape 2 manquantes.';
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';

-- Résumé
SELECT
    (SELECT count(*) FROM public.admin_users WHERE role = 'admin') AS comptes_admin,
    (SELECT count(*) FROM public.banned_identifiers WHERE lifted_at IS NULL) AS identifiants_bloques,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_admin_logs') AS journal_protege_5_ans,
    (SELECT pg_get_constraintdef(oid) LIKE '%admin_credit%' FROM pg_constraint
      WHERE conname = 'transactions_type_check' LIMIT 1) AS ajout_de_tokens_autorise;
