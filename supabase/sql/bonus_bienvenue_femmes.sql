-- ==============================================================================
-- KAREA - BONUS DE BIENVENUE DES FEMMES
-- Fichier : supabase/sql/bonus_bienvenue_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois. Script ré-exécutable sans risque.
--
-- Ce que fait ce script :
--  1. Réglages app_config (modifiables dans Admin › Réglages, motif obligatoire) :
--       welcome_bonus_usd       = 5   : valeur du bonus en dollars, versée en CRÉDITS au taux de retrait
--                                       (withdrawal_rate_usd) du jour de la vérification ; jamais montrée
--                                       en dollars aux femmes ;
--       welcome_bonus_remaining = 200 : nombre de bonus restants (diminue de 1 à chaque bonus réservé ;
--                                       0 = plus de bonus pour les vérifications suivantes).
--  2. Table « welcome_bonuses » : une ligne par femme au plus (UN SEUL BONUS PAR PERSONNE).
--     Aucune lecture ni écriture depuis le navigateur : seulement par les fonctions ci-dessous.
--  3. Les femmes déjà vérifiées (ou vérifiées puis remises en attente après un changement de photo)
--     sont marquées « pas concernée » : seules les NOUVELLES vérifiées reçoivent le bonus.
--  4. À la validation de la vérification du visage (automatique ou par un admin), déclencheur
--     trg_welcome_bonus_on_verified : si elle n'a jamais eu de bonus, qu'il reste des places, et que son
--     appareil n'a pas déjà servi à un compte qui a le bonus, une place est RÉSERVÉE (en attente).
--     Même appareil : « bloqué » (aucune place prise). Ce déclencheur ne bloque jamais une vérification.
--  5. Contrôle du visage par le serveur de Karea (clé service, jamais le navigateur), à la prochaine
--     ouverture de l'appli : Face++ cherche le selfie dans la liste privée des visages des femmes qui ont
--     reçu le bonus. Même visage : « bloqué » (la place est rendue). Sinon le bonus est versé dans
--     earned_tokens (comme les autres gains : retrait seulement à partir du minimum de retrait).
--     Face++ indisponible : le bonus reste en attente et le serveur réessaie plus tard.
--  6. La femme voit son bonus versé (get_my_welcome_bonus) et la fenêtre de bienvenue une seule fois
--     (mark_my_welcome_bonus_seen). Seulement en crédits.
--  7. Admin › Finances « Bonus de bienvenue » : liste, compteurs, « Verser » / « Refuser » (motif
--     obligatoire, journal admin). Admin › Retraits : alerte si le numéro Mobile Money d'un retrait a déjà
--     servi à un autre compte qui a reçu le bonus.
--
-- Les bonus sont enregistrés dans welcome_bonuses, JAMAIS dans transactions : ils ne comptent ni pour
-- les niveaux, ni pour les tâches, ni pour le parrainage. Aucune fonction de facturation n'est modifiée.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (le script s'arrête sans rien modifier si l'un d'eux manque)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'earned_tokens'),
        ('profiles', 'updated_at'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description'),
        ('user_devices', 'user_id'), ('user_devices', 'device_id'),
        ('profile_verifications', 'user_id'), ('profile_verifications', 'status'),
        ('profile_verifications', 'selfie_path'), ('profile_verifications', 'auto_result'),
        ('withdrawals', 'id'), ('withdrawals', 'user_id'), ('withdrawals', 'method'), ('withdrawals', 'details'),
        ('admin_logs', 'action'), ('admin_logs', 'target_user_id'), ('admin_logs', 'details'),
        ('admin_users', 'user_id'), ('admin_users', 'role')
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
                      'public._account_label(uuid)', 'public._admin_log(text,uuid,text,jsonb)',
                      'public._normalize_phone(text)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (une valeur déjà présente n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('welcome_bonus_usd', '5'::JSONB,
     'Bonus de bienvenue des femmes : valeur en dollars, versée en crédits au taux de retrait (withdrawal_rate_usd) le jour de la vérification. Jamais affichée en dollars aux femmes.'),
    ('welcome_bonus_remaining', '200'::JSONB,
     'Bonus de bienvenue des femmes : nombre de bonus restants. Diminue de 1 à chaque nouvelle vérifiée qui y a droit ; 0 = plus de bonus.')
ON CONFLICT (key) DO NOTHING;

-- Valeurs contrôlées par la base, quel que soit le chemin (Réglages, SQL Editor…)
CREATE OR REPLACE FUNCTION public.validate_welcome_bonus_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
BEGIN
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : un nombre.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;
    IF NEW.key = 'welcome_bonus_usd' AND (v_num <= 0 OR v_num > 1000) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Montant en dollars : plus de 0, et 1000 au plus.';
    END IF;
    IF NEW.key = 'welcome_bonus_remaining' AND (v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de bonus, 0 ou plus.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_welcome_bonus_config ON public.app_config;
CREATE TRIGGER trg_validate_welcome_bonus_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('welcome_bonus_usd', 'welcome_bonus_remaining'))
EXECUTE FUNCTION public.validate_welcome_bonus_config();

-- ------------------------------------------------------------------------------
-- 2. TABLE DES BONUS DE BIENVENUE
-- ------------------------------------------------------------------------------
--  pending      : place réservée à la vérification, en attente du contrôle du visage
--  granted      : versé (crédits ajoutés à earned_tokens)
--  blocked      : doublon (même appareil ou même visage qu'un compte qui a le bonus) ; aucune place prise
--  refused      : refusé par un admin
--  not_eligible : déjà vérifiée avant le bonus de bienvenue
CREATE TABLE IF NOT EXISTS public.welcome_bonuses (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'granted', 'blocked', 'refused', 'not_eligible')),
    reason TEXT CHECK (reason IS NULL OR reason IN ('same_device', 'same_face', 'verified_before_launch')),
    tokens BIGINT CHECK (tokens IS NULL OR tokens > 0),
    usd_value NUMERIC(10, 2),
    rate_usd NUMERIC(14, 6),
    -- Compte qui a déjà le bonus (même appareil ou même visage) ; pas de lien : il peut avoir été supprimé
    duplicate_of UUID,
    face_confidence NUMERIC(6, 3),
    face_threshold NUMERIC(6, 3),
    -- Visage ajouté à la liste privée Face++ (sinon : versé à la main par un admin)
    face_indexed BOOLEAN NOT NULL DEFAULT FALSE,
    check_attempts INTEGER NOT NULL DEFAULT 0,
    last_check_at TIMESTAMPTZ,
    last_error TEXT CHECK (last_error IS NULL OR char_length(last_error) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    granted_at TIMESTAMPTZ,
    decided_at TIMESTAMPTZ,
    decided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    seen_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_welcome_bonuses_status ON public.welcome_bonuses(status, created_at DESC);

ALTER TABLE public.welcome_bonuses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.welcome_bonuses FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.welcome_bonuses IS
    'Bonus de bienvenue des femmes : une ligne par femme au plus. Écrit seulement par les fonctions de bonus_bienvenue_femmes.sql.';

-- ------------------------------------------------------------------------------
-- 3. FEMMES DÉJÀ VÉRIFIÉES (ou vérifiées dans le passé) : pas concernées
--    Seulement à la première exécution (table encore vide) : si on ré-exécute ce
--    fichier plus tard, les femmes vérifiées entre-temps ne sont pas touchées.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.welcome_bonuses) THEN
        RETURN;
    END IF;

    INSERT INTO public.welcome_bonuses (user_id, status, reason)
    SELECT p.id, 'not_eligible', 'verified_before_launch'
    FROM public.profiles p
    WHERE p.gender = 'female'
      AND (
          p.is_verified IS TRUE
          OR EXISTS (SELECT 1 FROM public.profile_verifications v
                     WHERE v.user_id = p.id AND (v.status = 'verified' OR v.auto_result = 'profile_photo_changed'))
          OR EXISTS (SELECT 1 FROM public.admin_logs l
                     WHERE l.target_user_id = p.id
                       AND (l.action IN ('approve_verification', 'verification_reset')
                            OR (l.action = 'auto_verification' AND l.details->>'status' = 'verified')))
      )
    ON CONFLICT (user_id) DO NOTHING;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. OUTILS INTERNES (jamais appelables depuis le navigateur)
-- ------------------------------------------------------------------------------
-- Montant du bonus en crédits : dollars ÷ taux de retrait, arrondi au crédit le plus proche.
-- NULL si le bonus ou le taux n'est pas réglé (aucun bonus réservé).
CREATE OR REPLACE FUNCTION public._welcome_bonus_amount(OUT tokens BIGINT, OUT usd NUMERIC, OUT rate NUMERIC)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    usd := public._config_numeric('welcome_bonus_usd');
    rate := public._config_numeric('withdrawal_rate_usd');
    IF usd IS NULL OR usd <= 0 OR rate IS NULL OR rate <= 0 THEN
        tokens := NULL;
        RETURN;
    END IF;
    tokens := round(usd / rate)::BIGINT;
    IF tokens < 1 THEN
        tokens := NULL;
    END IF;
END;
$$;

-- Autre compte qui a déjà le bonus (versé ou réservé) sur un des appareils de cette personne
CREATE OR REPLACE FUNCTION public._welcome_bonus_device_duplicate(p_user_id UUID)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT b.user_id
    FROM public.user_devices mine
    JOIN public.user_devices other ON other.device_id = mine.device_id AND other.user_id <> mine.user_id
    JOIN public.welcome_bonuses b ON b.user_id = other.user_id AND b.status IN ('pending', 'granted')
    WHERE mine.user_id = p_user_id
    ORDER BY b.created_at
    LIMIT 1;
$$;

-- Prend une place (welcome_bonus_remaining - 1). FALSE s'il n'en reste plus.
CREATE OR REPLACE FUNCTION public._welcome_bonus_take_place()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_value JSONB;
    v_left NUMERIC;
BEGIN
    SELECT value INTO v_value FROM public.app_config WHERE key = 'welcome_bonus_remaining' FOR UPDATE;
    IF jsonb_typeof(v_value) IS DISTINCT FROM 'number' THEN
        RETURN FALSE;
    END IF;
    v_left := floor((v_value #>> '{}')::NUMERIC);
    IF v_left < 1 THEN
        RETURN FALSE;
    END IF;
    UPDATE public.app_config SET value = to_jsonb((v_left - 1)::BIGINT) WHERE key = 'welcome_bonus_remaining';
    RETURN TRUE;
END;
$$;

-- Rend une place (bonus réservé puis bloqué ou refusé)
CREATE OR REPLACE FUNCTION public._welcome_bonus_give_back_place()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_value JSONB;
BEGIN
    SELECT value INTO v_value FROM public.app_config WHERE key = 'welcome_bonus_remaining' FOR UPDATE;
    IF jsonb_typeof(v_value) = 'number' THEN
        UPDATE public.app_config
        SET value = to_jsonb((floor((v_value #>> '{}')::NUMERIC) + 1)::BIGINT)
        WHERE key = 'welcome_bonus_remaining';
    END IF;
END;
$$;

-- Ajoute les crédits du bonus à earned_tokens (même verrou interne que les autres gains)
CREATE OR REPLACE FUNCTION public._welcome_bonus_credit(p_user_id UUID, p_tokens BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prev_flag TEXT := current_setting('karea.internal_billing', true);
BEGIN
    PERFORM set_config('karea.internal_billing', 'true', true);
    UPDATE public.profiles
    SET earned_tokens = COALESCE(earned_tokens, 0) + p_tokens, updated_at = NOW()
    WHERE id = p_user_id AND gender = 'female';
    PERFORM set_config('karea.internal_billing', COALESCE(v_prev_flag, ''), true);
END;
$$;

-- Femme vérifiée, compte actif : seule condition pour verser
CREATE OR REPLACE FUNCTION public._welcome_bonus_can_receive(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = p_user_id AND p.gender = 'female' AND p.is_verified IS TRUE
    ) AND NOT public.is_account_restricted(p_user_id);
$$;

-- Bonus affiché à la femme et au serveur : jamais en dollars
CREATE OR REPLACE FUNCTION public._welcome_bonus_public(p_row public.welcome_bonuses)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_row.user_id IS NULL THEN NULL
        WHEN p_row.status = 'granted' THEN jsonb_build_object(
            'status', 'granted', 'tokens', p_row.tokens, 'granted_at', p_row.granted_at, 'seen', p_row.seen_at IS NOT NULL)
        WHEN p_row.status = 'pending' THEN jsonb_build_object('status', 'pending')
        ELSE NULL
    END;
$$;

-- ------------------------------------------------------------------------------
-- 5. À LA VALIDATION DE LA VÉRIFICATION : place réservée (ou doublon d'appareil)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._welcome_bonus_on_verified()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_amount RECORD;
    v_dup UUID;
    v_inserted UUID;
BEGIN
    IF NEW.gender IS DISTINCT FROM 'female' THEN
        RETURN NULL;
    END IF;
    BEGIN
        -- Un seul bonus par personne, pour toujours (même si elle est revérifiée plus tard)
        IF EXISTS (SELECT 1 FROM public.welcome_bonuses WHERE user_id = NEW.id) THEN
            RETURN NULL;
        END IF;

        SELECT * INTO v_amount FROM public._welcome_bonus_amount();
        IF v_amount.tokens IS NULL THEN
            RETURN NULL;
        END IF;

        -- Même appareil qu'un compte qui a déjà le bonus : bloqué, aucune place prise
        v_dup := public._welcome_bonus_device_duplicate(NEW.id);
        IF v_dup IS NOT NULL THEN
            INSERT INTO public.welcome_bonuses (user_id, status, reason, tokens, usd_value, rate_usd, duplicate_of)
            VALUES (NEW.id, 'blocked', 'same_device', v_amount.tokens, v_amount.usd, v_amount.rate, v_dup)
            ON CONFLICT (user_id) DO NOTHING;
            RETURN NULL;
        END IF;

        -- Plus de place : rien (les vérifications suivantes n'en auront pas non plus)
        IF NOT public._welcome_bonus_take_place() THEN
            RETURN NULL;
        END IF;

        INSERT INTO public.welcome_bonuses (user_id, status, tokens, usd_value, rate_usd)
        VALUES (NEW.id, 'pending', v_amount.tokens, v_amount.usd, v_amount.rate)
        ON CONFLICT (user_id) DO NOTHING
        RETURNING user_id INTO v_inserted;
        IF v_inserted IS NULL THEN
            PERFORM public._welcome_bonus_give_back_place();
        END IF;
    EXCEPTION WHEN OTHERS THEN
        -- Jamais bloquer une vérification à cause du bonus
        RAISE WARNING 'KAREA bonus de bienvenue : non réservé pour % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_welcome_bonus_on_verified ON public.profiles;
CREATE TRIGGER trg_welcome_bonus_on_verified
AFTER UPDATE OF is_verified ON public.profiles
FOR EACH ROW
WHEN (NEW.is_verified IS TRUE AND OLD.is_verified IS DISTINCT FROM TRUE)
EXECUTE FUNCTION public._welcome_bonus_on_verified();

-- ------------------------------------------------------------------------------
-- 6. CONTRÔLE DU VISAGE PAR LE SERVEUR (clé service seulement)
-- ------------------------------------------------------------------------------
-- Début du contrôle : bonus en attente → nouvelle vérification de l'appareil, puis chemin du selfie
-- validé à envoyer à Face++. Un essai toutes les 5 minutes au plus par personne.
CREATE OR REPLACE FUNCTION public.welcome_bonus_begin_check(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.welcome_bonuses;
    v_dup UUID;
    v_selfie TEXT;
BEGIN
    SELECT * INTO v_row FROM public.welcome_bonuses WHERE user_id = p_user_id FOR UPDATE;
    IF v_row.user_id IS NULL OR v_row.status <> 'pending' THEN
        RETURN jsonb_build_object('check', FALSE, 'bonus', public._welcome_bonus_public(v_row));
    END IF;

    -- Appareils vus depuis la vérification
    v_dup := public._welcome_bonus_device_duplicate(p_user_id);
    IF v_dup IS NOT NULL THEN
        UPDATE public.welcome_bonuses
        SET status = 'blocked', reason = 'same_device', duplicate_of = v_dup, updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
        PERFORM public._welcome_bonus_give_back_place();
        RETURN jsonb_build_object('check', FALSE, 'bonus', NULL);
    END IF;

    IF v_row.last_check_at IS NOT NULL AND v_row.last_check_at > NOW() - INTERVAL '5 minutes' THEN
        RETURN jsonb_build_object('check', FALSE, 'bonus', public._welcome_bonus_public(v_row));
    END IF;
    IF NOT public._welcome_bonus_can_receive(p_user_id) THEN
        RETURN jsonb_build_object('check', FALSE, 'bonus', public._welcome_bonus_public(v_row));
    END IF;

    SELECT selfie_path INTO v_selfie FROM public.profile_verifications WHERE user_id = p_user_id AND status = 'verified';
    IF v_selfie IS NULL THEN
        UPDATE public.welcome_bonuses SET last_error = 'selfie_missing', last_check_at = NOW(), updated_at = NOW()
        WHERE user_id = p_user_id;
        RETURN jsonb_build_object('check', FALSE, 'bonus', public._welcome_bonus_public(v_row));
    END IF;

    UPDATE public.welcome_bonuses
    SET last_check_at = NOW(), check_attempts = check_attempts + 1, updated_at = NOW()
    WHERE user_id = p_user_id;

    RETURN jsonb_build_object('check', TRUE, 'selfie_path', v_selfie, 'bonus', public._welcome_bonus_public(v_row));
END;
$$;

-- Fin du contrôle. La base décide :
--  p_error non vide                                     → reste en attente (nouvel essai plus tard) ;
--  visage d'un AUTRE compte avec confiance ≥ seuil Face++ → bloqué « même visage », place rendue ;
--  sinon (visage ajouté à la liste privée, p_face_indexed) → versé.
CREATE OR REPLACE FUNCTION public.welcome_bonus_finish_check(
    p_user_id UUID,
    p_match_user_id UUID,
    p_confidence NUMERIC,
    p_threshold NUMERIC,
    p_face_indexed BOOLEAN,
    p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.welcome_bonuses;
    v_dup UUID;
BEGIN
    SELECT * INTO v_row FROM public.welcome_bonuses WHERE user_id = p_user_id FOR UPDATE;
    IF v_row.user_id IS NULL OR v_row.status <> 'pending' THEN
        RETURN public._welcome_bonus_public(v_row);
    END IF;

    IF NULLIF(btrim(COALESCE(p_error, '')), '') IS NOT NULL THEN
        UPDATE public.welcome_bonuses SET last_error = left(btrim(p_error), 300), updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
        RETURN public._welcome_bonus_public(v_row);
    END IF;

    -- Même visage qu'un autre compte de la liste
    IF p_match_user_id IS NOT NULL AND p_match_user_id <> p_user_id
       AND p_confidence IS NOT NULL AND p_threshold IS NOT NULL AND p_threshold > 0
       AND p_confidence >= p_threshold THEN
        UPDATE public.welcome_bonuses
        SET status = 'blocked', reason = 'same_face', duplicate_of = p_match_user_id,
            face_confidence = p_confidence, face_threshold = p_threshold, last_error = NULL, updated_at = NOW()
        WHERE user_id = p_user_id;
        PERFORM public._welcome_bonus_give_back_place();
        RETURN NULL;
    END IF;

    -- Sans visage enregistré dans la liste, pas de versement (sinon un doublon passerait plus tard)
    IF p_face_indexed IS NOT TRUE THEN
        UPDATE public.welcome_bonuses SET last_error = 'face_not_indexed', updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
        RETURN public._welcome_bonus_public(v_row);
    END IF;

    -- Dernières vérifications : appareil, compte actif et vérifié
    v_dup := public._welcome_bonus_device_duplicate(p_user_id);
    IF v_dup IS NOT NULL THEN
        UPDATE public.welcome_bonuses
        SET status = 'blocked', reason = 'same_device', duplicate_of = v_dup, face_indexed = TRUE, updated_at = NOW()
        WHERE user_id = p_user_id;
        PERFORM public._welcome_bonus_give_back_place();
        RETURN NULL;
    END IF;
    IF NOT public._welcome_bonus_can_receive(p_user_id) THEN
        UPDATE public.welcome_bonuses SET face_indexed = TRUE, last_error = 'not_verified_or_restricted', updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
        RETURN public._welcome_bonus_public(v_row);
    END IF;

    PERFORM public._welcome_bonus_credit(p_user_id, v_row.tokens);
    UPDATE public.welcome_bonuses
    SET status = 'granted', granted_at = NOW(), face_indexed = TRUE,
        face_confidence = p_confidence, face_threshold = p_threshold, last_error = NULL, updated_at = NOW()
    WHERE user_id = p_user_id
    RETURNING * INTO v_row;
    RETURN public._welcome_bonus_public(v_row);
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. LA FEMME : son bonus versé et la fenêtre de bienvenue (une seule fois)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_welcome_bonus()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.welcome_bonuses;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_row FROM public.welcome_bonuses WHERE user_id = auth.uid();
    RETURN public._welcome_bonus_public(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_my_welcome_bonus_seen()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN FALSE;
    END IF;
    UPDATE public.welcome_bonuses
    SET seen_at = NOW(), updated_at = NOW()
    WHERE user_id = auth.uid() AND status = 'granted' AND seen_at IS NULL;
    RETURN FOUND;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. ADMIN › FINANCES « BONUS DE BIENVENUE »
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_welcome_bonuses(p_status TEXT DEFAULT 'all', p_limit INTEGER DEFAULT 200)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT := COALESCE(p_status, 'all');
    v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
    v_amount RECORD;
    v_counts JSONB;
    v_items JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_status NOT IN ('all', 'pending', 'granted', 'blocked', 'refused') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    SELECT * INTO v_amount FROM public._welcome_bonus_amount();

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE status = 'pending'),
        'granted', count(*) FILTER (WHERE status = 'granted'),
        'blocked', count(*) FILTER (WHERE status = 'blocked'),
        'refused', count(*) FILTER (WHERE status = 'refused'),
        'not_eligible', count(*) FILTER (WHERE status = 'not_eligible'),
        'granted_tokens', COALESCE(sum(tokens) FILTER (WHERE status = 'granted'), 0),
        'granted_usd', COALESCE(sum(usd_value) FILTER (WHERE status = 'granted'), 0)
    ) INTO v_counts
    FROM public.welcome_bonuses;

    SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::JSONB) INTO v_items
    FROM (
        SELECT b.user_id, b.status, b.reason, b.tokens, b.usd_value, b.duplicate_of,
               b.face_confidence, b.face_threshold, b.face_indexed, b.check_attempts, b.last_check_at, b.last_error,
               b.created_at, b.granted_at, b.decided_at, b.seen_at,
               public._account_label(b.user_id) AS member_label,
               p.first_name, p.avatar_url,
               CASE WHEN b.duplicate_of IS NOT NULL THEN public._account_label(b.duplicate_of) END AS duplicate_label,
               public._account_label(b.decided_by) AS decided_by_label
        FROM public.welcome_bonuses b
        LEFT JOIN public.profiles p ON p.id = b.user_id
        WHERE b.status <> 'not_eligible' AND (v_status = 'all' OR b.status = v_status)
        ORDER BY b.created_at DESC
        LIMIT v_limit
    ) x;

    RETURN jsonb_build_object(
        'counts', v_counts,
        'remaining', public._config_numeric('welcome_bonus_remaining'),
        'usd_value', v_amount.usd,
        'tokens_now', v_amount.tokens,
        'items', v_items
    );
END;
$$;

-- « Verser » (doublon bloqué, en attente, refusé ou déjà vérifiée avant : décision de l'admin)
-- ou « Refuser » (en attente ou bloqué). Motif obligatoire, journal admin.
CREATE OR REPLACE FUNCTION public.admin_decide_welcome_bonus(p_user_id UUID, p_action TEXT, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_row public.welcome_bonuses;
    v_amount RECORD;
    v_tokens BIGINT;
    v_before TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF p_action NOT IN ('grant', 'refuse') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT * INTO v_row FROM public.welcome_bonuses WHERE user_id = p_user_id FOR UPDATE;
    IF v_row.user_id IS NULL THEN
        RAISE EXCEPTION 'KAREA_WELCOME_BONUS_NOT_FOUND';
    END IF;
    v_before := v_row.status;

    IF p_action = 'refuse' THEN
        IF v_row.status NOT IN ('pending', 'blocked') THEN
            RAISE EXCEPTION 'KAREA_WELCOME_BONUS_ALREADY_DECIDED';
        END IF;
        IF v_row.status = 'pending' THEN
            PERFORM public._welcome_bonus_give_back_place();
        END IF;
        UPDATE public.welcome_bonuses
        SET status = 'refused', decided_at = NOW(), decided_by = auth.uid(), updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
    ELSE
        IF v_row.status = 'granted' THEN
            RAISE EXCEPTION 'KAREA_WELCOME_BONUS_ALREADY_DECIDED';
        END IF;
        IF NOT public._welcome_bonus_can_receive(p_user_id) THEN
            RAISE EXCEPTION 'KAREA_WELCOME_BONUS_NOT_VERIFIED';
        END IF;
        -- Une place est prise si elle n'était pas déjà réservée
        IF v_row.status <> 'pending' AND NOT public._welcome_bonus_take_place() THEN
            RAISE EXCEPTION 'KAREA_WELCOME_BONUS_NO_PLACE';
        END IF;
        v_tokens := v_row.tokens;
        IF v_tokens IS NULL THEN
            SELECT * INTO v_amount FROM public._welcome_bonus_amount();
            IF v_amount.tokens IS NULL THEN
                RAISE EXCEPTION 'KAREA_WELCOME_BONUS_NOT_SET';
            END IF;
            v_tokens := v_amount.tokens;
            UPDATE public.welcome_bonuses
            SET tokens = v_amount.tokens, usd_value = v_amount.usd, rate_usd = v_amount.rate
            WHERE user_id = p_user_id;
        END IF;
        PERFORM public._welcome_bonus_credit(p_user_id, v_tokens);
        UPDATE public.welcome_bonuses
        SET status = 'granted', granted_at = NOW(), decided_at = NOW(), decided_by = auth.uid(), updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_row;
    END IF;

    PERFORM public._admin_log(CASE WHEN p_action = 'grant' THEN 'welcome_bonus_grant' ELSE 'welcome_bonus_refuse' END,
        p_user_id, left(v_reason, 500),
        jsonb_strip_nulls(jsonb_build_object('before', v_before, 'after', v_row.status, 'tokens', v_row.tokens,
                                             'reason', v_row.reason, 'duplicate_of', v_row.duplicate_of)));

    RETURN jsonb_build_object('user_id', p_user_id, 'status', v_row.status, 'tokens', v_row.tokens);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. ADMIN › RETRAITS : même numéro Mobile Money qu'un autre compte avec le bonus
-- ------------------------------------------------------------------------------
-- Pour chaque retrait demandé : les AUTRES comptes ayant reçu le bonus qui ont déjà utilisé ce numéro
-- (n'importe quel retrait), si la personne du retrait a elle aussi reçu le bonus. L'admin décide avant de payer.
CREATE OR REPLACE FUNCTION public.admin_welcome_bonus_withdrawal_flags(p_withdrawal_ids UUID[])
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('withdrawal_id', f.id, 'shared_with', f.others)), '[]'::JSONB)
    INTO v_result
    FROM (
        SELECT w.id,
               jsonb_agg(DISTINCT jsonb_build_object('user_id', o.user_id, 'label', public._account_label(o.user_id))) AS others
        FROM public.withdrawals w
        JOIN public.welcome_bonuses mine ON mine.user_id = w.user_id AND mine.status = 'granted'
        JOIN public.withdrawals o
          ON o.user_id <> w.user_id
         AND public._normalize_phone(o.details->>'phone') = public._normalize_phone(w.details->>'phone')
        JOIN public.welcome_bonuses theirs ON theirs.user_id = o.user_id AND theirs.status = 'granted'
        WHERE w.id = ANY(COALESCE(p_withdrawal_ids, ARRAY[]::UUID[]))
          AND public._normalize_phone(w.details->>'phone') IS NOT NULL
        GROUP BY w.id
    ) f;

    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.validate_welcome_bonus_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_amount() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_device_duplicate(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_take_place() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_give_back_place() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_credit(UUID, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_can_receive(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_public(public.welcome_bonuses) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_bonus_on_verified() FROM PUBLIC, anon, authenticated;

-- Contrôle du visage : serveur de Karea seulement (clé service)
REVOKE ALL ON FUNCTION public.welcome_bonus_begin_check(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.welcome_bonus_begin_check(UUID) TO service_role;
REVOKE ALL ON FUNCTION public.welcome_bonus_finish_check(UUID, UUID, NUMERIC, NUMERIC, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.welcome_bonus_finish_check(UUID, UUID, NUMERIC, NUMERIC, BOOLEAN, TEXT) TO service_role;

-- La femme connectée (sa propre ligne seulement)
REVOKE ALL ON FUNCTION public.get_my_welcome_bonus() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_welcome_bonus() TO authenticated;
REVOKE ALL ON FUNCTION public.mark_my_welcome_bonus_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_my_welcome_bonus_seen() TO authenticated;

-- L'équipe (rôle admin contrôlé dans chaque fonction)
REVOKE ALL ON FUNCTION public.admin_list_welcome_bonuses(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_welcome_bonuses(TEXT, INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_decide_welcome_bonus(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_welcome_bonus(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_welcome_bonus_withdrawal_flags(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_welcome_bonus_withdrawal_flags(UUID[]) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 11. CONTRÔLE : tout doit être « true » ; lisez aussi les nombres
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.welcome_bonuses') IS NOT NULL AS table_bonus,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.welcome_bonuses'::regclass) AS bonus_proteges,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_welcome_bonus_on_verified'
            AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D') AS declencheur_verification,
    NOT has_function_privilege('authenticated', 'public.welcome_bonus_finish_check(uuid,uuid,numeric,numeric,boolean,text)', 'EXECUTE') AS versement_interdit_au_navigateur,
    public._config_numeric('welcome_bonus_usd') AS bonus_en_dollars,
    public._config_numeric('welcome_bonus_remaining') AS bonus_restants,
    (SELECT tokens FROM public._welcome_bonus_amount()) AS credits_par_bonus,
    COALESCE(public._config_numeric('withdrawal_min_tokens'), 0) AS minimum_retrait_credits,
    (SELECT count(*) FROM public.welcome_bonuses WHERE status = 'not_eligible') AS deja_verifiees_pas_concernees;
