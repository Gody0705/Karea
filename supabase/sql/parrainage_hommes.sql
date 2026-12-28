-- ==============================================================================
-- KAREA - PARRAINAGE DES HOMMES (PROFIL › INVITER)
-- Fichier : supabase/sql/parrainage_hommes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois, APRÈS parrainage_femmes.sql,
-- bonus_bienvenue_femmes.sql, paiements_saspay.sql et parrainage_admin.sql.
--
-- Ce que fait ce script :
--  1. Chaque homme a un code d'invitation (même table « referral_codes » que les femmes : un code
--     n'existe qu'une fois), créé la première fois qu'il ouvre sa page Inviter (get_my_man_invite).
--  2. Un homme peut inviter des hommes et des femmes. Le code est lu UNE SEULE FOIS, à la création
--     du profil (déclencheur sur profiles, comme pour les femmes) : table « man_referrals », une ligne
--     par filleul ou filleule, donc un seul parrain par personne. Le code d'une femme garde le
--     parrainage des femmes, sans aucun changement.
--  3. Un seul parrainage par personne : une femme invitée par un homme ne peut pas avoir de marraine
--     (ni à l'inscription, ni par « Rattacher un code oublié »), et l'inverse.
--  4. Le parrain reçoit « man_referral_bonus_tokens » tokens (100 au départ), une seule fois par
--     filleul ou filleule, sur son solde d'achat (utilisable, jamais retirable) :
--       - filleul : à son premier achat réel SasPay d'au moins « man_referral_min_purchase_tokens »
--         tokens (un achat plus petit ne déclenche rien ; le premier qui atteint le minimum, oui) ;
--       - filleule : après sa vérification ET le contrôle des doublons de visage du bonus de bienvenue
--         (liste privée Face++). Même visage qu'un autre compte : pas de bonus. Contrôle impossible
--         (pas de place de bonus de bienvenue, pas de selfie, pas de seuil Face++, bonus de bienvenue
--         décidé à la main) : « À revoir par l'admin », qui verse ou refuse (motif obligatoire, journal).
--     Pas de bonus si les deux comptes ont un jour utilisé le même appareil (user_devices), si l'un
--     des deux est banni, ou si le réglage vaut 0. Une décision est définitive.
--  5. Bonus enregistrés dans « man_referrals », JAMAIS dans « transactions » : ils ne comptent ni pour
--     les niveaux, ni pour les tâches, ni pour le parrainage des femmes.
--  6. Admin : fiche (admin_get_user_man_referrals), décision « À revoir » (admin_decide_man_referral),
--     liste Finances « Parrainages » avec les parrainages des hommes (admin_list_referrals, nouveau
--     paramètre p_kind) ; « Rattacher un code oublié » refuse une femme qui a déjà un parrain.
--
-- Aucune fonction de paiement, de facturation, de vérification ou du bonus de bienvenue n'est modifiée :
-- tout passe par des déclencheurs séparés, qui ne bloquent jamais un achat ni une vérification.
-- Deux fonctions écrites par parrainage_admin.sql sont remplacées (_admin_referral_attach_check,
-- admin_list_referrals), seulement si leur texte est exactement celui de ce fichier-là (empreinte md5).
-- Si on ré-exécute parrainage_admin.sql plus tard, ré-exécuter ce fichier ensuite.
-- Script ré-exécutable : les réglages déjà modifiés dans l'admin sont conservés.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_hash TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'account_status'),
        ('profiles', 'first_name'), ('profiles', 'token_balance'), ('profiles', 'created_at'), ('profiles', 'updated_at'),
        ('referral_codes', 'user_id'), ('referral_codes', 'code'),
        ('referrals', 'referee_id'), ('referrals', 'referrer_id'),
        ('user_devices', 'user_id'), ('user_devices', 'device_id'),
        ('token_purchases', 'user_id'), ('token_purchases', 'tokens'), ('token_purchases', 'created_at'),
        ('welcome_bonuses', 'user_id'), ('welcome_bonuses', 'status'), ('welcome_bonuses', 'reason'),
        ('welcome_bonuses', 'face_indexed'), ('welcome_bonuses', 'last_error'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description'),
        ('admin_logs', 'action'), ('admin_logs', 'target_user_id'), ('admin_logs', 'admin_label'), ('admin_logs', 'created_at')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_admin()', 'public._is_full_admin()', 'public._admin_log(text,uuid,text,jsonb)',
                      'public._normalize_invite_code(text)', 'public._invite_code_owner(text)',
                      'public._ensure_invite_code(uuid)', 'public._referral_bonus_percent()',
                      'public._referral_bonus_days()', 'public._admin_referral_state(timestamp with time zone,integer)',
                      'public._referral_admin_attach_window()', 'public._referral_real_verified_at(uuid)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(t.name, ', ') INTO v_missing
    FROM (VALUES
        ('trg_referral_attach_on_signup', 'public.profiles'),
        ('trg_referral_mark_verified', 'public.profiles'),
        ('trg_welcome_bonus_on_verified', 'public.profiles'),
        ('trg_referral_bonus_on_earning', 'public.transactions')
    ) AS t(name, tbl)
    WHERE NOT EXISTS (SELECT 1 FROM pg_trigger g
                      WHERE g.tgname = t.name AND g.tgrelid = t.tbl::regclass AND g.tgenabled <> 'D');
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : déclencheurs absents ou désactivés (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Le code d'une femme reste réservé aux femmes vérifiées (sinon un code d'homme y passerait)
    IF position('gender = ''female''' IN pg_get_functiondef('public._invite_code_owner(text)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'Arrêt : _invite_code_owner n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Achats réels seulement dans token_purchases (jamais les paiements de test)
    SELECT string_agg(p.prosrc, ' ') INTO v_hash FROM pg_proc p
    WHERE p.proname = 'saspay_record_result' AND p.pronamespace = 'public'::regnamespace;
    IF v_hash IS NULL OR position('environment = ''live''' IN v_hash) = 0
       OR position('INSERT INTO public.token_purchases' IN v_hash) = 0 THEN
        RAISE EXCEPTION 'Arrêt : saspay_record_result introuvable ou n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Contrôle du visage du bonus de bienvenue : formes attendues (lues, jamais modifiées)
    IF to_regprocedure('public.welcome_bonus_finish_check(uuid,uuid,numeric,numeric,boolean,text)') IS NULL
       OR to_regprocedure('public.welcome_bonus_begin_check(uuid)') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions du contrôle du visage introuvables. Rien n''a été modifié : exécute d''abord bonus_bienvenue_femmes.sql.';
    END IF;
    IF position('''same_face''' IN pg_get_functiondef('public.welcome_bonus_finish_check(uuid,uuid,numeric,numeric,boolean,text)'::regprocedure)) = 0
       OR position('face_indexed = TRUE' IN pg_get_functiondef('public.welcome_bonus_finish_check(uuid,uuid,numeric,numeric,boolean,text)'::regprocedure)) = 0
       OR position('selfie_missing' IN pg_get_functiondef('public.welcome_bonus_begin_check(uuid)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'Arrêt : le contrôle du visage du bonus de bienvenue n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Fonctions de parrainage_admin.sql remplacées plus bas : texte d'origine, ou déjà celui de ce fichier
    SELECT md5(replace(p.prosrc, E'\r', '')) INTO v_hash FROM pg_proc p
    WHERE p.oid = to_regprocedure('public._admin_referral_attach_check(uuid,text)');
    IF v_hash IS NULL THEN
        RAISE EXCEPTION 'Arrêt : _admin_referral_attach_check introuvable. Rien n''a été modifié : exécute d''abord parrainage_admin.sql.';
    END IF;
    IF v_hash NOT IN ('a3e98af964cb8357e43b001932e8a9a7', 'cd1dd53d5db51fd0caf089d1a92aa849') THEN
        RAISE EXCEPTION 'Arrêt : _admin_referral_attach_check a changé depuis parrainage_admin.sql (empreinte %). Rien n''a été modifié : envoie-moi son code actuel.', v_hash;
    END IF;

    SELECT md5(replace(p.prosrc, E'\r', '')) INTO v_hash FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.admin_list_referrals(text,text,integer,integer)');
    IF v_hash IS NOT NULL AND v_hash <> 'c860d61dec3a5e7343ab80582d826dd0' THEN
        RAISE EXCEPTION 'Arrêt : admin_list_referrals a changé depuis parrainage_admin.sql (empreinte %). Rien n''a été modifié : envoie-moi son code actuel.', v_hash;
    END IF;
    IF v_hash IS NULL AND to_regprocedure('public.admin_list_referrals(text,text,integer,integer,text)') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : admin_list_referrals introuvable. Rien n''a été modifié : exécute d''abord parrainage_admin.sql.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (Admin › Réglages ; une valeur déjà modifiée n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('man_referral_bonus_tokens', '100'::JSONB,
     'Parrainage des hommes : tokens ajoutés au solde du parrain, une seule fois par filleul (premier achat) ou filleule (vérifiée, visage contrôlé). 0 = aucun bonus'),
    -- VALEUR DE DÉPART DE L'ACHAT MINIMUM (en tokens) : à confirmer avant d'exécuter
    ('man_referral_min_purchase_tokens', '400'::JSONB,
     'Parrainage des hommes : un achat du filleul d''au moins ce nombre de tokens déclenche le bonus du parrain (le premier qui atteint le minimum). 0 = n''importe quel achat')
ON CONFLICT (key) DO NOTHING;

-- Les deux réglages : nombres entiers positifs ou nuls
CREATE OR REPLACE FUNCTION public.validate_man_referral_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_number NUMERIC;
    v_max NUMERIC := CASE WHEN NEW.key = 'man_referral_bonus_tokens' THEN 100000 ELSE 1000000 END;
BEGIN
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = NEW.key || ' doit être un nombre';
    END IF;
    v_number := (NEW.value #>> '{}')::NUMERIC;
    IF v_number < 0 OR v_number > v_max OR v_number <> trunc(v_number) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = NEW.key || ' doit être un nombre entier entre 0 et ' || v_max;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_man_referral_config ON public.app_config;
CREATE TRIGGER trg_validate_man_referral_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('man_referral_bonus_tokens', 'man_referral_min_purchase_tokens'))
EXECUTE FUNCTION public.validate_man_referral_config();

-- Lecture : clé absente ou invalide = 0 (bonus : aucun ; minimum : n'importe quel achat)
CREATE OR REPLACE FUNCTION public._man_referral_setting(p_key TEXT)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_value JSONB;
BEGIN
    SELECT value INTO v_value FROM public.app_config WHERE key = p_key;
    IF jsonb_typeof(v_value) IS DISTINCT FROM 'number' THEN
        RETURN 0;
    END IF;
    RETURN GREATEST(0, floor((v_value #>> '{}')::NUMERIC))::BIGINT;
EXCEPTION WHEN OTHERS THEN
    RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public._man_referral_bonus_tokens()
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._man_referral_setting('man_referral_bonus_tokens');
$$;

CREATE OR REPLACE FUNCTION public._man_referral_min_purchase_tokens()
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._man_referral_setting('man_referral_min_purchase_tokens');
$$;

-- ------------------------------------------------------------------------------
-- 2. TABLE DES PARRAINAGES DES HOMMES (une ligne par filleul ou filleule)
-- ------------------------------------------------------------------------------
--  status : waiting  = en attente (premier achat, vérification ou contrôle du visage)
--           review   = à revoir par l'admin (contrôle du visage impossible) : reason dit pourquoi
--           rewarded = bonus versé (tokens)
--           no_bonus = pas de bonus, définitif : reason dit pourquoi
CREATE TABLE IF NOT EXISTS public.man_referrals (
    -- Clé primaire sur la personne invitée : UN SEUL parrain par personne
    referee_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    referrer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    referee_gender TEXT NOT NULL CHECK (referee_gender IN ('male', 'female')),
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'review', 'rewarded', 'no_bonus')),
    reason TEXT CHECK (reason IS NULL OR reason IN (
        'same_device', 'banned', 'same_face', 'bonus_off', 'refused_by_admin',
        'no_welcome_check', 'no_selfie', 'no_threshold', 'welcome_same_device', 'welcome_decided_by_admin')),
    tokens BIGINT CHECK (tokens IS NULL OR tokens >= 0),
    -- Moment où la condition est remplie : achat qui atteint le minimum (homme), vérification (femme)
    qualified_at TIMESTAMPTZ,
    purchase_tokens INTEGER,
    decided_at TIMESTAMPTZ,
    decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    decision_reason TEXT CHECK (decision_reason IS NULL OR char_length(decision_reason) <= 500),
    last_error TEXT CHECK (last_error IS NULL OR char_length(last_error) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_man_referral_not_self CHECK (referrer_id <> referee_id)
);

CREATE INDEX IF NOT EXISTS idx_man_referrals_referrer ON public.man_referrals (referrer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_man_referrals_status ON public.man_referrals (status, created_at DESC);

-- Fermée aux membres : tout passe par les fonctions ci-dessous
ALTER TABLE public.man_referrals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.man_referrals FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.man_referrals IS
    'Parrainage des hommes : une ligne par filleul ou filleule. Écrit seulement par les fonctions de parrainage_hommes.sql.';

-- ------------------------------------------------------------------------------
-- 3. CODES D'INVITATION DES HOMMES
-- ------------------------------------------------------------------------------
-- Parrain possible pour ce code : homme non banni (NULL sinon)
CREATE OR REPLACE FUNCTION public._man_invite_code_owner(p_code TEXT)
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
      AND p.gender = 'male'
      AND p.account_status IS DISTINCT FROM 'banned';
$$;

-- Formulaire d'inscription : ce code peut-il servir ? (oui / non, rien d'autre ; ouvert sans compte)
--  homme : code d'un homme ; femme : code d'une femme vérifiée ou d'un homme ; inconnu : l'un ou l'autre
CREATE OR REPLACE FUNCTION public.check_signup_invite_code(p_code TEXT, p_gender TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_gender = 'male' THEN public._man_invite_code_owner(p_code) IS NOT NULL
        ELSE public._invite_code_owner(p_code) IS NOT NULL OR public._man_invite_code_owner(p_code) IS NOT NULL
    END;
$$;

-- ------------------------------------------------------------------------------
-- 4. UN SEUL PARRAINAGE PAR PERSONNE (marraine OU parrain)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._man_referral_guard_referrals()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.man_referrals WHERE referee_id = NEW.referee_id) THEN
        RAISE EXCEPTION 'KAREA_HAS_MAN_REFERRER';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_man_referral_guard_on_referrals ON public.referrals;
CREATE TRIGGER trg_man_referral_guard_on_referrals
BEFORE INSERT ON public.referrals
FOR EACH ROW
EXECUTE FUNCTION public._man_referral_guard_referrals();

CREATE OR REPLACE FUNCTION public._man_referral_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.referrals WHERE referee_id = NEW.referee_id) THEN
        RAISE EXCEPTION 'KAREA_REFERRAL_EXISTS';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_man_referral_guard ON public.man_referrals;
CREATE TRIGGER trg_man_referral_guard
BEFORE INSERT ON public.man_referrals
FOR EACH ROW
EXECUTE FUNCTION public._man_referral_guard();

-- ------------------------------------------------------------------------------
-- 5. INSCRIPTION : le code d'un homme est lu une seule fois, à la création du profil
-- ------------------------------------------------------------------------------
-- Même métadonnée que les femmes (« invite_code »). Ne bloque jamais la création du profil.
CREATE OR REPLACE FUNCTION public._man_referral_attach_on_signup()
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
        v_referrer := public._man_invite_code_owner(v_code);
        IF v_referrer IS NULL OR v_referrer = NEW.id THEN
            RETURN NULL;
        END IF;
        INSERT INTO public.man_referrals (referee_id, referrer_id, code, referee_gender)
        VALUES (NEW.id, v_referrer, v_code, NEW.gender)
        ON CONFLICT (referee_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA parrainage des hommes : code ignoré pour % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_man_referral_attach_on_signup ON public.profiles;
CREATE TRIGGER trg_man_referral_attach_on_signup
AFTER INSERT ON public.profiles
FOR EACH ROW
WHEN (NEW.gender IN ('male', 'female'))
EXECUTE FUNCTION public._man_referral_attach_on_signup();

-- ------------------------------------------------------------------------------
-- 6. DÉCISION DU BONUS (une seule fois, par le serveur)
-- ------------------------------------------------------------------------------
-- Les deux comptes ont-ils un jour utilisé le même appareil ?
CREATE OR REPLACE FUNCTION public._man_referral_shared_device(p_a UUID, p_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_devices a
        JOIN public.user_devices b ON b.device_id = a.device_id
        WHERE a.user_id = p_a AND b.user_id = p_b
    );
$$;

-- Résultat du contrôle des doublons de visage (bonus de bienvenue, liste privée Face++) pour une femme :
--  'clean'     : visage ajouté à la liste, aucun autre compte n'a ce visage
--  'same_face' : même visage qu'un autre compte
--  'pending'   : contrôle pas encore fait (il tourne à sa prochaine ouverture de l'appli)
--  sinon, contrôle impossible : 'no_welcome_check' (aucun bonus de bienvenue réservé : plus de place),
--  'no_selfie', 'no_threshold' (Face++ sans seuil), 'welcome_same_device' (bloqué avant le contrôle),
--  'welcome_decided_by_admin' (versé ou refusé à la main, sans contrôle)
CREATE OR REPLACE FUNCTION public._man_referral_face_outcome(p_user_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_w public.welcome_bonuses;
BEGIN
    SELECT * INTO v_w FROM public.welcome_bonuses WHERE user_id = p_user_id;
    IF v_w.user_id IS NULL OR v_w.status = 'not_eligible' THEN
        RETURN 'no_welcome_check';
    END IF;
    IF v_w.status = 'blocked' AND v_w.reason = 'same_face' THEN
        RETURN 'same_face';
    END IF;
    IF v_w.face_indexed THEN
        RETURN 'clean';
    END IF;
    IF v_w.status = 'pending' THEN
        IF v_w.last_error = 'selfie_missing' THEN
            RETURN 'no_selfie';
        END IF;
        IF v_w.last_error LIKE 'admin_review:%' THEN
            RETURN 'no_threshold';
        END IF;
        RETURN 'pending';
    END IF;
    IF v_w.status = 'blocked' THEN
        RETURN 'welcome_same_device';
    END IF;
    RETURN 'welcome_decided_by_admin';
END;
$$;

-- Ajoute les tokens au solde d'achat du parrain (même verrou interne que les autres crédits)
CREATE OR REPLACE FUNCTION public._man_referral_credit(p_user_id UUID, p_tokens BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prev_flag TEXT := current_setting('karea.internal_billing', true);
    v_id UUID;
BEGIN
    PERFORM set_config('karea.internal_billing', 'true', true);
    UPDATE public.profiles
    SET token_balance = COALESCE(token_balance, 0) + p_tokens, updated_at = NOW()
    WHERE id = p_user_id AND gender = 'male'
    RETURNING id INTO v_id;
    PERFORM set_config('karea.internal_billing', COALESCE(v_prev_flag, ''), true);
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRER_INVALID';
    END IF;
END;
$$;

-- Regarde où en est un parrainage et décide quand c'est le moment. Renvoie le statut.
-- Appelée par les déclencheurs (achat, vérification, contrôle du visage) ; ne décide qu'une fois.
CREATE OR REPLACE FUNCTION public._man_referral_evaluate(p_referee UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.man_referrals;
    v_referee public.profiles;
    v_referrer public.profiles;
    v_qualified_at TIMESTAMPTZ;
    v_purchase INTEGER;
    v_face TEXT;
    v_bonus BIGINT;
    v_reason TEXT;
BEGIN
    SELECT * INTO v_row FROM public.man_referrals WHERE referee_id = p_referee FOR UPDATE;
    IF v_row.referee_id IS NULL OR v_row.status <> 'waiting' THEN
        RETURN v_row.status;
    END IF;
    SELECT * INTO v_referee FROM public.profiles WHERE id = v_row.referee_id;
    SELECT * INTO v_referrer FROM public.profiles WHERE id = v_row.referrer_id;

    IF v_row.referee_gender = 'male' THEN
        -- Premier achat réel qui atteint le minimum (un achat plus petit ne compte pas)
        SELECT tp.created_at, tp.tokens INTO v_qualified_at, v_purchase
        FROM public.token_purchases tp
        WHERE tp.user_id = v_row.referee_id
          AND tp.created_at >= v_row.created_at
          AND tp.tokens >= public._man_referral_min_purchase_tokens()
        ORDER BY tp.created_at
        LIMIT 1;
        IF v_qualified_at IS NULL THEN
            RETURN 'waiting';
        END IF;
    ELSE
        IF v_referee.is_verified IS NOT TRUE THEN
            RETURN 'waiting';
        END IF;
        v_qualified_at := COALESCE(v_row.qualified_at, NOW());
        v_face := public._man_referral_face_outcome(v_row.referee_id);
        IF v_face = 'pending' THEN
            UPDATE public.man_referrals SET qualified_at = v_qualified_at, updated_at = NOW()
            WHERE referee_id = v_row.referee_id AND qualified_at IS NULL;
            RETURN 'waiting';
        END IF;
    END IF;

    -- La condition est remplie : règles communes
    v_bonus := public._man_referral_bonus_tokens();
    IF v_bonus <= 0 THEN
        v_reason := 'bonus_off';
    ELSIF v_referee.account_status = 'banned' OR v_referrer.account_status = 'banned' THEN
        v_reason := 'banned';
    ELSIF public._man_referral_shared_device(v_row.referrer_id, v_row.referee_id) THEN
        v_reason := 'same_device';
    ELSIF v_face = 'same_face' THEN
        v_reason := 'same_face';
    END IF;

    IF v_reason IS NOT NULL THEN
        UPDATE public.man_referrals
        SET status = 'no_bonus', reason = v_reason, qualified_at = v_qualified_at, purchase_tokens = v_purchase,
            decided_at = NOW(), last_error = NULL, updated_at = NOW()
        WHERE referee_id = v_row.referee_id;
        RETURN 'no_bonus';
    END IF;

    -- Contrôle du visage impossible : l'admin décide
    IF v_face IS NOT NULL AND v_face <> 'clean' THEN
        UPDATE public.man_referrals
        SET status = 'review', reason = v_face, qualified_at = v_qualified_at, last_error = NULL, updated_at = NOW()
        WHERE referee_id = v_row.referee_id;
        RETURN 'review';
    END IF;

    PERFORM public._man_referral_credit(v_row.referrer_id, v_bonus);
    UPDATE public.man_referrals
    SET status = 'rewarded', reason = NULL, tokens = v_bonus, qualified_at = v_qualified_at,
        purchase_tokens = v_purchase, decided_at = NOW(), last_error = NULL, updated_at = NOW()
    WHERE referee_id = v_row.referee_id;
    RETURN 'rewarded';
END;
$$;

-- Erreur dans un déclencheur : notée sur le parrainage, jamais bloquante
CREATE OR REPLACE FUNCTION public._man_referral_evaluate_safely(p_referee UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        PERFORM public._man_referral_evaluate(p_referee);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA parrainage des hommes : décision reportée pour % (%)', p_referee, SQLERRM;
        BEGIN
            UPDATE public.man_referrals SET last_error = left(SQLERRM, 300), updated_at = NOW()
            WHERE referee_id = p_referee AND status = 'waiting';
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END;
END;
$$;

-- Achat réel d'un filleul (inséré par saspay_record_result, paiements réels seulement)
CREATE OR REPLACE FUNCTION public._man_referral_on_purchase()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.man_referrals
               WHERE referee_id = NEW.user_id AND status = 'waiting' AND referee_gender = 'male') THEN
        PERFORM public._man_referral_evaluate_safely(NEW.user_id);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_man_referral_on_purchase ON public.token_purchases;
CREATE TRIGGER trg_man_referral_on_purchase
AFTER INSERT ON public.token_purchases
FOR EACH ROW
WHEN (NEW.user_id IS NOT NULL)
EXECUTE FUNCTION public._man_referral_on_purchase();

-- Vérification d'une filleule. Nom en « zz » : passe APRÈS trg_welcome_bonus_on_verified (ordre
-- alphabétique), donc la place de bonus de bienvenue est déjà réservée ou non.
CREATE OR REPLACE FUNCTION public._man_referral_on_verified()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.man_referrals
               WHERE referee_id = NEW.id AND status = 'waiting' AND referee_gender = 'female') THEN
        PERFORM public._man_referral_evaluate_safely(NEW.id);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_zz_man_referral_on_verified ON public.profiles;
CREATE TRIGGER trg_zz_man_referral_on_verified
AFTER UPDATE OF is_verified ON public.profiles
FOR EACH ROW
WHEN (NEW.is_verified IS TRUE AND OLD.is_verified IS DISTINCT FROM TRUE)
EXECUTE FUNCTION public._man_referral_on_verified();

-- Résultat du contrôle du visage (bonus de bienvenue) d'une filleule
CREATE OR REPLACE FUNCTION public._man_referral_on_welcome_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.man_referrals
               WHERE referee_id = NEW.user_id AND status = 'waiting' AND referee_gender = 'female') THEN
        PERFORM public._man_referral_evaluate_safely(NEW.user_id);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_man_referral_on_welcome_check ON public.welcome_bonuses;
CREATE TRIGGER trg_man_referral_on_welcome_check
AFTER INSERT OR UPDATE ON public.welcome_bonuses
FOR EACH ROW
EXECUTE FUNCTION public._man_referral_on_welcome_check();

-- ------------------------------------------------------------------------------
-- 7. PAGE INVITER (hommes)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_man_invite()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
    IF v_profile.id IS NULL OR v_profile.gender IS DISTINCT FROM 'male' THEN
        RAISE EXCEPTION 'KAREA_MEN_ONLY';
    END IF;

    RETURN jsonb_build_object(
        'bonus_tokens', public._man_referral_bonus_tokens(),
        'min_purchase_tokens', public._man_referral_min_purchase_tokens(),
        'code', public._ensure_invite_code(v_uid),
        'invited_count', (SELECT count(*) FROM public.man_referrals WHERE referrer_id = v_uid),
        -- « À revoir » reste « en attente » pour lui
        'waiting_count', (SELECT count(*) FROM public.man_referrals WHERE referrer_id = v_uid AND status IN ('waiting', 'review')),
        'rewarded_count', (SELECT count(*) FROM public.man_referrals WHERE referrer_id = v_uid AND status = 'rewarded'),
        'no_bonus_count', (SELECT count(*) FROM public.man_referrals WHERE referrer_id = v_uid AND status = 'no_bonus'),
        'total_tokens', (SELECT COALESCE(sum(tokens), 0) FROM public.man_referrals WHERE referrer_id = v_uid AND status = 'rewarded'));
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. ADMIN : FICHE D'UN MEMBRE (homme : son code, son parrain, ses filleuls ; femme : son parrain)
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_USER_NOT_FOUND
-- ------------------------------------------------------------------------------
-- Une ligne de parrainage telle que l'admin la voit
CREATE OR REPLACE FUNCTION public._admin_man_referral_json(p_row public.man_referrals)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'referee_id', p_row.referee_id,
        'referee_name', fe.first_name,
        'referee_gender', p_row.referee_gender,
        'referee_banned', fe.account_status IS NOT DISTINCT FROM 'banned',
        'referrer_id', p_row.referrer_id,
        'referrer_name', ma.first_name,
        'referrer_banned', ma.account_status IS NOT DISTINCT FROM 'banned',
        'code', p_row.code,
        'created_at', p_row.created_at,
        'status', p_row.status,
        -- En attente de quoi (calculé par le serveur)
        'waiting_for', CASE WHEN p_row.status <> 'waiting' THEN NULL
                            WHEN p_row.referee_gender = 'male' THEN 'purchase'
                            WHEN fe.is_verified IS TRUE THEN 'face_check'
                            ELSE 'verification' END,
        'reason', p_row.reason,
        'tokens', p_row.tokens,
        'qualified_at', p_row.qualified_at,
        'purchase_tokens', p_row.purchase_tokens,
        'decided_at', p_row.decided_at,
        'decision_reason', p_row.decision_reason,
        'decided_by_label', (SELECT l.admin_label FROM public.admin_logs l
                             WHERE l.action IN ('man_referral_grant', 'man_referral_refuse') AND l.target_user_id = p_row.referee_id
                             ORDER BY l.created_at DESC LIMIT 1),
        'last_error', p_row.last_error)
    FROM (SELECT 1) one
    LEFT JOIN public.profiles fe ON fe.id = p_row.referee_id
    LEFT JOIN public.profiles ma ON ma.id = p_row.referrer_id;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_user_man_referrals(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_ref public.man_referrals;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    SELECT * INTO v_ref FROM public.man_referrals WHERE referee_id = p_user_id;

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'gender', v_profile.gender,
        'bonus_tokens', public._man_referral_bonus_tokens(),
        'min_purchase_tokens', public._man_referral_min_purchase_tokens(),
        'code', CASE WHEN v_profile.gender = 'male'
                     THEN (SELECT code FROM public.referral_codes WHERE user_id = p_user_id) END,
        'referrer', CASE WHEN v_ref.referee_id IS NULL THEN NULL ELSE public._admin_man_referral_json(v_ref) END,
        'referees', COALESCE((
            SELECT jsonb_agg(public._admin_man_referral_json(r) ORDER BY r.created_at DESC, r.referee_id)
            FROM public.man_referrals r WHERE r.referrer_id = p_user_id), '[]'::JSONB),
        'total_tokens', (SELECT COALESCE(sum(tokens), 0) FROM public.man_referrals
                         WHERE referrer_id = p_user_id AND status = 'rewarded'),
        'can_edit', public._is_full_admin());
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. ADMIN : « À REVOIR » → VERSER OU REFUSER (rôle 'admin', motif obligatoire, journal)
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_REASON_REQUIRED, KAREA_INVALID_ACTION, KAREA_MAN_REFERRAL_NOT_FOUND,
--              KAREA_MAN_REFERRAL_NOT_IN_REVIEW, KAREA_MAN_REFERRAL_BONUS_OFF, KAREA_MAN_REFERRAL_BANNED,
--              KAREA_MAN_REFERRAL_SAME_DEVICE
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_decide_man_referral(p_referee_id UUID, p_action TEXT, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_row public.man_referrals;
    v_bonus BIGINT;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('grant', 'refuse') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    SELECT * INTO v_row FROM public.man_referrals WHERE referee_id = p_referee_id FOR UPDATE;
    IF v_row.referee_id IS NULL THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRAL_NOT_FOUND';
    END IF;
    IF v_row.status <> 'review' THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRAL_NOT_IN_REVIEW';
    END IF;

    IF p_action = 'refuse' THEN
        UPDATE public.man_referrals
        SET status = 'no_bonus', reason = 'refused_by_admin', decided_at = NOW(), decided_by = auth.uid(),
            decision_reason = left(v_reason, 500), updated_at = NOW()
        WHERE referee_id = p_referee_id
        RETURNING * INTO v_row;
        PERFORM public._admin_log('man_referral_refuse', p_referee_id, left(v_reason, 500),
            jsonb_build_object('referrer_id', v_row.referrer_id, 'review_reason', v_row.reason));
        RETURN public._admin_man_referral_json(v_row);
    END IF;

    -- Verser : les règles du téléphone et du bannissement s'appliquent toujours
    v_bonus := public._man_referral_bonus_tokens();
    IF v_bonus <= 0 THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRAL_BONUS_OFF';
    END IF;
    IF EXISTS (SELECT 1 FROM public.profiles WHERE id IN (v_row.referrer_id, v_row.referee_id) AND account_status = 'banned') THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRAL_BANNED';
    END IF;
    IF public._man_referral_shared_device(v_row.referrer_id, v_row.referee_id) THEN
        RAISE EXCEPTION 'KAREA_MAN_REFERRAL_SAME_DEVICE';
    END IF;

    PERFORM public._man_referral_credit(v_row.referrer_id, v_bonus);
    -- « reason » garde pourquoi c'était à revoir
    UPDATE public.man_referrals
    SET status = 'rewarded', tokens = v_bonus, decided_at = NOW(), decided_by = auth.uid(),
        decision_reason = left(v_reason, 500), updated_at = NOW()
    WHERE referee_id = p_referee_id
    RETURNING * INTO v_row;
    PERFORM public._admin_log('man_referral_grant', p_referee_id, left(v_reason, 500),
        jsonb_build_object('referrer_id', v_row.referrer_id, 'tokens', v_bonus, 'review_reason', v_row.reason));
    RETURN public._admin_man_referral_json(v_row);
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. « RATTACHER UN CODE OUBLIÉ » (parrainage_admin.sql) : refusé si elle a déjà un parrain
--     Texte de parrainage_admin.sql + une seule règle (KAREA_HAS_MAN_REFERRER).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._admin_referral_attach_check(p_referee UUID, p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_code TEXT := public._normalize_invite_code(p_code);
    v_code_user UUID;
    v_referrer UUID;
    v_verified_at TIMESTAMPTZ;
    v_error TEXT;
BEGIN
    SELECT * INTO v_profile FROM public.profiles WHERE id = p_referee;

    IF v_code IS NOT NULL THEN
        SELECT user_id INTO v_code_user FROM public.referral_codes WHERE code = v_code;
        -- Même règle qu'à l'inscription
        v_referrer := public._invite_code_owner(v_code);
    END IF;

    IF v_profile.id IS NULL THEN
        v_error := 'KAREA_USER_NOT_FOUND';
    ELSIF v_profile.gender IS DISTINCT FROM 'female' THEN
        v_error := 'KAREA_WOMEN_ONLY';
    ELSIF EXISTS (SELECT 1 FROM public.referrals WHERE referee_id = p_referee) THEN
        v_error := 'KAREA_REFERRAL_EXISTS';
    ELSIF EXISTS (SELECT 1 FROM public.man_referrals WHERE referee_id = p_referee) THEN
        -- Invitée par un homme : un seul parrainage par personne (parrainage_hommes.sql)
        v_error := 'KAREA_HAS_MAN_REFERRER';
    ELSIF v_profile.created_at IS NULL OR v_profile.created_at < NOW() - public._referral_admin_attach_window() THEN
        v_error := 'KAREA_REFERRAL_TOO_LATE';
    ELSIF v_code IS NULL OR v_code_user IS NULL THEN
        v_error := 'KAREA_INVITE_CODE_UNKNOWN';
    ELSIF v_code_user = p_referee THEN
        v_error := 'KAREA_REFERRAL_SELF';
    ELSIF v_referrer IS NULL THEN
        -- Code d'une femme non vérifiée, bannie (ou d'un compte qui n'est plus une femme)
        v_error := 'KAREA_INVITE_CODE_INELIGIBLE';
    ELSIF EXISTS (SELECT 1 FROM public.referrals WHERE referee_id = v_referrer AND referrer_id = p_referee) THEN
        -- La marraine proposée est déjà sa filleule
        v_error := 'KAREA_REFERRAL_CYCLE';
    ELSIF COALESCE(v_profile.is_verified, FALSE) THEN
        v_verified_at := public._referral_real_verified_at(p_referee);
        IF v_verified_at IS NULL THEN
            v_error := 'KAREA_VERIFICATION_DATE_UNKNOWN';
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'error', v_error,
        'code', v_code,
        'referrer_id', COALESCE(v_referrer, v_code_user),
        'is_verified', COALESCE(v_profile.is_verified, FALSE),
        'verified_at', v_verified_at
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. ADMIN › FINANCES « PARRAINAGES » : marraines ET parrains
--     p_kind : 'all' (défaut), 'woman' (marraines), 'man' (parrains).
--     p_status : 'all', 'pending' (en attente), 'active', 'ended' (marraines), 'review', 'rewarded',
--     'no_bonus' (parrains). Recherche : prénom (parrain/marraine ou filleul/filleule) ou code.
--     Lignes des marraines : exactement comme avant (+ kind, unit). Lignes des parrains : bonus_credited
--     = tokens versés au parrain, verified_at = moment où la condition a été remplie.
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_referrals(TEXT, TEXT, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.admin_list_referrals(
    p_search TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'all',
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0,
    p_kind TEXT DEFAULT 'all'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := public._referral_bonus_days();
    v_search TEXT := left(btrim(COALESCE(p_search, '')), 100);
    v_like TEXT;
    v_code TEXT;
    v_status TEXT := CASE WHEN p_status IN ('pending', 'active', 'ended', 'review', 'rewarded', 'no_bonus') THEN p_status ELSE 'all' END;
    v_kind TEXT := CASE WHEN p_kind IN ('woman', 'man') THEN p_kind ELSE 'all' END;
    v_limit INTEGER := LEAST(100, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    -- Prénom : les caractères spéciaux de LIKE sont pris tels quels ; code : lettres et chiffres seulement
    v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_code := upper(regexp_replace(v_search, '[^A-Za-z0-9]', '', 'g'));

    WITH all_rows AS (
        -- Marraines (parrainage des femmes)
        SELECT 'woman'::TEXT AS kind, r.referee_id, r.referrer_id, r.code, r.created_at, r.verified_at,
               r.bonus_credited::BIGINT AS amount,
               fe.first_name AS referee_name, ma.first_name AS referrer_name,
               NOT (ma.gender IS NOT DISTINCT FROM 'female' AND COALESCE(ma.is_verified, FALSE)
                    AND ma.account_status IS DISTINCT FROM 'banned') AS referrer_suspended,
               public._admin_referral_state(r.verified_at, v_days) AS state,
               jsonb_build_object('kind', 'woman', 'unit', 'credits', 'referee_gender', 'female') AS extra
        FROM public.referrals r
        LEFT JOIN public.profiles fe ON fe.id = r.referee_id
        LEFT JOIN public.profiles ma ON ma.id = r.referrer_id
        UNION ALL
        -- Parrains (parrainage des hommes)
        SELECT 'man'::TEXT, m.referee_id, m.referrer_id, m.code, m.created_at, m.qualified_at,
               COALESCE(m.tokens, 0)::BIGINT,
               fe.first_name, ma.first_name,
               ma.account_status IS NOT DISTINCT FROM 'banned',
               jsonb_build_object(
                   'status', CASE m.status WHEN 'waiting' THEN 'pending' ELSE m.status END,
                   'ends_at', NULL, 'days_left', NULL),
               jsonb_build_object(
                   'kind', 'man', 'unit', 'tokens', 'referee_gender', m.referee_gender, 'reason', m.reason,
                   'waiting_for', CASE WHEN m.status <> 'waiting' THEN NULL
                                       WHEN m.referee_gender = 'male' THEN 'purchase'
                                       WHEN fe.is_verified IS TRUE THEN 'face_check'
                                       ELSE 'verification' END,
                   'decided_at', m.decided_at)
        FROM public.man_referrals m
        LEFT JOIN public.profiles fe ON fe.id = m.referee_id
        LEFT JOIN public.profiles ma ON ma.id = m.referrer_id
    ),
    base AS (
        SELECT * FROM all_rows a
        WHERE (v_kind = 'all' OR a.kind = v_kind)
          AND (v_search = ''
               OR a.referee_name ILIKE v_like
               OR a.referrer_name ILIKE v_like
               OR (char_length(v_code) >= 3 AND a.code LIKE '%' || v_code || '%'))
    ),
    filtered AS (
        SELECT * FROM base WHERE v_status = 'all' OR state->>'status' = v_status
    ),
    page AS (
        SELECT * FROM filtered ORDER BY created_at DESC, referee_id LIMIT v_limit OFFSET v_offset
    )
    SELECT jsonb_build_object(
        'percent', public._referral_bonus_percent(),
        'bonus_days', v_days,
        'man_bonus_tokens', public._man_referral_bonus_tokens(),
        'man_min_purchase_tokens', public._man_referral_min_purchase_tokens(),
        'status', v_status,
        'kind', v_kind,
        'limit', v_limit,
        'offset', v_offset,
        'total', (SELECT count(*) FROM filtered),
        'counts', jsonb_build_object(
            'all', (SELECT count(*) FROM base),
            'pending', (SELECT count(*) FROM base WHERE state->>'status' = 'pending'),
            'active', (SELECT count(*) FROM base WHERE state->>'status' = 'active'),
            'ended', (SELECT count(*) FROM base WHERE state->>'status' = 'ended'),
            'review', (SELECT count(*) FROM base WHERE state->>'status' = 'review'),
            'rewarded', (SELECT count(*) FROM base WHERE state->>'status' = 'rewarded'),
            'no_bonus', (SELECT count(*) FROM base WHERE state->>'status' = 'no_bonus')),
        'kind_counts', jsonb_build_object(
            'woman', (SELECT count(*) FROM all_rows WHERE kind = 'woman'),
            'man', (SELECT count(*) FROM all_rows WHERE kind = 'man')),
        'rows', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                    'referee_id', pg.referee_id,
                    'referee_name', pg.referee_name,
                    'referrer_id', pg.referrer_id,
                    'referrer_name', pg.referrer_name,
                    'code', pg.code,
                    'created_at', pg.created_at,
                    'verified_at', pg.verified_at,
                    'bonus_credited', pg.amount,
                    'referrer_suspended', pg.referrer_suspended,
                    'attached_by_admin', pg.kind = 'woman' AND EXISTS (
                        SELECT 1 FROM public.admin_logs l
                        WHERE l.action = 'referral_attach' AND l.target_user_id = pg.referee_id)
                ) || pg.state || pg.extra
                ORDER BY pg.created_at DESC, pg.referee_id)
            FROM page pg), '[]'::JSONB)
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 12. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
-- Outils internes : fermés à tous
REVOKE ALL ON FUNCTION public.validate_man_referral_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_setting(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_bonus_tokens() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_min_purchase_tokens() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_invite_code_owner(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_guard_referrals() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_attach_on_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_shared_device(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_face_outcome(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_credit(UUID, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_evaluate(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_evaluate_safely(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_on_purchase() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_on_verified() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._man_referral_on_welcome_check() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._admin_man_referral_json(public.man_referrals) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._admin_referral_attach_check(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- Inscription : ouvert sans compte (oui / non seulement)
REVOKE ALL ON FUNCTION public.check_signup_invite_code(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_signup_invite_code(TEXT, TEXT) TO anon, authenticated;

-- Membres connectés, et équipe
REVOKE ALL ON FUNCTION public.get_my_man_invite() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_user_man_referrals(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_decide_man_referral(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_referrals(TEXT, TEXT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_man_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_user_man_referrals(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_decide_man_referral(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_referrals(TEXT, TEXT, INTEGER, INTEGER, TEXT) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes doivent valoir true.
-- ------------------------------------------------------------------------------
SELECT
    (SELECT bool_and(p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
            AND count(*) = 4
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.get_my_man_invite()'),
                     to_regprocedure('public.admin_get_user_man_referrals(uuid)'),
                     to_regprocedure('public.admin_decide_man_referral(uuid,text,text)'),
                     to_regprocedure('public.admin_list_referrals(text,text,integer,integer,text)')))
      AS fonctions_installees,
    (SELECT p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE')
     FROM pg_proc p WHERE p.oid = to_regprocedure('public.check_signup_invite_code(text,text)'))
      AS verification_du_code_a_l_inscription,
    (SELECT bool_and(p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
            AND count(*) = 16
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public._man_referral_setting(text)'),
                     to_regprocedure('public._man_referral_bonus_tokens()'),
                     to_regprocedure('public._man_referral_min_purchase_tokens()'),
                     to_regprocedure('public._man_invite_code_owner(text)'),
                     to_regprocedure('public._man_referral_guard_referrals()'),
                     to_regprocedure('public._man_referral_guard()'),
                     to_regprocedure('public._man_referral_attach_on_signup()'),
                     to_regprocedure('public._man_referral_shared_device(uuid,uuid)'),
                     to_regprocedure('public._man_referral_face_outcome(uuid)'),
                     to_regprocedure('public._man_referral_credit(uuid,bigint)'),
                     to_regprocedure('public._man_referral_evaluate(uuid)'),
                     to_regprocedure('public._man_referral_evaluate_safely(uuid)'),
                     to_regprocedure('public._man_referral_on_purchase()'),
                     to_regprocedure('public._man_referral_on_verified()'),
                     to_regprocedure('public._man_referral_on_welcome_check()'),
                     to_regprocedure('public._admin_referral_attach_check(uuid,text)')))
      AS outils_internes_fermes,
    (SELECT c.relrowsecurity
            AND NOT has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
            AND NOT has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE')
     FROM pg_class c WHERE c.oid = 'public.man_referrals'::regclass)
      AS table_fermee_aux_membres,
    (SELECT count(*) = 2 FROM public.app_config
     WHERE key IN ('man_referral_bonus_tokens', 'man_referral_min_purchase_tokens')
       AND jsonb_typeof(value) = 'number' AND (value #>> '{}')::NUMERIC >= 0)
      AS reglages_presents,
    (SELECT count(*) = 7 FROM pg_trigger g
     WHERE g.tgenabled <> 'D'
       AND ((g.tgname IN ('trg_man_referral_attach_on_signup', 'trg_zz_man_referral_on_verified') AND g.tgrelid = 'public.profiles'::regclass)
            OR (g.tgname = 'trg_man_referral_on_purchase' AND g.tgrelid = 'public.token_purchases'::regclass)
            OR (g.tgname = 'trg_man_referral_on_welcome_check' AND g.tgrelid = 'public.welcome_bonuses'::regclass)
            OR (g.tgname = 'trg_man_referral_guard_on_referrals' AND g.tgrelid = 'public.referrals'::regclass)
            OR (g.tgname = 'trg_man_referral_guard' AND g.tgrelid = 'public.man_referrals'::regclass)
            OR (g.tgname = 'trg_validate_man_referral_config' AND g.tgrelid = 'public.app_config'::regclass)))
      AS declencheurs_actifs,
    ('trg_welcome_bonus_on_verified' < 'trg_zz_man_referral_on_verified' COLLATE "C")
      AS verification_apres_bonus_de_bienvenue,
    COALESCE((SELECT position('man_referrals' IN p.prosrc) > 0 AND position('KAREA_HAS_MAN_REFERRER' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public._admin_referral_attach_check(uuid,text)')), false)
      AS un_seul_parrainage_par_personne,
    (to_regprocedure('public.admin_list_referrals(text,text,integer,integer)') IS NULL
     AND to_regprocedure('public.admin_list_referrals(text,text,integer,integer,text)') IS NOT NULL)
      AS liste_finances_a_jour,
    COALESCE((SELECT position('public._is_full_admin()' IN p.prosrc) > 0
                     AND position('KAREA_REASON_REQUIRED' IN p.prosrc) > 0
                     AND position('_admin_log(''man_referral_grant''' IN p.prosrc) > 0
                     AND position('_admin_log(''man_referral_refuse''' IN p.prosrc) > 0
                     AND position('_man_referral_shared_device' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.admin_decide_man_referral(uuid,text,text)')), false)
      AS decision_admin_avec_motif_et_journal,
    (SELECT count(*) = 3 FROM pg_trigger g
     WHERE g.tgenabled <> 'D'
       AND ((g.tgname IN ('trg_referral_attach_on_signup', 'trg_referral_mark_verified') AND g.tgrelid = 'public.profiles'::regclass)
            OR (g.tgname = 'trg_referral_bonus_on_earning' AND g.tgrelid = 'public.transactions'::regclass)))
      AS parrainage_des_femmes_intact;
