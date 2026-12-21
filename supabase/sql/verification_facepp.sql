-- ==============================================================================
-- KAREA - VÉRIFICATION AUTOMATIQUE AVEC FACE++ (à la place d'Amazon Rekognition)
-- Fichier : supabase/sql/verification_facepp.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor, APRÈS verification_genre_selfie.sql.
-- Script ré-exécutable sans risque.
--
-- Amazon a bloqué Rekognition : le site compare maintenant le selfie et la photo de profil avec Face++.
-- À chaque comparaison, Face++ renvoie une confiance (0 à 100) et ses propres seuils (« 1e-3 », « 1e-4 »,
-- « 1e-5 »), qui peuvent changer d'un appel à l'autre. Le site transmet la confiance et le seuil « 1e-4 »
-- de CETTE comparaison ; la base décide :
--   - confiance au moins égale au seuil (arrondi au centième supérieur, donc jamais plus bas que
--     celui de Face++)                           -> validée automatiquement ;
--   - confiance plus basse, ou seuil absent      -> vérification manuelle (Admin › Vérifications).
-- Genre : Face++ donne « Male » ou « Female » sans pourcentage. Un visage détecté comme masculin, ou un
-- genre absent, va en vérification manuelle (même règle qu'avec Amazon, sans seuil de confiance).
-- Aucun visage ou plusieurs visages sur le selfie : refus automatique avec un message clair (comme avant).
--
-- Amazon Rekognition reste possible (gardé dans le code du site, désactivé) : pour lui rien ne change,
-- les seuils face_match_threshold et gender_male_block_threshold s'appliquent toujours.
--
-- Fonction remplacée : finish_auto_verification (deux paramètres en plus, p_provider et p_match_threshold).
-- L'ancien code du site (8 paramètres) continue de fonctionner : il est traité comme Amazon.
-- Colonne ajoutée : verification_attempts.provider (service qui a fait l'analyse).
-- Le script s'arrête sans rien modifier s'il manque un prérequis ou si la fonction diffère du dépôt.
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
        to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric,text,numeric)'),
        to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)'));
    v_def TEXT;
BEGIN
    IF to_regclass('public.verification_attempts') IS NULL THEN v_missing := array_append(v_missing, 'table verification_attempts'); END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'verification_attempts' AND column_name = 'gender_threshold') THEN
        v_missing := array_append(v_missing, 'colonne verification_attempts.gender_threshold');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'profile_verifications' AND column_name = 'gender_threshold') THEN
        v_missing := array_append(v_missing, 'colonne profile_verifications.gender_threshold');
    END IF;
    IF v_finish IS NULL THEN v_missing := array_append(v_missing, 'finish_auto_verification (version avec le genre)'); END IF;
    IF to_regprocedure('public._log_auto_verification(text,uuid,text,jsonb)') IS NULL THEN v_missing := array_append(v_missing, '_log_auto_verification'); END IF;
    IF to_regprocedure('public._auto_verification_label(text)') IS NULL THEN v_missing := array_append(v_missing, '_auto_verification_label(text)'); END IF;

    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Prérequis manquants (exécutez d''abord verification_automatique_rekognition.sql puis verification_genre_selfie.sql) : %',
            array_to_string(v_missing, ', ');
    END IF;

    -- La fonction remplacée doit être celle du dépôt (pas de modification faite à la main)
    v_def := pg_get_functiondef(v_finish);
    IF position('v_outcome := ''superseded''' IN v_def) = 0
       OR position('p_gender_confidence >= v_attempt.gender_threshold' IN v_def) = 0 THEN
        RAISE EXCEPTION 'finish_auto_verification en production diffère du dépôt : rien n''a été modifié. Envoyez-moi le résultat de SELECT pg_get_functiondef(''%''::regprocedure);', v_finish;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. SERVICE QUI A FAIT L'ANALYSE, ET SEUIL INCONNU TANT QUE FACE++ N'A PAS COMPARÉ
--    provider : 'facepp' ou 'rekognition' (vide pour les anciennes tentatives : Amazon)
--    threshold : seuil appliqué ; avec Face++, vide si la comparaison n'a pas eu lieu
-- ------------------------------------------------------------------------------
ALTER TABLE public.verification_attempts ADD COLUMN IF NOT EXISTS provider TEXT;

ALTER TABLE public.verification_attempts DROP CONSTRAINT IF EXISTS verification_attempts_provider_check;
ALTER TABLE public.verification_attempts ADD CONSTRAINT verification_attempts_provider_check
    CHECK (provider IS NULL OR provider IN ('rekognition', 'facepp'));

ALTER TABLE public.verification_attempts ALTER COLUMN threshold DROP NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. FIN D'ANALYSE : deux paramètres en plus
--    p_provider        : 'facepp' ou 'rekognition' (absent = Amazon, comme l'ancien code du site)
--    p_match_threshold : seuil « 1e-4 » renvoyé par Face++ pour cette comparaison (Face++ seulement)
--    L'ancienne version (8 paramètres) est supprimée.
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT, TEXT, NUMERIC);

CREATE OR REPLACE FUNCTION public.finish_auto_verification(
    p_attempt_id UUID,
    p_selfie_faces INTEGER DEFAULT NULL,
    p_similarity NUMERIC DEFAULT NULL,
    p_profile_faces INTEGER DEFAULT NULL,
    p_failure TEXT DEFAULT NULL,
    p_error TEXT DEFAULT NULL,
    p_gender TEXT DEFAULT NULL,
    p_gender_confidence NUMERIC DEFAULT NULL,
    p_provider TEXT DEFAULT NULL,
    p_match_threshold NUMERIC DEFAULT NULL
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
    v_provider TEXT := COALESCE(NULLIF(btrim(COALESCE(p_provider, '')), ''), 'rekognition');
    v_outcome TEXT;
    v_status TEXT;
    v_similarity NUMERIC(5,2);
    v_gender_confidence NUMERIC(5,2);
    v_threshold NUMERIC(5,2);
    v_gender_threshold NUMERIC(5,2);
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
    IF v_provider NOT IN ('rekognition', 'facepp') THEN
        RAISE EXCEPTION 'KAREA_INVALID_PROVIDER';
    END IF;
    -- Amazon : seul le seuil de Karea (app_config) s'applique. Face++ : seuil entre 0 et 100, genre sans pourcentage.
    IF p_match_threshold IS NOT NULL AND (v_provider <> 'facepp' OR p_match_threshold <= 0 OR p_match_threshold > 100) THEN
        RAISE EXCEPTION 'KAREA_INVALID_THRESHOLD';
    END IF;
    IF v_provider = 'facepp' AND p_gender_confidence IS NOT NULL THEN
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

    -- Seuils appliqués : Amazon, ceux de Karea figés au début ; Face++, celui de cette comparaison,
    -- arrondi au centième SUPÉRIEUR (jamais plus bas que celui de Face++), et pas de seuil de genre
    IF v_provider = 'facepp' THEN
        v_threshold := ceil(p_match_threshold * 100) / 100;
        v_gender_threshold := NULL;
    ELSE
        v_threshold := v_attempt.threshold;
        v_gender_threshold := v_attempt.gender_threshold;
    END IF;

    IF v_row.user_id IS NULL OR v_row.status <> 'pending' OR v_row.selfie_path IS DISTINCT FROM v_attempt.selfie_path THEN
        v_outcome := 'superseded';  -- un admin a décidé entre-temps : on ne touche pas à la demande
    ELSIF p_selfie_faces IS NULL THEN
        v_outcome := p_failure;  -- selfie illisible ou service indisponible avant le comptage des visages
    ELSIF p_selfie_faces = 0 THEN
        v_outcome := 'no_face';
    ELSIF p_selfie_faces > 1 THEN
        v_outcome := 'multiple_faces';
    -- Amazon : seul un visage féminin au-dessus du seuil de confiance poursuit l'analyse automatique
    ELSIF v_provider = 'rekognition' AND p_gender = 'Male' AND p_gender_confidence >= v_attempt.gender_threshold THEN
        v_outcome := 'gender_male';
    ELSIF v_provider = 'rekognition'
          AND (v_attempt.gender_threshold IS NULL OR p_gender IS DISTINCT FROM 'Female'
               OR p_gender_confidence IS NULL OR p_gender_confidence < v_attempt.gender_threshold) THEN
        v_outcome := 'gender_uncertain';
    -- Face++ : genre sans pourcentage ; seul « Female » poursuit l'analyse automatique
    ELSIF v_provider = 'facepp' AND p_gender = 'Male' THEN
        v_outcome := 'gender_male';
    ELSIF v_provider = 'facepp' AND p_gender IS DISTINCT FROM 'Female' THEN
        v_outcome := 'gender_uncertain';
    ELSIF p_failure IS NOT NULL THEN
        v_outcome := p_failure;
    ELSIF NULLIF(btrim(COALESCE(v_profile.avatar_url, '')), '') IS DISTINCT FROM v_attempt.avatar_url THEN
        v_outcome := 'photo_changed';
    ELSIF p_similarity IS NULL THEN
        v_outcome := 'profile_no_face';
    ELSIF v_threshold IS NULL THEN
        v_outcome := 'service_error';  -- Face++ n'a pas donné de seuil : jamais de validation sans seuil
    ELSIF p_similarity >= v_threshold THEN
        v_outcome := 'verified';
    ELSE
        v_outcome := 'below_threshold';
    END IF;

    UPDATE public.verification_attempts
    SET outcome = v_outcome,
        provider = v_provider,
        threshold = v_threshold,
        similarity = v_similarity,
        selfie_faces = p_selfie_faces,
        profile_faces = p_profile_faces,
        gender_value = p_gender,
        gender_confidence = v_gender_confidence,
        gender_threshold = v_gender_threshold,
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
        auto_threshold = v_threshold,
        gender_value = p_gender,
        gender_confidence = v_gender_confidence,
        gender_threshold = v_gender_threshold,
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
            'provider', v_provider,
            'similarity', v_similarity,
            'threshold', v_threshold,
            'gender', p_gender,
            'gender_confidence', v_gender_confidence,
            'gender_threshold', v_gender_threshold,
            'selfie_faces', p_selfie_faces,
            'profile_faces', p_profile_faces,
            'error', left(NULLIF(btrim(COALESCE(p_error, '')), ''), 300),
            'attempt_id', p_attempt_id)));

    RETURN jsonb_build_object('result', v_outcome, 'status', v_status, 'similarity', v_similarity, 'provider', v_provider);
END;
$$;

REVOKE ALL ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT, TEXT, NUMERIC, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_auto_verification(UUID, INTEGER, NUMERIC, INTEGER, TEXT, TEXT, TEXT, NUMERIC, TEXT, NUMERIC) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- VÉRIFICATION (une seule ligne) : toutes les colonnes doivent valoir true
-- ------------------------------------------------------------------------------
SELECT
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'verification_attempts' AND column_name = 'provider') AS colonne_service,
    (SELECT is_nullable = 'YES' FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'verification_attempts' AND column_name = 'threshold') AS seuil_facultatif,
    to_regprocedure('public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric)') IS NULL AS ancienne_version_supprimee,
    has_function_privilege('service_role', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric,text,numeric)', 'EXECUTE') AS serveur_autorise,
    NOT has_function_privilege('authenticated', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric,text,numeric)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.finish_auto_verification(uuid,integer,numeric,integer,text,text,text,numeric,text,numeric)', 'EXECUTE') AS membres_bloques;
