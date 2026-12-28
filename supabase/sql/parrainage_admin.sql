-- ==============================================================================
-- KAREA - PARRAINAGE DANS L'ADMIN (fiche d'une femme, liste des Finances, code oublié)
-- Fichier : supabase/sql/parrainage_admin.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois, APRÈS parrainage_femmes.sql.
--
-- Ce que fait ce script : il AJOUTE 4 fonctions pour l'Admin et 4 outils internes. Aucune table n'est
-- modifiée, aucune fonction existante n'est réécrite, aucun réglage n'est changé : le pourcentage
-- (referral_bonus_percent), la durée (referral_bonus_days) et la facturation restent exactement comme avant.
--
--  1. admin_get_user_referrals(femme) : fiche admin, section « Parrainage » : son code, sa marraine,
--     ses filleules (date de vérification, jours restants, crédits de bonus générés), le total de ses
--     bonus de parrainage. Lecture : rôle 'admin' (is_admin, comme tout l'Admin).
--  2. admin_list_referrals(recherche, statut, nombre, décalage) : Admin › Finances, liste « Parrainages »
--     (marraine, filleule, date, statut, crédits versés), recherche par prénom ou par code.
--     Lecture : rôle 'admin' (is_admin, comme tout l'Admin).
--  3. admin_preview_referral_code(femme, code) : bouton « Vérifier » avant de rattacher : nom de la
--     marraine trouvée, ou la raison du refus. N'écrit rien. Rôle 'admin' seulement.
--  4. admin_attach_referral(femme, code, motif) : « Rattacher un code oublié ». Rôle 'admin' seulement,
--     motif obligatoire (3 caractères au moins), écrit dans le journal admin (action « referral_attach »).
--
-- Règles du rattachement (vérifiées par le serveur, à chaque fois) :
--   - la filleule est une femme, sans marraine, dont le profil a été créé il y a 7 jours au plus
--     (les 7 jours sont écrits une seule fois : _referral_admin_attach_window) ;
--   - le code appartient à une femme vérifiée et non bannie : même règle qu'à l'inscription
--     (_invite_code_owner, inchangée) ; jamais son propre code ;
--   - jamais la marraine de sa propre marraine.
-- Jours de bonus : comme si elle avait tapé le code à l'inscription.
--   - Déjà vérifiée : ils partent de sa VRAIE date de vérification (décision de sa demande de
--     vérification, ou vérification manuelle sans selfie écrite dans le journal admin). Date introuvable :
--     refus (KAREA_VERIFICATION_DATE_UNKNOWN), aucune date n'est devinée.
--   - Pas encore vérifiée : ils partiront de sa vérification (déclencheur habituel trg_referral_mark_verified).
-- Rien de rétroactif : aucun crédit ne bouge au rattachement ; le bonus ne porte que sur ses gains
-- suivants (déclencheur habituel trg_referral_bonus_on_earning, qui ne regarde que les nouveaux gains).
--
-- Statuts affichés : « pending » (filleule pas encore vérifiée), « active » (dans la durée du bonus),
-- « ended » (durée passée). La durée est lue dans le réglage referral_bonus_days, jamais écrite ici.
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
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'account_status'),
        ('profiles', 'first_name'), ('profiles', 'created_at'),
        ('referral_codes', 'user_id'), ('referral_codes', 'code'),
        ('referrals', 'referee_id'), ('referrals', 'referrer_id'), ('referrals', 'code'), ('referrals', 'created_at'),
        ('referrals', 'verified_at'), ('referrals', 'bonus_accrued'), ('referrals', 'bonus_credited'),
        ('referrals', 'updated_at'),
        ('referral_bonuses', 'referrer_id'), ('referral_bonuses', 'referee_id'), ('referral_bonuses', 'credited_tokens'),
        ('referral_bonuses', 'created_at'),
        ('profile_verifications', 'user_id'), ('profile_verifications', 'status'), ('profile_verifications', 'reviewed_at'),
        ('admin_logs', 'action'), ('admin_logs', 'target_user_id'), ('admin_logs', 'admin_label'),
        ('admin_logs', 'reason'), ('admin_logs', 'details'), ('admin_logs', 'created_at')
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
                      'public._referral_bonus_days()', 'public._referral_bonus_percent()',
                      'public._referral_mark_verified()', 'public._referral_bonus_on_earning()']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié : exécute d''abord parrainage_femmes.sql.', v_missing;
    END IF;

    -- Déclencheurs du parrainage (présents et actifs) : le rattachement s'appuie sur eux
    SELECT string_agg(t.name, ', ') INTO v_missing
    FROM (VALUES
        ('trg_referral_attach_on_signup', 'public.profiles'),
        ('trg_referral_mark_verified', 'public.profiles'),
        ('trg_referral_bonus_on_earning', 'public.transactions')
    ) AS t(name, tbl)
    WHERE NOT EXISTS (
        SELECT 1 FROM pg_trigger g
        WHERE g.tgname = t.name AND g.tgrelid = t.tbl::regclass AND g.tgenabled <> 'D'
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : déclencheurs absents ou désactivés (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Une seule marraine par filleule : clé primaire sur referrals.referee_id
    IF NOT EXISTS (
        SELECT 1 FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
        WHERE i.indrelid = 'public.referrals'::regclass AND i.indisprimary AND i.indnkeyatts = 1
          AND a.attname = 'referee_id'
    ) THEN
        RAISE EXCEPTION 'Arrêt : referrals n''a plus sa clé primaire sur referee_id. Rien n''a été modifié.';
    END IF;

    -- Même règle qu'à l'inscription : code d'une femme vérifiée et non bannie
    v_def := pg_get_functiondef('public._invite_code_owner(text)'::regprocedure);
    IF position('is_verified' IN v_def) = 0 OR position('banned' IN v_def) = 0
       OR position('female' IN v_def) = 0 OR position('_normalize_invite_code' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : _invite_code_owner n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- La date de vérification d'un parrainage n'est notée qu'une fois (jamais écrasée ensuite)
    v_def := pg_get_functiondef('public._referral_mark_verified()'::regprocedure);
    IF position('verified_at IS NULL' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : _referral_mark_verified n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    -- Le bonus ne compte que dans la durée, à partir de la date de vérification du parrainage
    v_def := pg_get_functiondef('public._referral_bonus_on_earning()'::regprocedure);
    IF position('verified_at' IN v_def) = 0 OR position('_referral_bonus_days' IN v_def) = 0 THEN
        RAISE EXCEPTION 'Arrêt : _referral_bonus_on_earning n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. OUTILS INTERNES (fermés aux membres)
-- ------------------------------------------------------------------------------
-- Délai pour rattacher un code oublié, après la création du profil (écrit ici une seule fois)
CREATE OR REPLACE FUNCTION public._referral_admin_attach_window()
RETURNS INTERVAL
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT INTERVAL '7 days';
$$;

-- Vraie date de la vérification en cours d'une femme vérifiée (NULL si elle n'est pas vérifiée ou si
-- aucune trace n'existe). Toutes les vérifications écrivent reviewed_at sur sa demande (Face++, selfie
-- validé par un admin, vérification manuelle avec selfie) ; une vérification manuelle sans selfie n'est
-- écrite que dans le journal admin. On prend la plus récente : c'est celle qui l'a rendue vérifiée.
CREATE OR REPLACE FUNCTION public._referral_real_verified_at(p_user_id UUID)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN COALESCE(p.is_verified, FALSE) THEN
        GREATEST(
            (SELECT max(v.reviewed_at) FROM public.profile_verifications v
             WHERE v.user_id = p.id AND v.status = 'verified' AND v.reviewed_at <= NOW()),
            (SELECT max(l.created_at) FROM public.admin_logs l
             WHERE l.target_user_id = p.id AND l.action = 'manual_verification' AND l.created_at <= NOW()))
    END
    FROM public.profiles p
    WHERE p.id = p_user_id;
$$;

-- Statut d'un parrainage : en attente de vérification, actif (jours restants), terminé
CREATE OR REPLACE FUNCTION public._admin_referral_state(p_verified_at TIMESTAMPTZ, p_days INTEGER)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_verified_at IS NULL THEN
            jsonb_build_object('status', 'pending', 'ends_at', NULL, 'days_left', NULL)
        WHEN NOW() < p_verified_at + make_interval(days => GREATEST(COALESCE(p_days, 0), 0)) THEN
            jsonb_build_object('status', 'active',
                'ends_at', p_verified_at + make_interval(days => p_days),
                'days_left', ceil(EXTRACT(EPOCH FROM (p_verified_at + make_interval(days => p_days) - NOW())) / 86400)::INTEGER)
        ELSE
            jsonb_build_object('status', 'ended',
                'ends_at', p_verified_at + make_interval(days => GREATEST(COALESCE(p_days, 0), 0)),
                'days_left', 0)
    END;
$$;

-- Toutes les règles du rattachement (sans rien écrire). Renvoie l'erreur (ou NULL), la marraine trouvée,
-- le code et la date de vérification qui sera gardée.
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
-- 2. FICHE D'UNE FEMME : SECTION « PARRAINAGE »
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_USER_NOT_FOUND, KAREA_WOMEN_ONLY
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_user_referrals(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_days INTEGER := public._referral_bonus_days();
    v_window INTERVAL := public._referral_admin_attach_window();
    v_ref public.referrals;
    v_referrer public.profiles;
    v_log public.admin_logs;
    v_referrer_json JSONB;
    v_too_late BOOLEAN;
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

    -- Sa marraine
    SELECT * INTO v_ref FROM public.referrals WHERE referee_id = p_user_id;
    IF v_ref.referee_id IS NOT NULL THEN
        SELECT * INTO v_referrer FROM public.profiles WHERE id = v_ref.referrer_id;
        SELECT * INTO v_log FROM public.admin_logs
        WHERE action = 'referral_attach' AND target_user_id = p_user_id
        ORDER BY created_at DESC LIMIT 1;
        v_referrer_json := jsonb_build_object(
            'referrer_id', v_ref.referrer_id,
            'name', v_referrer.first_name,
            'code', v_ref.code,
            'created_at', v_ref.created_at,
            'verified_at', v_ref.verified_at,
            'bonus_credited', v_ref.bonus_credited,
            -- Marraine bannie, plus vérifiée ou plus une femme : le serveur ne lui verse plus rien
            'referrer_suspended', NOT (v_referrer.gender IS NOT DISTINCT FROM 'female'
                                       AND COALESCE(v_referrer.is_verified, FALSE)
                                       AND v_referrer.account_status IS DISTINCT FROM 'banned'),
            'attached_by_admin', CASE WHEN v_log.action IS NULL THEN NULL ELSE jsonb_build_object(
                'at', v_log.created_at, 'admin_label', v_log.admin_label, 'reason', v_log.reason) END
        ) || public._admin_referral_state(v_ref.verified_at, v_days);
    END IF;

    v_too_late := v_profile.created_at IS NULL OR v_profile.created_at < NOW() - v_window;

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'percent', public._referral_bonus_percent(),
        'bonus_days', v_days,
        'code', (SELECT code FROM public.referral_codes WHERE user_id = p_user_id),
        'signed_up_at', v_profile.created_at,
        'referrer', v_referrer_json,
        'referees', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                    'referee_id', r.referee_id,
                    'name', p.first_name,
                    'created_at', r.created_at,
                    'verified_at', r.verified_at,
                    'bonus_credited', r.bonus_credited,
                    'attached_by_admin', EXISTS (SELECT 1 FROM public.admin_logs l
                                                 WHERE l.action = 'referral_attach' AND l.target_user_id = r.referee_id)
                ) || public._admin_referral_state(r.verified_at, v_days)
                ORDER BY r.created_at DESC, r.referee_id)
            FROM public.referrals r
            LEFT JOIN public.profiles p ON p.id = r.referee_id
            WHERE r.referrer_id = p_user_id), '[]'::JSONB),
        -- Tous les bonus reçus comme marraine (historique gardé même si une filleule a supprimé son compte)
        'total_bonus', (SELECT COALESCE(sum(credited_tokens), 0) FROM public.referral_bonuses WHERE referrer_id = p_user_id),
        'attach', jsonb_build_object(
            'can_edit', public._is_full_admin(),
            'allowed', v_ref.referee_id IS NULL AND NOT v_too_late,
            'reason', CASE WHEN v_ref.referee_id IS NOT NULL THEN 'has_referrer'
                           WHEN v_too_late THEN 'too_late' END,
            'deadline', v_profile.created_at + v_window,
            'window_days', (EXTRACT(EPOCH FROM v_window) / 86400)::INTEGER
        )
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. ADMIN › FINANCES : LISTE « PARRAINAGES »
--    Statut : 'all' (défaut), 'pending', 'active', 'ended'. Recherche : prénom de la marraine ou de la
--    filleule, ou code d'invitation. 50 lignes par défaut (100 au plus), les plus récentes d'abord.
--    Erreurs : KAREA_ADMIN_ONLY
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_referrals(
    p_search TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'all',
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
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
    v_status TEXT := CASE WHEN p_status IN ('pending', 'active', 'ended') THEN p_status ELSE 'all' END;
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

    WITH base AS (
        SELECT r.referee_id, r.referrer_id, r.code, r.created_at, r.verified_at, r.bonus_credited,
               fe.first_name AS referee_name, ma.first_name AS referrer_name,
               NOT (ma.gender IS NOT DISTINCT FROM 'female' AND COALESCE(ma.is_verified, FALSE)
                    AND ma.account_status IS DISTINCT FROM 'banned') AS referrer_suspended,
               public._admin_referral_state(r.verified_at, v_days) AS state
        FROM public.referrals r
        LEFT JOIN public.profiles fe ON fe.id = r.referee_id
        LEFT JOIN public.profiles ma ON ma.id = r.referrer_id
        WHERE v_search = ''
           OR fe.first_name ILIKE v_like
           OR ma.first_name ILIKE v_like
           OR (char_length(v_code) >= 3 AND r.code LIKE '%' || v_code || '%')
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
        'status', v_status,
        'limit', v_limit,
        'offset', v_offset,
        'total', (SELECT count(*) FROM filtered),
        'counts', jsonb_build_object(
            'all', (SELECT count(*) FROM base),
            'pending', (SELECT count(*) FROM base WHERE state->>'status' = 'pending'),
            'active', (SELECT count(*) FROM base WHERE state->>'status' = 'active'),
            'ended', (SELECT count(*) FROM base WHERE state->>'status' = 'ended')),
        'rows', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                    'referee_id', pg.referee_id,
                    'referee_name', pg.referee_name,
                    'referrer_id', pg.referrer_id,
                    'referrer_name', pg.referrer_name,
                    'code', pg.code,
                    'created_at', pg.created_at,
                    'verified_at', pg.verified_at,
                    'bonus_credited', pg.bonus_credited,
                    'referrer_suspended', pg.referrer_suspended,
                    'attached_by_admin', EXISTS (SELECT 1 FROM public.admin_logs l
                                                 WHERE l.action = 'referral_attach' AND l.target_user_id = pg.referee_id)
                ) || pg.state
                ORDER BY pg.created_at DESC, pg.referee_id)
            FROM page pg), '[]'::JSONB)
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. « VÉRIFIER » LE CODE AVANT DE RATTACHER (n'écrit rien)
--    Erreur levée : KAREA_ADMIN_ONLY. Les refus des règles sont renvoyés dans « error ».
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_preview_referral_code(p_user_id UUID, p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_check JSONB;
    v_referrer public.profiles;
    v_days INTEGER := public._referral_bonus_days();
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    v_check := public._admin_referral_attach_check(p_user_id, p_code);
    IF v_check->>'referrer_id' IS NOT NULL THEN
        SELECT * INTO v_referrer FROM public.profiles WHERE id = (v_check->>'referrer_id')::UUID;
    END IF;

    RETURN jsonb_build_object(
        'ok', v_check->>'error' IS NULL,
        'error', v_check->'error',
        'code', v_check->'code',
        'referrer', CASE WHEN v_referrer.id IS NULL THEN NULL
                         ELSE jsonb_build_object('id', v_referrer.id, 'name', v_referrer.first_name) END,
        'is_verified', v_check->'is_verified',
        'verified_at', v_check->'verified_at',
        'bonus_days', v_days
    ) || CASE WHEN v_check->>'error' IS NULL
              THEN public._admin_referral_state((v_check->>'verified_at')::TIMESTAMPTZ, v_days)
              ELSE '{}'::JSONB END;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. « RATTACHER UN CODE OUBLIÉ »
--    Erreurs : KAREA_ADMIN_ONLY, KAREA_REASON_REQUIRED, KAREA_USER_NOT_FOUND, KAREA_WOMEN_ONLY,
--              KAREA_REFERRAL_EXISTS, KAREA_REFERRAL_TOO_LATE, KAREA_INVITE_CODE_UNKNOWN,
--              KAREA_REFERRAL_SELF, KAREA_INVITE_CODE_INELIGIBLE, KAREA_REFERRAL_CYCLE,
--              KAREA_VERIFICATION_DATE_UNKNOWN
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_attach_referral(p_user_id UUID, p_code TEXT, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_check JSONB;
    v_referrer UUID;
    v_verified_at TIMESTAMPTZ;
    v_done UUID;
    v_days INTEGER := public._referral_bonus_days();
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF char_length(v_reason) < 3 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    -- Un seul rattachement à la fois pour cette femme
    PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;

    v_check := public._admin_referral_attach_check(p_user_id, p_code);
    IF v_check->>'error' IS NOT NULL THEN
        RAISE EXCEPTION '%', v_check->>'error';
    END IF;
    v_referrer := (v_check->>'referrer_id')::UUID;
    v_verified_at := (v_check->>'verified_at')::TIMESTAMPTZ;

    -- Comme à l'inscription : une seule ligne, rien d'autre (aucun crédit ne bouge)
    INSERT INTO public.referrals (referee_id, referrer_id, code, verified_at)
    VALUES (p_user_id, v_referrer, v_check->>'code', v_verified_at)
    ON CONFLICT (referee_id) DO NOTHING
    RETURNING referee_id INTO v_done;
    IF v_done IS NULL THEN
        RAISE EXCEPTION 'KAREA_REFERRAL_EXISTS';
    END IF;

    PERFORM public._admin_log('referral_attach', p_user_id, left(v_reason, 500),
        jsonb_build_object(
            'referrer_id', v_referrer,
            'code', v_check->>'code',
            'verified_at', v_verified_at,
            'bonus_percent', public._referral_bonus_percent(),
            'bonus_days', v_days));

    RETURN jsonb_build_object(
        'referee_id', p_user_id,
        'referrer_id', v_referrer,
        'code', v_check->>'code',
        'verified_at', v_verified_at
    ) || public._admin_referral_state(v_verified_at, v_days);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._referral_admin_attach_window() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._referral_real_verified_at(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._admin_referral_state(TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._admin_referral_attach_check(UUID, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_get_user_referrals(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_referrals(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_preview_referral_code(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_attach_referral(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_referrals(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_referrals(TEXT, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_preview_referral_code(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_attach_referral(UUID, TEXT, TEXT) TO authenticated;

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
     WHERE p.oid IN (to_regprocedure('public.admin_get_user_referrals(uuid)'),
                     to_regprocedure('public.admin_list_referrals(text,text,integer,integer)'),
                     to_regprocedure('public.admin_preview_referral_code(uuid,text)'),
                     to_regprocedure('public.admin_attach_referral(uuid,text,text)')))
      AS fonctions_admin_installees,
    (SELECT bool_and(p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
            AND count(*) = 4
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public._referral_admin_attach_window()'),
                     to_regprocedure('public._referral_real_verified_at(uuid)'),
                     to_regprocedure('public._admin_referral_state(timestamp with time zone,integer)'),
                     to_regprocedure('public._admin_referral_attach_check(uuid,text)')))
      AS outils_internes_fermes,
    (SELECT bool_and(position('public.is_admin()' IN p.prosrc) > 0) AND count(*) = 2
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.admin_get_user_referrals(uuid)'),
                     to_regprocedure('public.admin_list_referrals(text,text,integer,integer)')))
      AS lecture_reservee_aux_admins,
    (SELECT bool_and(position('public._is_full_admin()' IN p.prosrc) > 0) AND count(*) = 2
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.admin_preview_referral_code(uuid,text)'),
                     to_regprocedure('public.admin_attach_referral(uuid,text,text)')))
      AS rattachement_reserve_au_role_admin,
    COALESCE((SELECT position('KAREA_REASON_REQUIRED' IN p.prosrc) > 0
                     AND position('_admin_log(''referral_attach''' IN p.prosrc) > 0
                     AND position('_admin_referral_attach_check' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.admin_attach_referral(uuid,text,text)')), false)
      AS motif_et_journal_obligatoires,
    COALESCE((SELECT position('_invite_code_owner' IN p.prosrc) > 0
                     AND position('KAREA_REFERRAL_SELF' IN p.prosrc) > 0
                     AND position('KAREA_REFERRAL_CYCLE' IN p.prosrc) > 0
                     AND position('_referral_admin_attach_window' IN p.prosrc) > 0
                     AND position('_referral_real_verified_at' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public._admin_referral_attach_check(uuid,text)')), false)
      AS regles_du_rattachement_en_place,
    (SELECT public._referral_admin_attach_window() = INTERVAL '7 days')
      AS delai_de_7_jours,
    (SELECT count(*) = 3 FROM pg_trigger g
     WHERE g.tgenabled <> 'D'
       AND ((g.tgname IN ('trg_referral_attach_on_signup', 'trg_referral_mark_verified') AND g.tgrelid = 'public.profiles'::regclass)
            OR (g.tgname = 'trg_referral_bonus_on_earning' AND g.tgrelid = 'public.transactions'::regclass)))
      AS declencheurs_du_parrainage_actifs;
