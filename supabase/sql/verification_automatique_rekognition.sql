-- ==============================================================================
-- KAREA - VÉRIFICATION AUTOMATIQUE DES SELFIES (AMAZON REKOGNITION)
-- Fichier : supabase/sql/verification_automatique_rekognition.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : migration 20261126120000 (vérification des femmes), tableau de bord admin
-- (20261128120000 + étape 3 des Réglages) et verification_femmes_obligatoire.sql.
--
-- La vérification MANUELLE ne change pas : Admin › Vérifications garde ses boutons
-- Valider / Refuser (admin_review_verification n'est pas modifiée). L'automatique passe avant
-- elle et lui laisse tous les cas douteux.
--
-- Ajouté par ce script :
--   1. Réglages (app_config, modifiables dans Admin › Réglages) :
--        face_match_threshold           = 90   (ressemblance minimale en %)
--        auto_verification_enabled      = oui  (interrupteur)
--        auto_verification_max_attempts = 3    (tentatives automatiques par femme sur 24 h)
--   2. Sur chaque demande (profile_verifications) : score de ressemblance, seuil appliqué,
--      résultat de l'analyse automatique, date, et mode de décision (automatique / manuelle).
--   3. Historique des tentatives (verification_attempts), lisible seulement par les admins.
--   4. Deux fonctions réservées au serveur du site (clé service_role) : début et fin d'analyse.
--      La décision est prise ICI, dans la base, avec le seuil lu dans app_config :
--        - aucun visage ou plusieurs visages sur le selfie -> « Refusé » avec un motif clair ;
--        - ressemblance >= seuil                            -> « Vérifiée » (badge) ;
--        - tout le reste (ressemblance trop basse, pas de photo de profil, erreur d'Amazon,
--          limite de tentatives atteinte, interrupteur coupé) -> reste « En attente » pour l'admin.
--      Chaque décision automatique est inscrite au Journal (« Système (vérification automatique) »).
--   5. Une femme vérifiée qui change sa photo de profil perd son badge et doit refaire
--      un selfie (inscrit au Journal). Un changement fait par un administrateur ne compte pas.
--   6. Admin › Vérifications : la liste renvoie aussi le score, la décision et les tentatives.
--
-- Aucun montant, aucun tarif et aucune fonction de facturation n'est modifié.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS : le script s'arrête sans rien modifier s'il en manque un
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF to_regclass('public.profile_verifications') IS NULL THEN v_missing := array_append(v_missing, 'table profile_verifications'); END IF;
    IF to_regclass('public.admin_logs') IS NULL THEN v_missing := array_append(v_missing, 'table admin_logs'); END IF;
    IF to_regclass('public.app_config') IS NULL THEN v_missing := array_append(v_missing, 'table app_config'); END IF;
    IF to_regprocedure('public.is_admin()') IS NULL THEN v_missing := array_append(v_missing, 'is_admin()'); END IF;
    IF to_regprocedure('public._account_label(uuid)') IS NULL THEN v_missing := array_append(v_missing, '_account_label(uuid)'); END IF;
    IF to_regprocedure('public._config_numeric(text)') IS NULL THEN v_missing := array_append(v_missing, '_config_numeric(text)'); END IF;
    IF to_regprocedure('public.admin_set_config(text,jsonb,text,boolean)') IS NULL THEN v_missing := array_append(v_missing, 'admin_set_config (étape 3)'); END IF;
    IF to_regprocedure('public.admin_list_verifications(text)') IS NULL THEN v_missing := array_append(v_missing, 'admin_list_verifications(text)'); END IF;
    IF to_regprocedure('public.get_my_verification()') IS NULL THEN v_missing := array_append(v_missing, 'get_my_verification()'); END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profile_verification_flag') THEN
        v_missing := array_append(v_missing, 'trigger trg_protect_profile_verification_flag');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_verified') THEN
        v_missing := array_append(v_missing, 'colonne profiles.is_verified');
    END IF;

    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Prérequis manquants : %', array_to_string(v_missing, ', ');
    END IF;

    -- Les deux fonctions remplacées plus bas (sections 6 et 7) doivent être celles du dépôt.
    -- Si l'une a été modifiée à la main en production, on s'arrête pour ne pas écraser ce changement.
    IF position('''has_photo'', public.has_profile_photo(v_uid)' IN pg_get_functiondef('public.get_my_verification()'::regprocedure)) = 0
       OR position('WHEN v_row.user_id IS NULL OR v_row.status = ''verified'' THEN ''not_submitted''' IN pg_get_functiondef('public.get_my_verification()'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'get_my_verification() en production diffère du dépôt : rien n''a été modifié. Envoyez-moi le résultat de SELECT pg_get_functiondef(''public.get_my_verification()''::regprocedure);';
    END IF;
    IF position('WHERE p.gender = ''female'' AND v.status = COALESCE(p_status, ''pending'')' IN pg_get_functiondef('public.admin_list_verifications(text)'::regprocedure)) = 0
       OR position('LIMIT 200' IN pg_get_functiondef('public.admin_list_verifications(text)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'admin_list_verifications() en production diffère du dépôt : rien n''a été modifié. Envoyez-moi le résultat de SELECT pg_get_functiondef(''public.admin_list_verifications(text)''::regprocedure);';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (les valeurs déjà présentes ne sont pas écrasées)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('face_match_threshold', '90'::JSONB,
     'Vérification automatique : ressemblance minimale (en %) entre le selfie et la photo de profil pour valider sans intervention. En dessous, la demande va en vérification manuelle.'),
    ('auto_verification_enabled', 'true'::JSONB,
     'Vérification automatique des selfies (Amazon Rekognition). Non : toutes les demandes vont en vérification manuelle.'),
    ('auto_verification_max_attempts', '3'::JSONB,
     'Vérification automatique : nombre maximum de tentatives par femme sur 24 heures. Au-delà, la demande va en vérification manuelle.')
ON CONFLICT (key) DO NOTHING;

-- Valeurs contrôlées par la base, quel que soit le chemin (Réglages, SQL Editor…)
CREATE OR REPLACE FUNCTION public.validate_auto_verification_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
BEGIN
    IF NEW.key = 'auto_verification_enabled' THEN
        IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : oui ou non.';
        END IF;
        RETURN NEW;
    END IF;

    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Un nombre est attendu.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;

    IF NEW.key = 'face_match_threshold' AND (v_num < 1 OR v_num > 100) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le seuil de ressemblance est un pourcentage, de 1 à 100.';
    END IF;
    IF NEW.key = 'auto_verification_max_attempts' AND (v_num <> trunc(v_num) OR v_num < 1 OR v_num > 20) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de tentatives, de 1 à 20.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_auto_verification_config ON public.app_config;
CREATE TRIGGER trg_validate_auto_verification_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('face_match_threshold', 'auto_verification_enabled', 'auto_verification_max_attempts'))
EXECUTE FUNCTION public.validate_auto_verification_config();

-- ------------------------------------------------------------------------------
-- 2. RÉSULTAT DE L'ANALYSE SUR CHAQUE DEMANDE
--    auto_result :
--      running               analyse en cours
--      verified              ressemblance >= seuil : validée automatiquement
--      no_face               aucun visage sur le selfie : refusée automatiquement
--      multiple_faces        plusieurs visages sur le selfie : refusée automatiquement
--      below_threshold       ressemblance < seuil : vérification manuelle
--      profile_no_face       aucun visage reconnu sur la photo de profil : vérification manuelle
--      no_profile_photo      pas de photo de profil exploitable : vérification manuelle
--      photo_changed         photo de profil changée pendant l'analyse : vérification manuelle
--      service_error         Amazon indisponible / clés absentes / quota : vérification manuelle
--      limit_reached         trop de tentatives sur 24 h : vérification manuelle
--      disabled              interrupteur coupé : vérification manuelle
--      profile_photo_changed photo de profil changée APRÈS la validation : selfie à refaire
-- ------------------------------------------------------------------------------
ALTER TABLE public.profile_verifications
    ADD COLUMN IF NOT EXISTS decision_mode TEXT,
    ADD COLUMN IF NOT EXISTS auto_result TEXT,
    ADD COLUMN IF NOT EXISTS similarity NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS auto_threshold NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS auto_checked_at TIMESTAMPTZ;

ALTER TABLE public.profile_verifications DROP CONSTRAINT IF EXISTS profile_verifications_decision_mode_check;
ALTER TABLE public.profile_verifications ADD CONSTRAINT profile_verifications_decision_mode_check
    CHECK (decision_mode IS NULL OR decision_mode IN ('auto', 'manual'));

ALTER TABLE public.profile_verifications DROP CONSTRAINT IF EXISTS profile_verifications_auto_result_check;
ALTER TABLE public.profile_verifications ADD CONSTRAINT profile_verifications_auto_result_check
    CHECK (auto_result IS NULL OR auto_result IN (
        'running', 'verified', 'no_face', 'multiple_faces', 'below_threshold', 'profile_no_face',
        'no_profile_photo', 'photo_changed', 'service_error', 'limit_reached', 'disabled', 'profile_photo_changed'));

ALTER TABLE public.profile_verifications DROP CONSTRAINT IF EXISTS profile_verifications_similarity_check;
ALTER TABLE public.profile_verifications ADD CONSTRAINT profile_verifications_similarity_check
    CHECK (similarity IS NULL OR similarity BETWEEN 0 AND 100);

-- Nouveau selfie envoyé : l'analyse précédente ne vaut plus. Décision d'un admin : mode « manuel ».
CREATE OR REPLACE FUNCTION public.profile_verification_decision_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'pending'
       AND (OLD.status IS DISTINCT FROM 'pending' OR NEW.selfie_path IS DISTINCT FROM OLD.selfie_path) THEN
        NEW.decision_mode := NULL;
        NEW.auto_result := NULL;
        NEW.similarity := NULL;
        NEW.auto_threshold := NULL;
        NEW.auto_checked_at := NULL;
    ELSIF NEW.status IN ('verified', 'rejected')
          AND NEW.status IS DISTINCT FROM OLD.status
          AND NEW.reviewed_by IS NOT NULL THEN
        NEW.decision_mode := 'manual';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profile_verification_decision_fields ON public.profile_verifications;
CREATE TRIGGER trg_profile_verification_decision_fields
BEFORE UPDATE ON public.profile_verifications
FOR EACH ROW
EXECUTE FUNCTION public.profile_verification_decision_fields();

-- ------------------------------------------------------------------------------
-- 3. HISTORIQUE DES TENTATIVES (anti-abus : limite sur 24 heures)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.verification_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    selfie_path TEXT NOT NULL,
    avatar_url TEXT,
    threshold NUMERIC(5,2) NOT NULL,
    outcome TEXT NOT NULL DEFAULT 'running',
    similarity NUMERIC(5,2) CHECK (similarity IS NULL OR similarity BETWEEN 0 AND 100),
    selfie_faces INTEGER CHECK (selfie_faces IS NULL OR selfie_faces >= 0),
    profile_faces INTEGER CHECK (profile_faces IS NULL OR profile_faces >= 0),
    error TEXT CHECK (error IS NULL OR char_length(error) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ
);

ALTER TABLE public.verification_attempts DROP CONSTRAINT IF EXISTS verification_attempts_outcome_check;
ALTER TABLE public.verification_attempts ADD CONSTRAINT verification_attempts_outcome_check
    CHECK (outcome IN (
        'running', 'verified', 'no_face', 'multiple_faces', 'below_threshold', 'profile_no_face',
        'no_profile_photo', 'photo_changed', 'service_error', 'superseded'));

CREATE INDEX IF NOT EXISTS idx_verification_attempts_user
ON public.verification_attempts(user_id, created_at DESC);

-- Aucune lecture directe : seulement via les fonctions ci-dessous (droits de la base)
ALTER TABLE public.verification_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verification_attempts FROM PUBLIC, anon, authenticated;

-- Tentatives qui comptent dans la limite : celles où Amazon a réellement analysé les photos
CREATE OR REPLACE FUNCTION public._auto_verification_attempts_24h(p_user_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT count(*)::INTEGER
    FROM public.verification_attempts
    WHERE user_id = p_user_id
      AND created_at > NOW() - INTERVAL '24 hours'
      AND outcome NOT IN ('service_error', 'no_profile_photo');
$$;

-- Libellé lisible d'un résultat (Journal)
CREATE OR REPLACE FUNCTION public._auto_verification_label(p_outcome TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE p_outcome
        WHEN 'verified' THEN 'Validée automatiquement : ressemblance suffisante'
        WHEN 'no_face' THEN 'Refusée automatiquement : aucun visage sur le selfie'
        WHEN 'multiple_faces' THEN 'Refusée automatiquement : plusieurs visages sur le selfie'
        WHEN 'below_threshold' THEN 'Vérification manuelle : ressemblance insuffisante'
        WHEN 'profile_no_face' THEN 'Vérification manuelle : aucun visage reconnu sur la photo de profil'
        WHEN 'no_profile_photo' THEN 'Vérification manuelle : pas de photo de profil exploitable'
        WHEN 'photo_changed' THEN 'Vérification manuelle : photo de profil changée pendant l''analyse'
        WHEN 'service_error' THEN 'Vérification manuelle : service de reconnaissance indisponible'
        WHEN 'limit_reached' THEN 'Vérification manuelle : limite de tentatives automatiques atteinte'
        WHEN 'profile_photo_changed' THEN 'Photo de profil modifiée après la validation : nouveau selfie demandé'
        ELSE p_outcome
    END;
$$;

CREATE OR REPLACE FUNCTION public._log_auto_verification(p_action TEXT, p_user_id UUID, p_reason TEXT, p_details JSONB)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    VALUES (NULL, 'Système (vérification automatique)', p_action, p_user_id, public._account_label(p_user_id),
            p_reason, COALESCE(p_details, '{}'::JSONB));
$$;

REVOKE ALL ON FUNCTION public._auto_verification_attempts_24h(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._log_auto_verification(TEXT, UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. ANALYSE AUTOMATIQUE : FONCTIONS RÉSERVÉES AU SERVEUR (service_role)
--    Une femme ne peut ni les appeler ni annoncer elle-même un résultat.
-- ------------------------------------------------------------------------------

-- Début : contrôles (interrupteur, demande en attente, une seule analyse par selfie, limite 24 h)
CREATE OR REPLACE FUNCTION public.begin_auto_verification(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_enabled BOOLEAN;
    v_threshold NUMERIC := public._config_numeric('face_match_threshold');
    v_max NUMERIC := public._config_numeric('auto_verification_max_attempts');
    v_count INTEGER;
    v_attempt_id UUID;
BEGIN
    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF v_profile.id IS NULL OR v_profile.gender IS DISTINCT FROM 'female' THEN
        RETURN jsonb_build_object('proceed', false, 'result', 'not_applicable');
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = p_user_id FOR UPDATE;
    IF v_row.user_id IS NULL OR v_row.status <> 'pending' THEN
        RETURN jsonb_build_object('proceed', false, 'result', 'not_pending');
    END IF;

    -- Une seule analyse automatique par selfie envoyé
    IF v_row.auto_result IS NOT NULL THEN
        RETURN jsonb_build_object('proceed', false, 'result', 'already_checked', 'auto_result', v_row.auto_result);
    END IF;

    SELECT (value #>> '{}') = 'true' INTO v_enabled FROM public.app_config WHERE key = 'auto_verification_enabled';
    IF NOT COALESCE(v_enabled, false) OR v_threshold IS NULL OR v_threshold < 1 OR v_threshold > 100 THEN
        UPDATE public.profile_verifications
        SET auto_result = 'disabled', auto_checked_at = NOW()
        WHERE user_id = p_user_id;
        RETURN jsonb_build_object('proceed', false, 'result', 'disabled');
    END IF;

    v_count := public._auto_verification_attempts_24h(p_user_id);
    IF v_count >= COALESCE(v_max, 3) THEN
        UPDATE public.profile_verifications
        SET auto_result = 'limit_reached', auto_checked_at = NOW(), auto_threshold = v_threshold
        WHERE user_id = p_user_id;
        PERFORM public._log_auto_verification('auto_verification', p_user_id,
            public._auto_verification_label('limit_reached'),
            jsonb_build_object('outcome', 'limit_reached', 'status', 'pending', 'attempts_24h', v_count, 'max_attempts', v_max));
        RETURN jsonb_build_object('proceed', false, 'result', 'limit_reached');
    END IF;

    INSERT INTO public.verification_attempts (user_id, selfie_path, avatar_url, threshold)
    VALUES (p_user_id, v_row.selfie_path, NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), ''), v_threshold)
    RETURNING id INTO v_attempt_id;

    UPDATE public.profile_verifications
    SET auto_result = 'running', auto_checked_at = NOW(), auto_threshold = v_threshold
    WHERE user_id = p_user_id;

    RETURN jsonb_build_object(
        'proceed', true,
        'attempt_id', v_attempt_id,
        'selfie_path', v_row.selfie_path,
        'avatar_url', NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), '')
    );
END;
$$;

-- Fin : le serveur transmet ce qu'Amazon a mesuré, la base décide.
--   p_failure : NULL si l'analyse a abouti, sinon 'service_error' ou 'no_profile_photo'
CREATE OR REPLACE FUNCTION public.finish_auto_verification(
    p_attempt_id UUID,
    p_selfie_faces INTEGER DEFAULT NULL,
    p_similarity NUMERIC DEFAULT NULL,
    p_profile_faces INTEGER DEFAULT NULL,
    p_failure TEXT DEFAULT NULL,
    p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_attempt public.verification_attempts;
    v_row public.profile_verifications;
    v_profile public.profiles;
    v_outcome TEXT;
    v_status TEXT;
    v_similarity NUMERIC(5,2);
    v_reason TEXT;
BEGIN
    IF p_failure IS NOT NULL AND p_failure NOT IN ('service_error', 'no_profile_photo') THEN
        RAISE EXCEPTION 'KAREA_INVALID_FAILURE';
    END IF;
    IF p_similarity IS NOT NULL AND (p_similarity < 0 OR p_similarity > 100) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SIMILARITY';
    END IF;
    IF (p_selfie_faces IS NOT NULL AND p_selfie_faces < 0) OR (p_profile_faces IS NOT NULL AND p_profile_faces < 0) THEN
        RAISE EXCEPTION 'KAREA_INVALID_FACES';
    END IF;
    IF p_failure IS NULL AND p_selfie_faces IS NULL THEN
        RAISE EXCEPTION 'KAREA_INVALID_FACES';
    END IF;

    SELECT * INTO v_attempt FROM public.verification_attempts WHERE id = p_attempt_id FOR UPDATE;
    IF v_attempt.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_ATTEMPT_NOT_FOUND';
    END IF;
    IF v_attempt.outcome <> 'running' THEN
        RETURN jsonb_build_object('result', 'already_finished', 'outcome', v_attempt.outcome);
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = v_attempt.user_id FOR UPDATE;
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_attempt.user_id;

    -- Valeur tronquée (jamais arrondie vers le haut) : 89,996 % s'affiche 89,99 %, sous un seuil de 90 %
    v_similarity := trunc(p_similarity, 2);

    IF v_row.user_id IS NULL OR v_row.status <> 'pending' OR v_row.selfie_path IS DISTINCT FROM v_attempt.selfie_path THEN
        v_outcome := 'superseded';  -- un admin a décidé entre-temps : on ne touche pas à la demande
    ELSIF p_failure IS NOT NULL THEN
        v_outcome := p_failure;
    ELSIF p_selfie_faces = 0 THEN
        v_outcome := 'no_face';
    ELSIF p_selfie_faces > 1 THEN
        v_outcome := 'multiple_faces';
    ELSIF NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), '') IS DISTINCT FROM v_attempt.avatar_url THEN
        v_outcome := 'photo_changed';
    ELSIF p_similarity IS NULL THEN
        v_outcome := 'profile_no_face';
    ELSIF p_similarity >= v_attempt.threshold THEN
        v_outcome := 'verified';
    ELSE
        v_outcome := 'below_threshold';
    END IF;

    UPDATE public.verification_attempts
    SET outcome = v_outcome,
        similarity = v_similarity,
        selfie_faces = p_selfie_faces,
        profile_faces = p_profile_faces,
        error = left(NULLIF(btrim(COALESCE(p_error, '')), ''), 300),
        finished_at = NOW()
    WHERE id = p_attempt_id;

    IF v_outcome = 'superseded' THEN
        RETURN jsonb_build_object('result', 'superseded', 'status', COALESCE(v_row.status, 'not_submitted'));
    END IF;

    v_status := CASE
        WHEN v_outcome = 'verified' THEN 'verified'
        WHEN v_outcome IN ('no_face', 'multiple_faces') THEN 'rejected'
        ELSE 'pending'
    END;

    v_reason := CASE v_outcome
        WHEN 'no_face' THEN 'Aucun visage détecté sur le selfie : reprends-le de face, bien éclairée, le visage entier dans l''ovale.'
        WHEN 'multiple_faces' THEN 'Plusieurs visages détectés sur le selfie : reprends-le seule sur la photo.'
    END;

    UPDATE public.profile_verifications
    SET status = v_status,
        rejection_reason = v_reason,
        reviewed_at = CASE WHEN v_status = 'pending' THEN NULL ELSE NOW() END,
        reviewed_by = NULL,
        decision_mode = CASE WHEN v_status = 'pending' THEN NULL ELSE 'auto' END,
        auto_result = v_outcome,
        similarity = v_similarity,
        auto_threshold = v_attempt.threshold,
        auto_checked_at = NOW()
    WHERE user_id = v_attempt.user_id;

    IF v_status = 'verified' THEN
        PERFORM set_config('karea.internal_verification', 'true', true);
        UPDATE public.profiles
        SET is_verified = TRUE, updated_at = NOW()
        WHERE id = v_attempt.user_id AND gender = 'female';
        PERFORM set_config('karea.internal_verification', 'false', true);
    END IF;

    PERFORM public._log_auto_verification('auto_verification', v_attempt.user_id,
        public._auto_verification_label(v_outcome),
        jsonb_strip_nulls(jsonb_build_object(
            'outcome', v_outcome,
            'status', v_status,
            'similarity', v_similarity,
            'threshold', v_attempt.threshold,
            'selfie_faces', p_selfie_faces,
            'profile_faces', p_profile_faces,
            'error', left(NULLIF(btrim(COALESCE(p_error, '')), ''), 300),
            'attempt_id', p_attempt_id)));

    RETURN jsonb_build_object('result', v_outcome, 'status', v_status, 'similarity', v_similarity);
END;
$$;

REVOKE ALL ON FUNCTION public.begin_auto_verification(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_auto_verification(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 5. NOUVELLE PHOTO DE PROFIL APRÈS LA VALIDATION : SELFIE À REFAIRE
--    Ce trigger passe après trg_protect_profile_verification_flag (ordre alphabétique).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverify_on_avatar_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.gender = 'female'
       AND OLD.is_verified
       AND NEW.is_verified
       AND NEW.avatar_url IS DISTINCT FROM OLD.avatar_url
       AND NOT public.is_admin() THEN
        NEW.is_verified := FALSE;

        UPDATE public.profile_verifications
        SET status = 'rejected',
            rejection_reason = 'Photo de profil modifiée : refais un selfie pour confirmer que c''est bien toi.',
            reviewed_at = NOW(),
            reviewed_by = NULL,
            decision_mode = 'auto',
            auto_result = 'profile_photo_changed',
            similarity = NULL,
            auto_threshold = NULL,
            auto_checked_at = NOW()
        WHERE user_id = NEW.id;

        PERFORM public._log_auto_verification('verification_reset', NEW.id,
            public._auto_verification_label('profile_photo_changed'), '{}'::JSONB);
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reverify_on_avatar_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reverify_on_avatar_change ON public.profiles;
CREATE TRIGGER trg_reverify_on_avatar_change
BEFORE UPDATE OF avatar_url ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.reverify_on_avatar_change();

-- ------------------------------------------------------------------------------
-- 6. STATUT VU PAR LA FEMME : identique à la version 20261126120000, avec en plus
--    reason_code (motif d'un refus automatique, traduit dans sa langue par le site)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_verification()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_status TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

    IF v_profile.id IS NULL OR v_profile.gender <> 'female' THEN
        RETURN jsonb_build_object('applicable', false, 'status', 'not_submitted', 'has_photo', false);
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = v_uid;

    -- profiles.is_verified fait foi pour le statut « vérifié »
    v_status := CASE
        WHEN v_profile.is_verified THEN 'verified'
        WHEN v_row.user_id IS NULL OR v_row.status = 'verified' THEN 'not_submitted'
        ELSE v_row.status
    END;

    RETURN jsonb_build_object(
        'applicable', true,
        'status', v_status,
        'rejection_reason', CASE WHEN v_status = 'rejected' THEN v_row.rejection_reason END,
        'reason_code', CASE
            WHEN v_status = 'rejected' AND v_row.decision_mode = 'auto'
                 AND v_row.auto_result IN ('no_face', 'multiple_faces', 'profile_photo_changed')
            THEN v_row.auto_result
        END,
        'submitted_at', v_row.submitted_at,
        'reviewed_at', v_row.reviewed_at,
        'has_photo', public.has_profile_photo(v_uid)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_verification() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_verification() TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. ADMIN › VÉRIFICATIONS : mêmes colonnes qu'avant + score, décision, tentatives
--    (nouvelles colonnes en fin de liste : changement de type de retour, d'où le DROP)
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_verifications(TEXT);

CREATE FUNCTION public.admin_list_verifications(p_status TEXT DEFAULT 'pending')
RETURNS TABLE (
    user_id UUID,
    first_name TEXT,
    avatar_url TEXT,
    city TEXT,
    country TEXT,
    birthdate DATE,
    selfie_path TEXT,
    submitted_at TIMESTAMPTZ,
    status TEXT,
    rejection_reason TEXT,
    reviewed_at TIMESTAMPTZ,
    decision_mode TEXT,
    auto_result TEXT,
    similarity NUMERIC,
    auto_threshold NUMERIC,
    auto_checked_at TIMESTAMPTZ,
    attempts_24h INTEGER,
    max_attempts INTEGER,
    recent_attempts JSONB
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_max INTEGER := COALESCE(public._config_numeric('auto_verification_max_attempts'), 3)::INTEGER;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    SELECT v.user_id, p.first_name, p.avatar_url, p.city, p.country, p.birthdate, v.selfie_path, v.submitted_at,
           v.status, v.rejection_reason, v.reviewed_at,
           v.decision_mode, v.auto_result, v.similarity::NUMERIC, v.auto_threshold::NUMERIC, v.auto_checked_at,
           public._auto_verification_attempts_24h(v.user_id), v_max,
           COALESCE((
               SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                          'created_at', a.created_at,
                          'outcome', a.outcome,
                          'similarity', a.similarity,
                          'threshold', a.threshold,
                          'selfie_faces', a.selfie_faces,
                          'error', a.error)) ORDER BY a.created_at DESC)
               FROM (
                   SELECT * FROM public.verification_attempts va
                   WHERE va.user_id = v.user_id
                   ORDER BY va.created_at DESC
                   LIMIT 5
               ) a
           ), '[]'::JSONB)
    FROM public.profile_verifications v
    JOIN public.profiles p ON p.id = v.user_id
    WHERE p.gender = 'female' AND v.status = COALESCE(p_status, 'pending')
    ORDER BY CASE WHEN COALESCE(p_status, 'pending') = 'pending' THEN v.submitted_at END ASC,
             v.reviewed_at DESC NULLS LAST, v.submitted_at DESC
    LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_verifications(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_verifications(TEXT) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- VÉRIFICATION
-- ------------------------------------------------------------------------------
-- a) Chaque colonne doit valoir true
SELECT
    (SELECT count(*) = 5 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'profile_verifications'
       AND column_name IN ('decision_mode', 'auto_result', 'similarity', 'auto_threshold', 'auto_checked_at')) AS colonnes,
    to_regclass('public.verification_attempts') IS NOT NULL AS tentatives,
    (SELECT count(*) = 3 FROM pg_trigger
     WHERE tgname IN ('trg_validate_auto_verification_config', 'trg_profile_verification_decision_fields', 'trg_reverify_on_avatar_change')) AS triggers,
    has_function_privilege('service_role', 'public.begin_auto_verification(uuid)', 'EXECUTE')
        AND has_function_privilege('service_role', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text)', 'EXECUTE') AS serveur_autorise,
    NOT has_function_privilege('authenticated', 'public.begin_auto_verification(uuid)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text)', 'EXECUTE') AS membres_bloques,
    (SELECT count(*) = 3 FROM public.app_config
     WHERE key IN ('face_match_threshold', 'auto_verification_enabled', 'auto_verification_max_attempts')) AS reglages;

-- b) Les trois réglages (90, true, 3 si vous venez de créer les clés)
SELECT key, value FROM public.app_config
WHERE key IN ('face_match_threshold', 'auto_verification_enabled', 'auto_verification_max_attempts')
ORDER BY key;
