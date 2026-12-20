-- ==============================================================================
-- KAREA - PARRAINAGE DES FEMMES (PAGE « INVITER »)
-- Fichier : supabase/sql/parrainage_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Chaque femme vérifiée a un code d'invitation unique (table « referral_codes »), créé la
--     première fois qu'elle ouvre sa page Inviter (get_my_invite).
--  2. Une nouvelle femme qui s'inscrit avec ce code devient sa filleule (table « referrals ») :
--     le code est lu UNE SEULE FOIS, au moment où son profil est créé (déclencheur sur profiles).
--     Après, plus aucun moyen d'ajouter ou de changer de marraine. Une seule marraine par personne,
--     jamais soi-même, et le code doit appartenir à une femme vérifiée.
--  3. Le parrainage compte quand la filleule est vérifiée : la date est notée à ce moment-là.
--  4. Pendant « referral_bonus_days » jours (90 au départ) après cette vérification, la marraine
--     reçoit « referral_bonus_percent » % (5 au départ) des crédits gagnés par sa filleule en appels
--     et en cadeaux (mêmes lignes que les niveaux). Payé par Karea : rien n'est retiré à la filleule.
--     Les fractions sont gardées de côté : seuls des crédits entiers sont ajoutés à la marraine.
--     Pas de bonus si la marraine est bannie ou n'est plus vérifiée.
--  5. Les bonus sont enregistrés à part (table « referral_bonuses », « bonus parrainage »), JAMAIS
--     dans « transactions » : ils ne comptent ni pour les niveaux ni pour les tâches.
--  6. Les deux réglages sont dans app_config (Admin › Réglages). S'ils manquent : aucun bonus.
--  7. Admin › Finances : case « Bonus parrainage » (admin_referral_stats).
--
-- Aucune fonction de facturation, d'appel, de cadeau ou de retrait n'est modifiée. Le bonus est
-- calculé par un déclencheur séparé sur « transactions » : en cas d'erreur, il saute le bonus et
-- laisse l'appel ou le cadeau se faire normalement.
-- Script ré-exécutable : les réglages déjà modifiés dans l'admin sont conservés.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'earned_tokens'),
        ('profiles', 'account_status'), ('profiles', 'updated_at'),
        ('transactions', 'id'), ('transactions', 'payer_id'), ('transactions', 'payee_id'),
        ('transactions', 'payee_earnings'), ('transactions', 'type'), ('transactions', 'created_at'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'raw_user_meta_data') THEN
        RAISE EXCEPTION 'Arrêt : colonne auth.users.raw_user_meta_data introuvable. Rien n''a été modifié.';
    END IF;

    IF (SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'id') <> 'uuid' THEN
        RAISE EXCEPTION 'Arrêt : transactions.id n''est pas un UUID. Rien n''a été modifié.';
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_admin()', 'public._config_numeric(text)',
                      'public._female_level_week(timestamp with time zone)', 'public._female_week_bound(date)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (Admin › Réglages ; une valeur déjà modifiée n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('referral_bonus_percent', '5'::JSONB,
     'Bonus parrainage : pourcentage des crédits gagnés par une filleule (appels et cadeaux) versé en plus à sa marraine, payé par Karea'),
    ('referral_bonus_days', '90'::JSONB,
     'Bonus parrainage : nombre de jours après la vérification de la filleule pendant lesquels sa marraine reçoit le bonus')
ON CONFLICT (key) DO NOTHING;

-- Lecture des deux réglages : clé absente ou invalide = 0 = aucun bonus (rien d'écrit en dur)
CREATE OR REPLACE FUNCTION public._referral_bonus_percent()
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT LEAST(100, GREATEST(0, COALESCE(public._config_numeric('referral_bonus_percent'), 0)));
$$;

CREATE OR REPLACE FUNCTION public._referral_bonus_days()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT LEAST(36500, GREATEST(0, COALESCE(round(public._config_numeric('referral_bonus_days')), 0)))::INTEGER;
$$;

-- ------------------------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------------------------
-- Code d'invitation de chaque marraine (un seul par femme, jamais réutilisé)
CREATE TABLE IF NOT EXISTS public.referral_codes (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9]{4,12}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_referral_code UNIQUE (code)
);

-- Une ligne par filleule : la clé primaire sur la filleule garantit UNE SEULE marraine
CREATE TABLE IF NOT EXISTS public.referrals (
    referee_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Vérification de la filleule : le parrainage compte et les jours de bonus partent de là
    verified_at TIMESTAMPTZ,
    -- Bonus exact (avec décimales) et crédits entiers déjà ajoutés à la marraine
    bonus_accrued NUMERIC(14, 4) NOT NULL DEFAULT 0 CHECK (bonus_accrued >= 0),
    bonus_credited BIGINT NOT NULL DEFAULT 0 CHECK (bonus_credited >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_referral_not_self CHECK (referrer_id <> referee_id)
);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals (referrer_id);

-- « Bonus parrainage » : une ligne par gain de filleule ayant donné un bonus.
-- Pas de clé étrangère : l'historique des finances reste même si un compte est supprimé.
CREATE TABLE IF NOT EXISTS public.referral_bonuses (
    id BIGSERIAL PRIMARY KEY,
    transaction_id UUID NOT NULL,
    referrer_id UUID NOT NULL,
    referee_id UUID NOT NULL,
    source_type TEXT NOT NULL,
    source_amount NUMERIC(14, 4) NOT NULL,
    percent NUMERIC(7, 3) NOT NULL,
    bonus_amount NUMERIC(14, 4) NOT NULL,
    -- Crédits entiers réellement ajoutés à la marraine à ce moment-là (0 tant que les fractions n'atteignent pas 1)
    credited_tokens BIGINT NOT NULL DEFAULT 0 CHECK (credited_tokens >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_referral_bonus_transaction UNIQUE (transaction_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_bonuses_referrer ON public.referral_bonuses (referrer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_referral_bonuses_created ON public.referral_bonuses (created_at);

-- Lecture réservée à l'équipe ; les membres passent par les fonctions ci-dessous
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_bonuses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Codes d'invitation : lecture par l'équipe" ON public.referral_codes;
CREATE POLICY "Codes d'invitation : lecture par l'équipe"
ON public.referral_codes FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Parrainages : lecture par l'équipe" ON public.referrals;
CREATE POLICY "Parrainages : lecture par l'équipe"
ON public.referrals FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Bonus parrainage : lecture par l'équipe" ON public.referral_bonuses;
CREATE POLICY "Bonus parrainage : lecture par l'équipe"
ON public.referral_bonuses FOR SELECT TO authenticated USING (public.is_admin());

REVOKE ALL ON public.referral_codes FROM anon, authenticated;
REVOKE ALL ON public.referrals FROM anon, authenticated;
REVOKE ALL ON public.referral_bonuses FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.referral_bonuses_id_seq FROM anon, authenticated;
GRANT SELECT ON public.referral_codes TO authenticated;
GRANT SELECT ON public.referrals TO authenticated;
GRANT SELECT ON public.referral_bonuses TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. CODES D'INVITATION
-- ------------------------------------------------------------------------------
-- Code tel que saisi (espaces, tirets, minuscules) → forme enregistrée, ou NULL s'il est invalide
CREATE OR REPLACE FUNCTION public._normalize_invite_code(p_code TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT CASE WHEN c ~ '^[A-Z0-9]{4,12}$' THEN c END
    FROM (SELECT upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g')) AS c) x;
$$;

-- Marraine possible pour ce code : femme vérifiée, non bannie (NULL sinon)
CREATE OR REPLACE FUNCTION public._invite_code_owner(p_code TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT rc.user_id
    FROM public.referral_codes rc
    JOIN public.profiles p ON p.id = rc.user_id
    WHERE rc.code = public._normalize_invite_code(p_code)
      AND p.gender = 'female'
      AND p.is_verified
      AND p.account_status <> 'banned';
$$;

-- Code de la femme, créé s'il n'existe pas encore (6 caractères sans 0/O, 1/I/L)
CREATE OR REPLACE FUNCTION public._ensure_invite_code(p_user UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_code TEXT;
    v_try INTEGER := 0;
BEGIN
    SELECT code INTO v_code FROM public.referral_codes WHERE user_id = p_user;
    WHILE v_code IS NULL LOOP
        v_try := v_try + 1;
        IF v_try > 50 THEN
            RAISE EXCEPTION 'KAREA_INVITE_CODE_FAILED';
        END IF;
        SELECT string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::INTEGER, 1), '')
        INTO v_code FROM generate_series(1, 6);
        INSERT INTO public.referral_codes (user_id, code) VALUES (p_user, v_code)
        ON CONFLICT DO NOTHING;
        -- Code déjà pris par une autre femme : on recommence ; déjà créé pour elle entre-temps : on le relit
        SELECT code INTO v_code FROM public.referral_codes WHERE user_id = p_user;
    END LOOP;
    RETURN v_code;
END;
$$;

-- Formulaire d'inscription : le code existe-t-il ? (oui / non, rien d'autre ; ouvert sans compte)
CREATE OR REPLACE FUNCTION public.check_invite_code(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._invite_code_owner(p_code) IS NOT NULL;
$$;

-- ------------------------------------------------------------------------------
-- 4. INSCRIPTION : le code est lu une seule fois, à la création du profil
-- ------------------------------------------------------------------------------
-- L'application place le code dans les métadonnées du compte (« invite_code ») avant de créer
-- le profil. Ce déclencheur ne bloque jamais la création du profil.
CREATE OR REPLACE FUNCTION public._referral_attach_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code TEXT;
    v_referrer UUID;
BEGIN
    BEGIN
        SELECT public._normalize_invite_code(u.raw_user_meta_data->>'invite_code') INTO v_code
        FROM auth.users u WHERE u.id = NEW.id;
        IF v_code IS NULL THEN
            RETURN NULL;
        END IF;
        v_referrer := public._invite_code_owner(v_code);
        IF v_referrer IS NULL OR v_referrer = NEW.id THEN
            RETURN NULL;
        END IF;
        INSERT INTO public.referrals (referee_id, referrer_id, code)
        VALUES (NEW.id, v_referrer, v_code)
        ON CONFLICT (referee_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA parrainage : code ignoré pour % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_attach_on_signup ON public.profiles;
CREATE TRIGGER trg_referral_attach_on_signup
AFTER INSERT ON public.profiles
FOR EACH ROW
WHEN (NEW.gender = 'female')
EXECUTE FUNCTION public._referral_attach_on_signup();

-- ------------------------------------------------------------------------------
-- 5. VÉRIFICATION DE LA FILLEULE : le parrainage compte à partir de là
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._referral_mark_verified()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        UPDATE public.referrals
        SET verified_at = NOW(), updated_at = NOW()
        WHERE referee_id = NEW.id AND verified_at IS NULL;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA parrainage : vérification non notée pour % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_mark_verified ON public.profiles;
CREATE TRIGGER trg_referral_mark_verified
AFTER UPDATE OF is_verified ON public.profiles
FOR EACH ROW
WHEN (NEW.is_verified IS TRUE AND OLD.is_verified IS DISTINCT FROM TRUE)
EXECUTE FUNCTION public._referral_mark_verified();

-- ------------------------------------------------------------------------------
-- 6. BONUS : à chaque gain d'une filleule (appel, Hasard, cadeau reçu)
-- ------------------------------------------------------------------------------
-- Mêmes lignes que les niveaux (_female_week_credits). Rien n'est retiré à la filleule.
-- Les fonctions de facturation laissent « karea.internal_billing » actif après leur passage :
-- sa valeur est remise exactement comme avant, pour ne rien changer à la suite de la facturation.
CREATE OR REPLACE FUNCTION public._referral_bonus_on_earning()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ref public.referrals;
    v_at TIMESTAMPTZ := COALESCE(NEW.created_at, NOW());
    v_percent NUMERIC;
    v_days INTEGER;
    v_bonus NUMERIC;
    v_bonus_id BIGINT;
    v_accrued NUMERIC;
    v_credited BIGINT;
    v_credit BIGINT;
    v_prev_flag TEXT;
BEGIN
    -- Cas le plus courant (pas de marraine) : on s'arrête tout de suite
    IF NOT EXISTS (SELECT 1 FROM public.referrals WHERE referee_id = NEW.payee_id AND verified_at IS NOT NULL) THEN
        RETURN NULL;
    END IF;

    BEGIN
        v_percent := public._referral_bonus_percent();
        v_days := public._referral_bonus_days();
        IF v_percent <= 0 OR v_days <= 0 THEN
            RETURN NULL;
        END IF;

        SELECT * INTO v_ref FROM public.referrals WHERE referee_id = NEW.payee_id FOR UPDATE;
        IF v_ref.referee_id IS NULL OR v_ref.verified_at IS NULL
           OR v_at < v_ref.verified_at
           OR v_at >= v_ref.verified_at + make_interval(days => v_days) THEN
            RETURN NULL;
        END IF;

        -- Marraine encore vérifiée et non bannie
        IF NOT EXISTS (SELECT 1 FROM public.profiles
                       WHERE id = v_ref.referrer_id AND gender = 'female' AND is_verified
                         AND account_status <> 'banned') THEN
            RETURN NULL;
        END IF;

        v_bonus := round(NEW.payee_earnings * v_percent / 100, 4);
        IF v_bonus <= 0 THEN
            RETURN NULL;
        END IF;

        -- Une seule fois par gain
        INSERT INTO public.referral_bonuses
            (transaction_id, referrer_id, referee_id, source_type, source_amount, percent, bonus_amount, created_at)
        VALUES (NEW.id, v_ref.referrer_id, NEW.payee_id, NEW.type, NEW.payee_earnings, v_percent, v_bonus, v_at)
        ON CONFLICT (transaction_id) DO NOTHING
        RETURNING id INTO v_bonus_id;
        IF v_bonus_id IS NULL THEN
            RETURN NULL;
        END IF;

        UPDATE public.referrals
        SET bonus_accrued = bonus_accrued + v_bonus, updated_at = NOW()
        WHERE referee_id = NEW.payee_id
        RETURNING bonus_accrued, bonus_credited INTO v_accrued, v_credited;

        -- Seuls des crédits entiers sont ajoutés ; les fractions attendent le prochain gain
        v_credit := floor(v_accrued)::BIGINT - v_credited;
        IF v_credit > 0 THEN
            v_prev_flag := current_setting('karea.internal_billing', true);
            PERFORM set_config('karea.internal_billing', 'true', true);
            UPDATE public.profiles
            SET earned_tokens = COALESCE(earned_tokens, 0) + v_credit, updated_at = NOW()
            WHERE id = v_ref.referrer_id;
            PERFORM set_config('karea.internal_billing', COALESCE(v_prev_flag, ''), true);

            UPDATE public.referrals SET bonus_credited = bonus_credited + v_credit WHERE referee_id = NEW.payee_id;
            UPDATE public.referral_bonuses SET credited_tokens = v_credit WHERE id = v_bonus_id;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        -- Jamais bloquer un appel ou un cadeau à cause du bonus
        RAISE WARNING 'KAREA parrainage : bonus non versé pour la transaction % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_bonus_on_earning ON public.transactions;
CREATE TRIGGER trg_referral_bonus_on_earning
AFTER INSERT ON public.transactions
FOR EACH ROW
WHEN (NEW.payee_earnings > 0
      AND NEW.payer_id <> NEW.payee_id
      AND NEW.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final',
                       'hasard_intro', 'hasard_minute', 'gift', 'gift_received'))
EXECUTE FUNCTION public._referral_bonus_on_earning();

-- ------------------------------------------------------------------------------
-- 7. PAGE INVITER (femmes)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_invite()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_days INTEGER := public._referral_bonus_days();
    v_week DATE := public._female_level_week(NOW());
    v_base JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
    IF v_profile.id IS NULL OR v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    v_base := jsonb_build_object('percent', public._referral_bonus_percent(), 'days', v_days);
    -- Pas encore vérifiée : pas de code (il apparaîtra après la vérification)
    IF NOT COALESCE(v_profile.is_verified, FALSE) THEN
        RETURN v_base || jsonb_build_object('verified', FALSE);
    END IF;

    RETURN v_base || jsonb_build_object(
        'verified', TRUE,
        'code', public._ensure_invite_code(v_uid),
        'verified_count', (SELECT count(*) FROM public.referrals WHERE referrer_id = v_uid AND verified_at IS NOT NULL),
        'pending_count', (SELECT count(*) FROM public.referrals WHERE referrer_id = v_uid AND verified_at IS NULL),
        'active_count', (SELECT count(*) FROM public.referrals
                         WHERE referrer_id = v_uid AND verified_at IS NOT NULL
                           AND NOW() < verified_at + make_interval(days => v_days)),
        'week_start', v_week,
        'week_bonus', (SELECT COALESCE(sum(credited_tokens), 0) FROM public.referral_bonuses
                       WHERE referrer_id = v_uid AND created_at >= public._female_week_bound(v_week)),
        'total_bonus', (SELECT COALESCE(sum(credited_tokens), 0) FROM public.referral_bonuses
                        WHERE referrer_id = v_uid));
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. ADMIN › FINANCES : case « Bonus parrainage »
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_referral_stats(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := CASE WHEN p_days IN (7, 30) THEN p_days ELSE 30 END;
    v_bonus_days INTEGER := public._referral_bonus_days();
    v_start TIMESTAMPTZ;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    -- Même début de période que les autres chiffres des Finances (admin_finance_stats)
    v_start := date_trunc('day', NOW()) - make_interval(days => v_days - 1);

    RETURN jsonb_build_object(
        'days', v_days,
        'percent', public._referral_bonus_percent(),
        'bonus_days', v_bonus_days,
        'total_credits', (SELECT COALESCE(sum(credited_tokens), 0) FROM public.referral_bonuses),
        'period_credits', (SELECT COALESCE(sum(credited_tokens), 0) FROM public.referral_bonuses WHERE created_at >= v_start),
        'period_women', (SELECT count(DISTINCT referrer_id) FROM public.referral_bonuses
                         WHERE created_at >= v_start AND credited_tokens > 0),
        'referrals_verified', (SELECT count(*) FROM public.referrals WHERE verified_at IS NOT NULL),
        'referrals_pending', (SELECT count(*) FROM public.referrals WHERE verified_at IS NULL),
        'referrals_active', (SELECT count(*) FROM public.referrals
                             WHERE verified_at IS NOT NULL AND NOW() < verified_at + make_interval(days => v_bonus_days)));
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._referral_bonus_percent() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._referral_bonus_days() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._normalize_invite_code(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._invite_code_owner(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ensure_invite_code(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._referral_attach_on_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._referral_mark_verified() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._referral_bonus_on_earning() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.check_invite_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_invite() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_referral_stats(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_invite_code(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_referral_stats(INTEGER) TO authenticated;

-- ------------------------------------------------------------------------------
-- 10. VÉRIFICATION (une seule ligne : tout doit être à true)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM public.app_config WHERE key IN ('referral_bonus_percent', 'referral_bonus_days')) = 2 AS ok_reglages,
    to_regclass('public.referral_codes') IS NOT NULL
        AND to_regclass('public.referrals') IS NOT NULL
        AND to_regclass('public.referral_bonuses') IS NOT NULL AS ok_tables,
    EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'referrals_pkey')
        AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_referral_not_self') AS ok_une_marraine_pas_soi_meme,
    EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_referral_bonus_transaction') AS ok_un_bonus_par_gain,
    (SELECT count(*) FROM pg_trigger
     WHERE NOT tgisinternal
       AND tgname IN ('trg_referral_attach_on_signup', 'trg_referral_mark_verified', 'trg_referral_bonus_on_earning')) = 3
        AS ok_declencheurs,
    to_regprocedure('public.check_invite_code(text)') IS NOT NULL
        AND to_regprocedure('public.get_my_invite()') IS NOT NULL
        AND to_regprocedure('public.admin_referral_stats(integer)') IS NOT NULL AS ok_fonctions,
    has_function_privilege('anon', 'public.check_invite_code(text)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.get_my_invite()', 'EXECUTE')
        AND NOT has_table_privilege('anon', 'public.referrals', 'SELECT')
        AND NOT has_table_privilege('authenticated', 'public.referrals', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.referral_bonuses', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.referral_codes', 'INSERT')
        AND NOT has_function_privilege('authenticated', 'public._ensure_invite_code(uuid)', 'EXECUTE') AS ok_droits;
