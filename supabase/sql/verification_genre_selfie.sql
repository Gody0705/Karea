-- ==============================================================================
-- KAREA - VÉRIFICATION AUTOMATIQUE : CONTRÔLE DU GENRE SUR LE SELFIE
-- Fichier : supabase/sql/verification_genre_selfie.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor, APRÈS
-- verification_automatique_rekognition.sql. Script ré-exécutable sans risque.
--
-- Amazon Rekognition (DetectFaces, attributs ALL) estime le genre du visage du selfie.
-- La base décide avec le seuil gender_male_block_threshold (app_config, 90 par défaut,
-- modifiable dans Admin › Réglages) :
--   - visage détecté comme masculin avec une confiance >= seuil -> vérification manuelle
--     (résultat gender_male) ;
--   - genre incertain (confiance < seuil, ou genre absent)       -> vérification manuelle
--     (résultat gender_uncertain) ;
--   - visage détecté comme féminin avec une confiance >= seuil  -> la comparaison avec la
--     photo de profil continue comme avant.
-- Dans les deux cas manuels, la demande reste « En attente » : le profil reste non vérifié
-- (ni appels reçus, ni gains, ni galerie, ni Hasard). L'admin voit le motif et le pourcentage
-- dans Vérifications et dans le Journal. La membre voit seulement un message neutre
-- (« ta vérification nécessite un contrôle manuel »).
--
-- Fonctions remplacées : validate_auto_verification_config, profile_verification_decision_fields,
-- _auto_verification_label, begin_auto_verification, finish_auto_verification (deux paramètres
-- en plus), get_my_verification, admin_list_verifications (colonnes en plus).
-- Le script s'arrête sans rien modifier s'il manque un prérequis ou si l'une de ces fonctions
-- diffère de la version du dépôt.
--
-- Aucun montant, aucun tarif et aucune fonction de facturation n'est modifié.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS ET GARDE-FOUS : le script s'arrête sans rien modifier
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_finish REGPROCEDURE := COALESCE(
        to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)'),
        to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text)'));
    v_check RECORD;
BEGIN
    IF to_regclass('public.verification_attempts') IS NULL THEN v_missing := array_append(v_missing, 'table verification_attempts'); END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'profile_verifications' AND column_name = 'auto_result') THEN
        v_missing := array_append(v_missing, 'colonne profile_verifications.auto_result');
    END IF;
    IF v_finish IS NULL THEN v_missing := array_append(v_missing, 'finish_auto_verification'); END IF;
    IF to_regprocedure('public.begin_auto_verification(uuid)') IS NULL THEN v_missing := array_append(v_missing, 'begin_auto_verification(uuid)'); END IF;
    IF to_regprocedure('public.validate_auto_verification_config()') IS NULL THEN v_missing := array_append(v_missing, 'validate_auto_verification_config()'); END IF;
    IF to_regprocedure('public.profile_verification_decision_fields()') IS NULL THEN v_missing := array_append(v_missing, 'profile_verification_decision_fields()'); END IF;
    IF to_regprocedure('public._auto_verification_label(text)') IS NULL THEN v_missing := array_append(v_missing, '_auto_verification_label(text)'); END IF;
    IF to_regprocedure('public._log_auto_verification(text,uuid,text,jsonb)') IS NULL THEN v_missing := array_append(v_missing, '_log_auto_verification'); END IF;
    IF to_regprocedure('public._auto_verification_attempts_24h(uuid)') IS NULL THEN v_missing := array_append(v_missing, '_auto_verification_attempts_24h(uuid)'); END IF;
    IF to_regprocedure('public._config_numeric(text)') IS NULL THEN v_missing := array_append(v_missing, '_config_numeric(text)'); END IF;
    IF to_regprocedure('public.get_my_verification()') IS NULL THEN v_missing := array_append(v_missing, 'get_my_verification()'); END IF;
    IF to_regprocedure('public.admin_list_verifications(text)') IS NULL THEN v_missing := array_append(v_missing, 'admin_list_verifications(text)'); END IF;

    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Prérequis manquants (exécutez d''abord verification_automatique_rekognition.sql) : %', array_to_string(v_missing, ', ');
    END IF;

    -- Les fonctions remplacées plus bas doivent être celles du dépôt (pas de modification faite à la main)
    FOR v_check IN
        SELECT * FROM (VALUES
            ('validate_auto_verification_config()', 'Nombre entier de tentatives, de 1 à 20.'),
            ('profile_verification_decision_fields()', 'NEW.auto_checked_at := NULL;'),
            ('_auto_verification_label(text)', 'Validée automatiquement : ressemblance suffisante'),
            ('begin_auto_verification(uuid)', 'public._config_numeric(''auto_verification_max_attempts'')'),
            ('get_my_verification()', '''reason_code'', CASE'),
            ('admin_list_verifications(text)', 'recent_attempts')
        ) AS t(fn, marker)
    LOOP
        IF position(v_check.marker IN pg_get_functiondef(('public.' || v_check.fn)::regprocedure)) = 0 THEN
            RAISE EXCEPTION '% en production diffère du dépôt : rien n''a été modifié. Envoyez-moi le résultat de SELECT pg_get_functiondef(''public.%''::regprocedure);', v_check.fn, v_check.fn;
        END IF;
    END LOOP;
    IF position('v_outcome := ''superseded''' IN pg_get_functiondef(v_finish)) = 0 THEN
        RAISE EXCEPTION 'finish_auto_verification en production diffère du dépôt : rien n''a été modifié. Envoyez-moi le résultat de SELECT pg_get_functiondef(''%''::regprocedure);', v_finish;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGE gender_male_block_threshold (une valeur déjà présente n'est pas écrasée)
-- ------------------------------------------------------------------------------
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
    IF NEW.key = 'gender_male_block_threshold' AND (v_num < 1 OR v_num > 100) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le seuil de détection masculine est un pourcentage, de 1 à 100.';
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
WHEN (NEW.key IN ('face_match_threshold', 'auto_verification_enabled', 'auto_verification_max_attempts', 'gender_male_block_threshold'))
EXECUTE FUNCTION public.validate_auto_verification_config();

INSERT INTO public.app_config (key, value, description)
VALUES
    ('gender_male_block_threshold', '90'::JSONB,
     'Vérification automatique : si Amazon détecte sur le selfie un visage masculin avec une confiance (en %) au moins égale à ce seuil, ou si le genre est incertain (confiance plus basse), la demande va en vérification manuelle.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. GENRE DÉTECTÉ : sur chaque demande et sur chaque tentative
--    gender_value : 'Male' ou 'Female' (valeur renvoyée par Amazon)
--    gender_confidence : confiance d'Amazon en % ; gender_threshold : seuil appliqué
-- ------------------------------------------------------------------------------
ALTER TABLE public.profile_verifications
    ADD COLUMN IF NOT EXISTS gender_value TEXT,
    ADD COLUMN IF NOT EXISTS gender_confidence NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS gender_threshold NUMERIC(5,2);

ALTER TABLE public.verification_attempts
    ADD COLUMN IF NOT EXISTS gender_value TEXT,
    ADD COLUMN IF NOT EXISTS gender_confidence NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS gender_threshold NUMERIC(5,2);

ALTER TABLE public.profile_verifications DROP CONSTRAINT IF EXISTS profile_verifications_gender_check;
ALTER TABLE public.profile_verifications ADD CONSTRAINT profile_verifications_gender_check
    CHECK ((gender_value IS NULL OR gender_value IN ('Male', 'Female'))
           AND (gender_confidence IS NULL OR gender_confidence BETWEEN 0 AND 100));

ALTER TABLE public.verification_attempts DROP CONSTRAINT IF EXISTS verification_attempts_gender_check;
ALTER TABLE public.verification_attempts ADD CONSTRAINT verification_attempts_gender_check
    CHECK ((gender_value IS NULL OR gender_value IN ('Male', 'Female'))
           AND (gender_confidence IS NULL OR gender_confidence BETWEEN 0 AND 100));

-- Deux résultats en plus : gender_male et gender_uncertain (vérification manuelle)
ALTER TABLE public.profile_verifications DROP CONSTRAINT IF EXISTS profile_verifications_auto_result_check;
ALTER TABLE public.profile_verifications ADD CONSTRAINT profile_verifications_auto_result_check
    CHECK (auto_result IS NULL OR auto_result IN (
        'running', 'verified', 'no_face', 'multiple_faces', 'below_threshold', 'profile_no_face',
        'no_profile_photo', 'photo_changed', 'service_error', 'limit_reached', 'disabled', 'profile_photo_changed',
        'gender_male', 'gender_uncertain'));

ALTER TABLE public.verification_attempts DROP CONSTRAINT IF EXISTS verification_attempts_outcome_check;
ALTER TABLE public.verification_attempts ADD CONSTRAINT verification_attempts_outcome_check
    CHECK (outcome IN (
        'running', 'verified', 'no_face', 'multiple_faces', 'below_threshold', 'profile_no_face',
        'no_profile_photo', 'photo_changed', 'service_error', 'superseded',
        'gender_male', 'gender_uncertain'));

-- Nouveau selfie envoyé : l'analyse précédente (genre compris) ne vaut plus. Décision d'un admin : « manuel ».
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
        NEW.gender_value := NULL;
        NEW.gender_confidence := NULL;
        NEW.gender_threshold := NULL;
    ELSIF NEW.status IN ('verified', 'rejected')
          AND NEW.status IS DISTINCT FROM OLD.status
          AND NEW.reviewed_by IS NOT NULL THEN
        NEW.decision_mode := 'manual';
    END IF;
    RETURN NEW;
END;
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
        WHEN 'gender_male' THEN 'Vérification manuelle : visage détecté comme masculin'
        WHEN 'gender_uncertain' THEN 'Vérification manuelle : genre incertain'
        WHEN 'profile_photo_changed' THEN 'Photo de profil modifiée après la validation : nouveau selfie demandé'
        ELSE p_outcome
    END;
$$;

-- ------------------------------------------------------------------------------
-- 3. DÉBUT D'ANALYSE : le seuil de genre est lu et figé sur la tentative
--    (seuil absent ou hors de 1-100 : vérification automatique désactivée)
-- ------------------------------------------------------------------------------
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
    v_gender_threshold NUMERIC := public._config_numeric('gender_male_block_threshold');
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
    IF NOT COALESCE(v_enabled, false)
       OR v_threshold IS NULL OR v_threshold < 1 OR v_threshold > 100
       OR v_gender_threshold IS NULL OR v_gender_threshold < 1 OR v_gender_threshold > 100 THEN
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

    INSERT INTO public.verification_attempts (user_id, selfie_path, avatar_url, threshold, gender_threshold)
    VALUES (p_user_id, v_row.selfie_path, NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), ''), v_threshold, v_gender_threshold)
    RETURNING id INTO v_attempt_id;

    UPDATE public.profile_verifications
    SET auto_result = 'running', auto_checked_at = NOW(), auto_threshold = v_threshold, gender_threshold = v_gender_threshold
    WHERE user_id = p_user_id;

    RETURN jsonb_build_object(
        'proceed', true,
        'attempt_id', v_attempt_id,
        'selfie_path', v_row.selfie_path,
        'avatar_url', NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), '')
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. FIN D'ANALYSE : deux paramètres en plus (genre et confiance renvoyés par Amazon)
--    L'ancienne version (6 paramètres) est supprimée. Un appel sans genre (ancien code du site)
--    donne « genre incertain » : la demande attend l'admin, rien n'est validé sans contrôle.
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.finish_auto_verification(
    p_attempt_id UUID,
    p_selfie_faces INTEGER DEFAULT NULL,
    p_similarity NUMERIC DEFAULT NULL,
    p_profile_faces INTEGER DEFAULT NULL,
    p_failure TEXT DEFAULT NULL,
    p_error TEXT DEFAULT NULL,
    p_gender TEXT DEFAULT NULL,
    p_gender_confidence NUMERIC DEFAULT NULL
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
    v_gender_confidence NUMERIC(5,2);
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
    IF (p_gender IS NOT NULL AND p_gender NOT IN ('Male', 'Female'))
       OR (p_gender_confidence IS NOT NULL AND (p_gender_confidence < 0 OR p_gender_confidence > 100)) THEN
        RAISE EXCEPTION 'KAREA_INVALID_GENDER';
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

    -- Valeurs tronquées (jamais arrondies vers le haut) : 89,996 % s'affiche 89,99 %, sous un seuil de 90 %
    v_similarity := trunc(p_similarity, 2);
    v_gender_confidence := trunc(p_gender_confidence, 2);

    IF v_row.user_id IS NULL OR v_row.status <> 'pending' OR v_row.selfie_path IS DISTINCT FROM v_attempt.selfie_path THEN
        v_outcome := 'superseded';  -- un admin a décidé entre-temps : on ne touche pas à la demande
    ELSIF p_selfie_faces IS NULL THEN
        v_outcome := p_failure;  -- selfie illisible ou Amazon indisponible avant le comptage des visages
    ELSIF p_selfie_faces = 0 THEN
        v_outcome := 'no_face';
    ELSIF p_selfie_faces > 1 THEN
        v_outcome := 'multiple_faces';
    -- Un seul visage : seul un visage féminin au-dessus du seuil poursuit l'analyse automatique
    ELSIF p_gender = 'Male' AND p_gender_confidence >= v_attempt.gender_threshold THEN
        v_outcome := 'gender_male';
    ELSIF v_attempt.gender_threshold IS NULL OR p_gender IS DISTINCT FROM 'Female'
          OR p_gender_confidence IS NULL OR p_gender_confidence < v_attempt.gender_threshold THEN
        v_outcome := 'gender_uncertain';
    ELSIF p_failure IS NOT NULL THEN
        v_outcome := p_failure;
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
        gender_value = p_gender,
        gender_confidence = v_gender_confidence,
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
        gender_value = p_gender,
        gender_confidence = v_gender_confidence,
        gender_threshold = v_attempt.gender_threshold,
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
            'gender', p_gender,
            'gender_confidence', v_gender_confidence,
            'gender_threshold', v_attempt.gender_threshold,
            'selfie_faces', p_selfie_faces,
            'profile_faces', p_profile_faces,
            'error', left(NULLIF(btrim(COALESCE(p_error, '')), ''), 300),
            'attempt_id', p_attempt_id)));

    RETURN jsonb_build_object('result', v_outcome, 'status', v_status, 'similarity', v_similarity);
END;
$$;

REVOKE ALL ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT, TEXT, NUMERIC) TO service_role;

-- ------------------------------------------------------------------------------
-- 5. STATUT VU PAR LA FEMME : reason_code 'manual_review' (neutre) quand le contrôle du genre
--    a envoyé la demande en vérification manuelle. Le genre détecté n'est jamais renvoyé.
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
            WHEN v_status = 'pending' AND v_row.auto_result IN ('gender_male', 'gender_uncertain')
            THEN 'manual_review'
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
-- 6. ADMIN › VÉRIFICATIONS : mêmes colonnes qu'avant + genre détecté, confiance et seuil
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
    recent_attempts JSONB,
    gender_value TEXT,
    gender_confidence NUMERIC,
    gender_threshold NUMERIC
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
                          'gender', a.gender_value,
                          'gender_confidence', a.gender_confidence,
                          'error', a.error)) ORDER BY a.created_at DESC)
               FROM (
                   SELECT * FROM public.verification_attempts va
                   WHERE va.user_id = v.user_id
                   ORDER BY va.created_at DESC
                   LIMIT 5
               ) a
           ), '[]'::JSONB),
           v.gender_value, v.gender_confidence::NUMERIC, v.gender_threshold::NUMERIC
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
-- VÉRIFICATION (une seule ligne) : les quatre premières colonnes doivent valoir true,
-- seuil_genre doit valoir 90 si la clé vient d'être créée
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) = 3 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'profile_verifications'
       AND column_name IN ('gender_value', 'gender_confidence', 'gender_threshold'))
    AND (SELECT count(*) = 3 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'verification_attempts'
       AND column_name IN ('gender_value', 'gender_confidence', 'gender_threshold')) AS colonnes,
    to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text)') IS NULL
        AND has_function_privilege('service_role', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)', 'EXECUTE') AS serveur_autorise,
    NOT has_function_privilege('authenticated', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)', 'EXECUTE') AS membres_bloques,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_validate_auto_verification_config') AS controle_reglages,
    (SELECT value #>> '{}' FROM public.app_config WHERE key = 'gender_male_block_threshold') AS seuil_genre;
