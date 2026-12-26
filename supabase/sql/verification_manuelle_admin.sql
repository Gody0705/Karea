-- ==============================================================================
-- KAREA - ADMIN : VÉRIFICATION MANUELLE D'UNE FEMME (ET ANNULATION)
-- Fichier : supabase/sql/verification_manuelle_admin.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script : il AJOUTE 3 fonctions (et un outil interne). Il ne réécrit aucune
-- fonction existante et ne change aucune table.
--  1. admin_get_verification_state : lecture pour la fiche admin (statut, comment elle a été
--     vérifiée, selfie, bonus de bienvenue, appel en cours).
--  2. admin_verify_female_manually : « Vérifier manuellement ». La case profiles.is_verified passe
--     à vrai avec le même verrou interne que la validation d'un selfie : badge, galerie, appels et
--     gains se comportent exactement comme après une vérification Face++.
--     - Selfie présent (en attente ou refusé) : sa demande passe à « vérifiée », marquée « manuelle »
--       (decision_mode = 'manual') ; ce selfie sert ensuite au contrôle Face++ du bonus, comme d'habitude.
--     - Pas de selfie : aucune demande n'est créée (la base exige un selfie par demande) ; seule la
--       case est cochée. La liste privée Face++ ne peut pas être vérifiée : le bonus reste en attente
--       (alerte « selfie_missing ») jusqu'à ce qu'un admin clique « Verser » ou « Refuser ».
--  3. admin_cancel_female_verification : « Annuler la vérification ». La case repasse à faux :
--     elle disparaît de la galerie, appels et gains bloqués. Sa demande (s'il y en a une) passe à
--     « refusée » sans motif visible : elle voit « Ta vérification a été refusée. » et peut envoyer
--     un nouveau selfie. Refusé si elle est en appel (sinon le blocage des gains casserait l'appel).
--     Le bonus de bienvenue n'est pas touché (un bonus versé n'est jamais repris).
--
-- Réservé au rôle « admin » (vérifié par le serveur), motif obligatoire, journal admin :
-- actions 'manual_verification' et 'manual_verification_cancel' (admin, date, motif, selfie).
-- Le bonus de bienvenue suit le chemin habituel : déclencheur trg_welcome_bonus_on_verified
-- (place sur les places restantes, doublon d'appareil), contrôle du numéro au retrait.
-- Aucune fonction de facturation, de prix, de cadeau ou de retrait n'est modifiée.
-- Script ré-exécutable.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_def TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'updated_at'),
        ('profiles', 'first_name'),
        ('profile_verifications', 'user_id'), ('profile_verifications', 'status'),
        ('profile_verifications', 'selfie_path'), ('profile_verifications', 'rejection_reason'),
        ('profile_verifications', 'submitted_at'), ('profile_verifications', 'reviewed_at'),
        ('profile_verifications', 'reviewed_by'), ('profile_verifications', 'decision_mode'),
        ('profile_verifications', 'auto_result'),
        ('welcome_bonuses', 'user_id'), ('welcome_bonuses', 'status'), ('welcome_bonuses', 'reason'),
        ('welcome_bonuses', 'last_error'), ('welcome_bonuses', 'face_indexed'), ('welcome_bonuses', 'tokens'),
        ('welcome_bonuses', 'granted_at'), ('welcome_bonuses', 'decided_at'), ('welcome_bonuses', 'updated_at'),
        ('admin_logs', 'action'), ('admin_logs', 'target_user_id'), ('admin_logs', 'admin_label'),
        ('admin_logs', 'reason'), ('admin_logs', 'details'), ('admin_logs', 'created_at'),
        ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'), ('call_sessions', 'status'),
        ('call_sessions', 'call_type'), ('call_sessions', 'created_at'), ('call_sessions', 'started_at')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_admin()', 'public._is_full_admin()', 'public._account_label(uuid)',
                      'public._admin_log(text,uuid,text,jsonb)', 'public.has_profile_photo(uuid)',
                      'public.protect_profile_verification_flag()', 'public._welcome_bonus_on_verified()',
                      'public.welcome_bonus_begin_check(uuid)', 'public._config_numeric(text)',
                      'public._call_timing_seconds(text,integer)', 'public._call_paid_seconds(uuid,text)',
                      'public.enforce_call_verification()', 'public.can_view_unverified_profile(uuid)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Déclencheurs dont dépend la vérification manuelle (présents et actifs)
    SELECT string_agg(t.name, ', ') INTO v_missing
    FROM (VALUES
        ('trg_protect_profile_verification_flag', 'public.profiles'),
        ('trg_welcome_bonus_on_verified', 'public.profiles'),
        ('trg_block_unverified_female_earnings', 'public.profiles'),
        ('trg_enforce_call_verification', 'public.call_sessions'),
        ('trg_profile_verification_decision_fields', 'public.profile_verifications')
    ) AS t(name, tbl)
    WHERE NOT EXISTS (
        SELECT 1 FROM pg_trigger g
        WHERE g.tgname = t.name AND g.tgrelid = t.tbl::regclass AND g.tgenabled <> 'D'
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : déclencheurs absents ou désactivés (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- La case « vérifiée » ne se change qu'avec le verrou interne karea.internal_verification
    v_def := pg_get_functiondef('public.protect_profile_verification_flag()'::regprocedure);
    IF position('karea.internal_verification' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : protect_profile_verification_flag n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Bonus : réservation à la vérification (places restantes, doublon d'appareil)
    v_def := pg_get_functiondef('public._welcome_bonus_on_verified()'::regprocedure);
    IF position('_welcome_bonus_take_place' IN v_def) = 0 OR position('_welcome_bonus_device_duplicate' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : _welcome_bonus_on_verified n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Bonus : sans selfie validé, le contrôle Face++ s'arrête sur « selfie_missing » (jamais de versement)
    v_def := pg_get_functiondef('public.welcome_bonus_begin_check(uuid)'::regprocedure);
    IF position('selfie_missing' IN v_def) = 0 OR position('status = ''verified''' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : welcome_bonus_begin_check n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Masquage des femmes non vérifiées et verrou des appels (remis le 2026-12-26)
    IF NOT EXISTS (SELECT 1 FROM pg_policies
                   WHERE schemaname = 'public' AND tablename = 'profiles'
                     AND policyname = 'Profils : femmes non vérifiées masquées'
                     AND permissive = 'RESTRICTIVE') THEN
        RAISE EXCEPTION 'Arrêt : la règle « Profils : femmes non vérifiées masquées » est absente. Rien n''a été modifié.';
    END IF;
    IF NOT COALESCE((SELECT p.prosecdef FROM pg_proc p
                     WHERE p.oid = 'public.enforce_call_verification()'::regprocedure), false) THEN
        RAISE EXCEPTION 'Arrêt : enforce_call_verification n''est plus SECURITY DEFINER. Rien n''a été modifié.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. OUTIL INTERNE : la femme est-elle en appel en ce moment ?
--    Mêmes règles que _call_cleanup_stale (G3) : un appel qui sonne encore (Hasard : 15 s, appel
--    direct : call_token_ringing_seconds), ou un appel en cours que quelqu'un paie encore (minutes
--    payées + call_absence_seconds). Un ancien appel abandonné ne compte pas.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._female_in_active_call(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.call_sessions s
        WHERE (s.caller_id = p_user_id OR s.receiver_id = p_user_id)
          AND (
              (s.status IN ('initiated', 'ringing')
               AND s.created_at >= NOW() - make_interval(secs => CASE
                       WHEN s.call_type = 'random' THEN 15
                       ELSE public._call_timing_seconds('call_token_ringing_seconds', 90) END))
              OR (s.status = 'in_progress'
                  AND ((s.started_at IS NULL AND s.created_at >= NOW() - INTERVAL '5 minutes')
                       OR (s.started_at IS NOT NULL
                           AND s.started_at + make_interval(secs => public._call_paid_seconds(s.id, s.call_type)
                                   + public._call_timing_seconds('call_absence_seconds', 45)) >= NOW())))
          )
    );
$$;

REVOKE ALL ON FUNCTION public._female_in_active_call(UUID) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. LECTURE POUR LA FICHE ADMIN
--    method (seulement si elle est vérifiée) :
--      'manual'       vérifiée par le bouton « Vérifier manuellement »
--      'face'         selfie validé automatiquement (Face++)
--      'admin_selfie' selfie validé par un admin dans Admin › Vérifications
--      'other'        vérifiée avant ces outils
--    selfie : 'none' | 'pending' | 'verified' | 'rejected'
--    face_list_checkable : un selfie validé existe, le contrôle Face++ du bonus peut se faire
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_verification_state(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_bonus public.welcome_bonuses;
    v_last_manual public.admin_logs;
    v_last_event TEXT;
    v_method TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = p_user_id;
    SELECT * INTO v_bonus FROM public.welcome_bonuses WHERE user_id = p_user_id;

    SELECT * INTO v_last_manual
    FROM public.admin_logs l
    WHERE l.target_user_id = p_user_id
      AND l.action IN ('manual_verification', 'manual_verification_cancel')
    ORDER BY l.created_at DESC
    LIMIT 1;

    SELECT l.action INTO v_last_event
    FROM public.admin_logs l
    WHERE l.target_user_id = p_user_id
      AND l.action IN ('manual_verification', 'manual_verification_cancel', 'approve_verification',
                       'reject_verification', 'auto_verification', 'verification_reset')
    ORDER BY l.created_at DESC
    LIMIT 1;

    v_method := CASE
        WHEN v_profile.is_verified IS NOT TRUE THEN NULL
        WHEN v_last_event = 'manual_verification' THEN 'manual'
        WHEN v_row.status = 'verified' AND v_row.decision_mode = 'auto' THEN 'face'
        WHEN v_row.status = 'verified' AND v_row.decision_mode = 'manual' THEN 'admin_selfie'
        ELSE 'other'
    END;

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'is_verified', COALESCE(v_profile.is_verified, false),
        'has_profile_photo', public.has_profile_photo(p_user_id),
        'can_edit', public._is_full_admin(),
        'method', v_method,
        'selfie', COALESCE(v_row.status, 'none'),
        'selfie_auto_result', v_row.auto_result,
        'submitted_at', v_row.submitted_at,
        'reviewed_at', v_row.reviewed_at,
        'face_list_checkable', COALESCE(v_row.status = 'verified', false),
        'in_call', public._female_in_active_call(p_user_id),
        'last_manual', CASE WHEN v_last_manual.id IS NULL THEN NULL ELSE jsonb_build_object(
            'action', v_last_manual.action,
            'at', v_last_manual.created_at,
            'admin_label', v_last_manual.admin_label,
            'reason', v_last_manual.reason,
            'selfie', v_last_manual.details->>'selfie') END,
        'welcome_bonus', CASE WHEN v_bonus.user_id IS NULL THEN NULL ELSE jsonb_build_object(
            'status', v_bonus.status,
            'reason', v_bonus.reason,
            'last_error', v_bonus.last_error,
            'face_indexed', v_bonus.face_indexed,
            'tokens', v_bonus.tokens,
            'granted_at', v_bonus.granted_at,
            'decided_at', v_bonus.decided_at) END,
        'welcome_bonus_remaining', public._config_numeric('welcome_bonus_remaining')
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. « VÉRIFIER MANUELLEMENT »
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_REASON_REQUIRED, KAREA_USER_NOT_FOUND, KAREA_WOMEN_ONLY,
--              KAREA_ALREADY_VERIFIED
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_verify_female_manually(p_user_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_selfie TEXT;
    v_bonus public.welcome_bonuses;
    v_prev_flag TEXT := current_setting('karea.internal_verification', true);
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF v_profile.is_verified IS TRUE THEN
        RAISE EXCEPTION 'KAREA_ALREADY_VERIFIED';
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = p_user_id FOR UPDATE;
    v_selfie := COALESCE(v_row.status, 'none');

    -- Selfie présent : sa demande devient « vérifiée », décision manuelle (le selfie servira au bonus)
    IF v_row.user_id IS NOT NULL THEN
        UPDATE public.profile_verifications
        SET status = 'verified',
            rejection_reason = NULL,
            reviewed_at = NOW(),
            reviewed_by = auth.uid(),
            decision_mode = 'manual',
            auto_result = CASE WHEN auto_result = 'running' THEN NULL ELSE auto_result END
        WHERE user_id = p_user_id;
    END IF;

    -- Même verrou interne que la validation d'un selfie : badge, galerie, appels, gains.
    -- Le déclencheur trg_welcome_bonus_on_verified réserve le bonus comme d'habitude.
    PERFORM set_config('karea.internal_verification', 'true', true);
    UPDATE public.profiles
    SET is_verified = TRUE, updated_at = NOW()
    WHERE id = p_user_id AND gender = 'female';
    PERFORM set_config('karea.internal_verification', COALESCE(v_prev_flag, ''), true);

    -- Pas de selfie : la liste privée Face++ ne peut pas être vérifiée. Le bonus reste en attente
    -- (jamais versé tout seul) avec l'alerte « selfie_missing » ; l'admin décide (Verser / Refuser).
    SELECT * INTO v_bonus FROM public.welcome_bonuses WHERE user_id = p_user_id;
    IF v_row.user_id IS NULL AND v_bonus.status = 'pending' THEN
        UPDATE public.welcome_bonuses
        SET last_error = 'selfie_missing', updated_at = NOW()
        WHERE user_id = p_user_id
        RETURNING * INTO v_bonus;
    END IF;

    PERFORM public._admin_log('manual_verification', p_user_id, left(v_reason, 500),
        jsonb_strip_nulls(jsonb_build_object(
            'mode', 'manual',
            'selfie', v_selfie,
            'face_list', CASE WHEN v_row.user_id IS NULL THEN 'not_checkable' ELSE 'selfie_kept' END,
            'welcome_bonus', v_bonus.status,
            'welcome_bonus_reason', v_bonus.reason)));

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'is_verified', true,
        'selfie', v_selfie,
        'welcome_bonus', v_bonus.status
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. « ANNULER LA VÉRIFICATION »
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_REASON_REQUIRED, KAREA_USER_NOT_FOUND, KAREA_WOMEN_ONLY,
--              KAREA_NOT_VERIFIED, KAREA_IN_CALL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_cancel_female_verification(p_user_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_selfie TEXT;
    v_bonus public.welcome_bonuses;
    v_prev_flag TEXT := current_setting('karea.internal_verification', true);
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL OR char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF v_profile.is_verified IS NOT TRUE THEN
        RAISE EXCEPTION 'KAREA_NOT_VERIFIED';
    END IF;
    -- En plein appel, le blocage des gains d'une femme non vérifiée casserait l'appel : on attend la fin
    IF public._female_in_active_call(p_user_id) THEN
        RAISE EXCEPTION 'KAREA_IN_CALL';
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = p_user_id FOR UPDATE;
    v_selfie := COALESCE(v_row.status, 'none');

    -- Sa demande passe à « refusée » sans motif visible (le motif de l'admin reste dans le journal) :
    -- elle voit « Ta vérification a été refusée. » et peut envoyer un nouveau selfie.
    IF v_row.user_id IS NOT NULL THEN
        UPDATE public.profile_verifications
        SET status = 'rejected',
            rejection_reason = NULL,
            reviewed_at = NOW(),
            reviewed_by = auth.uid(),
            decision_mode = 'manual'
        WHERE user_id = p_user_id;
    END IF;

    PERFORM set_config('karea.internal_verification', 'true', true);
    UPDATE public.profiles
    SET is_verified = FALSE, updated_at = NOW()
    WHERE id = p_user_id AND gender = 'female';
    PERFORM set_config('karea.internal_verification', COALESCE(v_prev_flag, ''), true);

    -- Le bonus de bienvenue n'est pas touché (versé : jamais repris ; en attente : ne peut pas être
    -- versé tant qu'elle n'est pas vérifiée)
    SELECT * INTO v_bonus FROM public.welcome_bonuses WHERE user_id = p_user_id;

    PERFORM public._admin_log('manual_verification_cancel', p_user_id, left(v_reason, 500),
        jsonb_strip_nulls(jsonb_build_object(
            'selfie', v_selfie,
            'welcome_bonus', v_bonus.status)));

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'is_verified', false,
        'selfie', v_selfie,
        'welcome_bonus', v_bonus.status
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_verification_state(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_verify_female_manually(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_cancel_female_verification(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_verification_state(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_female_manually(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_cancel_female_verification(UUID, TEXT) TO authenticated;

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
            AND count(*) = 3
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.admin_get_verification_state(uuid)'),
                     to_regprocedure('public.admin_verify_female_manually(uuid,text)'),
                     to_regprocedure('public.admin_cancel_female_verification(uuid,text)')))
      AS fonctions_admin_installees,
    COALESCE((SELECT position('_is_full_admin()' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.admin_verify_female_manually(uuid,text)')), false)
      AND COALESCE((SELECT position('_is_full_admin()' IN p.prosrc) > 0
                    FROM pg_proc p WHERE p.oid = to_regprocedure('public.admin_cancel_female_verification(uuid,text)')), false)
      AS role_admin_verifie_par_le_serveur,
    COALESCE((SELECT p.prosecdef
                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
              FROM pg_proc p WHERE p.oid = to_regprocedure('public._female_in_active_call(uuid)')), false)
      AS outil_appel_en_cours_ferme,
    EXISTS (SELECT 1 FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'profiles'
              AND policyname = 'Profils : femmes non vérifiées masquées'
              AND permissive = 'RESTRICTIVE')
      AS femmes_non_verifiees_masquees,
    COALESCE((SELECT p.prosecdef FROM pg_proc p
              WHERE p.oid = to_regprocedure('public.enforce_call_verification()')), false)
      AND EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'trg_enforce_call_verification'
                    AND tgrelid = 'public.call_sessions'::regclass AND tgenabled <> 'D')
      AS verrou_des_appels_garde,
    EXISTS (SELECT 1 FROM pg_trigger
            WHERE tgname = 'trg_welcome_bonus_on_verified'
              AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D')
      AS bonus_de_bienvenue_branche;
