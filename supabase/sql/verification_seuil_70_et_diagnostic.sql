-- ==============================================================================
-- KAREA - VÉRIFICATION AUTOMATIQUE : SEUIL DE RESSEMBLANCE 90 -> 70 ET DIAGNOSTIC
-- Fichier : supabase/sql/verification_seuil_70_et_diagnostic.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- 1. Baisse le seuil de ressemblance (app_config face_match_threshold) de 90 à 70 %.
--    C'est le même réglage que « Seuil de ressemblance » dans Admin › Réglages ; il s'applique
--    aux prochains selfies (les analyses passées gardent le seuil de leur moment).
--    Rien d'autre n'est modifié : ni l'interrupteur, ni le seuil de genre, ni la limite de tentatives.
-- 2. Affiche, pour les 10 derniers selfies envoyés par des femmes, le résultat exact de
--    l'analyse automatique et sa cause en clair (colonne « cause »).
--
-- Aucun montant, aucun tarif, aucun token et aucune fonction n'est modifié.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS : le script s'arrête sans rien modifier s'il manque quelque chose
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.app_config WHERE key = 'face_match_threshold') THEN
        v_missing := array_append(v_missing, 'réglage face_match_threshold');
    END IF;
    IF to_regclass('public.verification_attempts') IS NULL THEN
        v_missing := array_append(v_missing, 'table verification_attempts');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'verification_attempts' AND column_name = 'gender_value') THEN
        v_missing := array_append(v_missing, 'colonne verification_attempts.gender_value');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'profile_verifications' AND column_name = 'auto_result') THEN
        v_missing := array_append(v_missing, 'colonne profile_verifications.auto_result');
    END IF;
    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'KAREA : prérequis manquants, rien n''a été modifié : %', array_to_string(v_missing, ', ');
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. SEUIL DE RESSEMBLANCE : 70 %
--    (le déclencheur existant refuse toute valeur hors de 1 à 100)
-- ------------------------------------------------------------------------------
BEGIN;

UPDATE public.app_config
SET value = '70'::JSONB,
    updated_at = NOW()
WHERE key = 'face_match_threshold';

COMMIT;

-- ------------------------------------------------------------------------------
-- 2. DIAGNOSTIC (lecture seule) : les 10 derniers selfies de femmes
--    seuil_actuel doit afficher 70 ; seuil_applique est celui du moment de l'analyse.
-- ------------------------------------------------------------------------------
WITH reglages AS (
    SELECT
        (SELECT value #>> '{}' FROM public.app_config WHERE key = 'face_match_threshold') AS seuil_actuel,
        (SELECT value #>> '{}' FROM public.app_config WHERE key = 'auto_verification_enabled') AS auto_activee
)
SELECT
    p.first_name AS prenom,
    pv.submitted_at AS selfie_envoye,
    pv.status AS statut,
    CASE pv.decision_mode WHEN 'auto' THEN 'automatique' WHEN 'manual' THEN 'à la main' ELSE 'en attente' END AS decision,
    CASE
        WHEN pv.auto_result IS NULL THEN
            'Analyse jamais lancée : le serveur qui a reçu le selfie n''a pas la clé SUPABASE_SERVICE_ROLE_KEY (cas du site en local) ou l''appel n''a pas abouti'
        WHEN pv.auto_result = 'verified' THEN 'Validée automatiquement'
        WHEN pv.auto_result = 'below_threshold' THEN
            'Ressemblance trop basse : ' || COALESCE(pv.similarity::TEXT, '?') || ' % pour un seuil de ' || COALESCE(pv.auto_threshold::TEXT, '?') || ' %'
        WHEN pv.auto_result = 'service_error' THEN
            'Erreur Amazon Rekognition : ' || COALESCE(a.error, 'sans détail')
        WHEN pv.auto_result = 'disabled' THEN
            'Vérification automatique désactivée (auto_verification_enabled) au moment du selfie'
        WHEN pv.auto_result = 'gender_uncertain' THEN
            'Genre incertain : Amazon voit ' || COALESCE(pv.gender_value, 'aucun genre') || ' à ' || COALESCE(pv.gender_confidence::TEXT, '?')
            || ' % (seuil de genre ' || COALESCE(pv.gender_threshold::TEXT, '?') || ' %)'
        WHEN pv.auto_result = 'gender_male' THEN
            'Visage détecté comme masculin à ' || COALESCE(pv.gender_confidence::TEXT, '?') || ' %'
        WHEN pv.auto_result = 'no_profile_photo' THEN
            'Pas de photo de profil exploitable (absente ou photo Google) : ' || COALESCE(a.error, 'sans détail')
        WHEN pv.auto_result = 'profile_no_face' THEN 'Aucun visage reconnu sur la photo de profil'
        WHEN pv.auto_result = 'photo_changed' THEN 'Photo de profil changée pendant l''analyse'
        WHEN pv.auto_result = 'limit_reached' THEN 'Trop de tentatives automatiques sur 24 h'
        WHEN pv.auto_result = 'no_face' THEN 'Aucun visage sur le selfie'
        WHEN pv.auto_result = 'multiple_faces' THEN 'Plusieurs visages sur le selfie'
        WHEN pv.auto_result = 'profile_photo_changed' THEN 'Photo de profil changée après la validation'
        WHEN pv.auto_result = 'running' AND a.outcome = 'superseded' THEN 'Validée à la main avant la fin de l''analyse'
        WHEN pv.auto_result = 'running' THEN 'Analyse commencée mais jamais terminée (serveur coupé avant la fin)'
        ELSE pv.auto_result
    END AS cause,
    pv.similarity AS ressemblance,
    pv.auto_threshold AS seuil_applique,
    pv.gender_value AS genre_detecte,
    pv.gender_confidence AS confiance_genre,
    a.error AS erreur,
    a.created_at AS analyse_le,
    r.seuil_actuel,
    r.auto_activee
FROM public.profile_verifications pv
JOIN public.profiles p ON p.id = pv.user_id AND p.gender = 'female'
CROSS JOIN reglages r
LEFT JOIN LATERAL (
    SELECT va.outcome, va.error, va.created_at
    FROM public.verification_attempts va
    WHERE va.user_id = pv.user_id AND va.selfie_path = pv.selfie_path
    ORDER BY va.created_at DESC
    LIMIT 1
) a ON TRUE
ORDER BY pv.submitted_at DESC
LIMIT 10;
