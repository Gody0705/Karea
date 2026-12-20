-- ==============================================================================
-- KAREA - ADMIN : NIVEAU MANUEL ET BADGE « CHOISIE PAR KAREA »
-- Fichier : supabase/sql/niveau_manuel_et_choix_karea.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Niveau manuel : l'admin fixe le niveau d'une femme (un des niveaux de « female_levels »),
--     avec une date de fin facultative (incluse, heure de Kinshasa). Pendant cette période, son
--     niveau ne descend pas en dessous du niveau fixé. Après, le calcul normal reprend : elle
--     retrouve directement le niveau que donnent ses gains (comme si le niveau manuel n'avait pas
--     existé), et son prix redescend si besoin (même règle que d'habitude).
--     Table « female_level_overrides ». Dans « _refresh_female_level », UNE seule ligne est ajoutée
--     (le plancher), tout le reste du calcul est gardé tel quel.
--  2. Badge « Choisie par Karea » : colonne « profiles.is_karea_pick ». Seul le serveur peut la
--     changer (une femme ne peut pas se l'ajouter elle-même). Ce n'est pas une note : il ne touche
--     ni à « call_ratings » ni à la moyenne.
--  3. Chaque changement passe par une fonction réservée au rôle « admin » (pas « moderateur »),
--     avec un motif obligatoire, et est écrit dans le journal admin (date, motif, avant / après).
--
-- Les notes des hommes ne sont pas touchées : elles restent non modifiables (déclencheur
-- « trg_protect_call_rating » de notation_femmes.sql).
-- Aucune fonction de facturation, de prix, de cadeau ou de retrait n'est modifiée.
-- Script ré-exécutable.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_def TEXT;
    c_line CONSTANT TEXT := 'v_level := GREATEST(public._female_level_for(GREATEST(v_this, v_last)), v_prev_final - 1, 0);';
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'updated_at'),
        ('female_levels', 'level'), ('female_level_state', 'previous_week_level'),
        ('female_level_state', 'this_week_credits'), ('female_level_state', 'last_week_credits'),
        ('admin_logs', 'action')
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
                      'public._admin_log(text,uuid,text,jsonb)', 'public._refresh_female_level(uuid)',
                      'public._female_level_for(bigint)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Le calcul du niveau doit contenir exactement une fois la ligne à compléter
    -- (ou avoir déjà été complété par ce script)
    v_def := pg_get_functiondef('public._refresh_female_level(uuid)'::regprocedure);
    IF position('KAREA niveau_manuel' IN v_def) = 0
       AND (length(v_def) - length(replace(v_def, c_line, ''))) / length(c_line) <> 1 THEN
        RAISE EXCEPTION 'Arrêt : la fonction _refresh_female_level n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. NIVEAU MANUEL (lu par l'équipe seulement, écrit seulement par admin_set_female_manual_level)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_level_overrides (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Niveau fixé : son niveau ne descend pas en dessous tant que la période dure
    level INTEGER NOT NULL CHECK (level >= 0),
    -- Fin de la période (exclue) : lendemain de la date choisie, 00:00 heure de Kinshasa ; NULL = sans fin
    ends_at TIMESTAMPTZ,
    reason TEXT NOT NULL,
    set_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.female_level_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Niveau manuel : lecture par l'équipe" ON public.female_level_overrides;
CREATE POLICY "Niveau manuel : lecture par l'équipe"
ON public.female_level_overrides FOR SELECT TO authenticated
USING (public.is_admin());
REVOKE ALL ON public.female_level_overrides FROM anon, authenticated;
GRANT SELECT ON public.female_level_overrides TO authenticated;

-- Niveau fixé encore en cours pour une femme (0 s'il n'y en a pas), jamais au-dessus du dernier niveau
CREATE OR REPLACE FUNCTION public._female_manual_level(p_user UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((
        SELECT LEAST(o.level, (SELECT max(level) FROM public.female_levels))
        FROM public.female_level_overrides o
        WHERE o.user_id = p_user AND (o.ends_at IS NULL OR o.ends_at > NOW())
    ), 0);
$$;

-- Le calcul du niveau : une seule ligne ajoutée, juste après le calcul de la semaine en cours.
-- Le niveau de la semaine passée (previous_week_level) reste celui des gains seuls : à la fin de la
-- période, le niveau revient directement à celui que donnent ses gains.
DO $$
DECLARE
    v_def TEXT := pg_get_functiondef('public._refresh_female_level(uuid)'::regprocedure);
    c_line CONSTANT TEXT := 'v_level := GREATEST(public._female_level_for(GREATEST(v_this, v_last)), v_prev_final - 1, 0);';
    c_new CONSTANT TEXT := 'v_level := GREATEST(public._female_level_for(GREATEST(v_this, v_last)), v_prev_final - 1, 0);'
        || E'\n    v_level := GREATEST(v_level, public._female_manual_level(p_user)); -- KAREA niveau_manuel : niveau fixé par l''admin (plancher jusqu''à sa date de fin)';
BEGIN
    IF position('KAREA niveau_manuel' IN v_def) > 0 THEN
        RAISE NOTICE 'Calcul du niveau déjà à jour : rien à changer.';
        RETURN;
    END IF;
    EXECUTE replace(v_def, c_line, c_new);
END $$;

-- ------------------------------------------------------------------------------
-- 2. BADGE « CHOISIE PAR KAREA » (affiché dans la galerie et sur le profil public)
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_karea_pick BOOLEAN NOT NULL DEFAULT FALSE;

-- Protection : depuis l'application, impossible de se mettre le badge (les fonctions du serveur passent)
CREATE OR REPLACE FUNCTION public.protect_profile_karea_pick()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user IN ('anon', 'authenticated') THEN
        IF TG_OP = 'INSERT' THEN
            NEW.is_karea_pick := FALSE;
        ELSIF NEW.is_karea_pick IS DISTINCT FROM OLD.is_karea_pick THEN
            RAISE EXCEPTION 'KAREA_KAREA_PICK_PROTECTED';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_karea_pick ON public.profiles;
CREATE TRIGGER trg_protect_profile_karea_pick
BEFORE INSERT OR UPDATE OF is_karea_pick ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_karea_pick();

-- ------------------------------------------------------------------------------
-- 3. ADMIN : LIRE LE NIVEAU D'UNE FEMME (fiche utilisateur)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_female_level(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_state JSONB;
    v_row public.female_level_state;
    v_override public.female_level_overrides;
    v_active BOOLEAN;
    v_pick BOOLEAN;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;

    -- Niveau recalculé au passage (même calcul que pour elle)
    v_state := public._refresh_female_level(p_user_id);
    IF v_state IS NULL THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.female_level_state WHERE user_id = p_user_id;
    SELECT * INTO v_override FROM public.female_level_overrides WHERE user_id = p_user_id;
    v_active := v_override.user_id IS NOT NULL AND (v_override.ends_at IS NULL OR v_override.ends_at > NOW());
    SELECT is_karea_pick INTO v_pick FROM public.profiles WHERE id = p_user_id;

    RETURN jsonb_build_object(
        'level', (v_state->>'level')::INTEGER,
        -- Niveau donné par ses gains seuls (sans le niveau manuel)
        'computed_level', GREATEST(public._female_level_for(GREATEST(v_row.this_week_credits, v_row.last_week_credits)),
                                   v_row.previous_week_level - 1, 0),
        'this_week_credits', v_row.this_week_credits,
        'last_week_credits', v_row.last_week_credits,
        'week_start', v_row.week_start,
        'price_per_minute', (v_state->>'price_per_minute')::INTEGER,
        'manual', CASE WHEN v_active THEN jsonb_build_object(
            'level', v_override.level,
            -- Dernier jour inclus (heure de Kinshasa) ; NULL = sans date de fin
            'until', CASE WHEN v_override.ends_at IS NULL THEN NULL
                          ELSE (v_override.ends_at AT TIME ZONE 'Africa/Kinshasa')::DATE - 1 END,
            'reason', v_override.reason,
            'set_at', v_override.updated_at,
            'set_by', public._account_label(v_override.set_by)) END,
        'karea_pick', COALESCE(v_pick, FALSE),
        'levels', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'level', level, 'min_weekly_credits', min_weekly_credits, 'max_price_per_minute', max_price_per_minute)
                       ORDER BY level), '[]'::JSONB) FROM public.female_levels),
        'today', (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE,
        -- Les boutons ne servent qu'au rôle « admin » (le serveur refuse les autres de toute façon)
        'can_edit', public._is_full_admin()
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. ADMIN : FIXER OU RETIRER LE NIVEAU MANUEL (motif obligatoire, noté dans le journal)
--    p_level NULL = retirer le niveau manuel. p_until = dernier jour inclus (NULL = sans fin).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_female_manual_level(
    p_user_id UUID,
    p_level INTEGER,
    p_until DATE DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_today DATE := (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
    v_gender TEXT;
    v_old public.female_level_overrides;
    v_old_active BOOLEAN;
    v_old_until DATE;
    v_ends_at TIMESTAMPTZ;
    v_before INTEGER;
    v_after INTEGER;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT gender INTO v_gender FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    IF p_level IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM public.female_levels WHERE level = p_level) THEN
            RAISE EXCEPTION 'KAREA_LEVEL_NOT_FOUND';
        END IF;
        IF p_until IS NOT NULL AND p_until < v_today THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'La date de fin doit être aujourd''hui ou plus tard.';
        END IF;
        IF p_until IS NOT NULL AND p_until > v_today + 3650 THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'La date de fin doit être dans moins de 10 ans.';
        END IF;
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT * INTO v_old FROM public.female_level_overrides WHERE user_id = p_user_id FOR UPDATE;
    v_old_active := v_old.user_id IS NOT NULL AND (v_old.ends_at IS NULL OR v_old.ends_at > NOW());
    v_old_until := CASE WHEN v_old.ends_at IS NULL THEN NULL ELSE (v_old.ends_at AT TIME ZONE 'Africa/Kinshasa')::DATE - 1 END;
    v_ends_at := CASE WHEN p_until IS NULL THEN NULL ELSE (p_until + 1)::TIMESTAMP AT TIME ZONE 'Africa/Kinshasa' END;

    IF p_level IS NULL AND NOT v_old_active THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;
    IF p_level IS NOT NULL AND v_old_active AND v_old.level = p_level AND v_old.ends_at IS NOT DISTINCT FROM v_ends_at THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    v_before := (public._refresh_female_level(p_user_id)->>'level')::INTEGER;

    IF p_level IS NULL THEN
        DELETE FROM public.female_level_overrides WHERE user_id = p_user_id;
    ELSE
        INSERT INTO public.female_level_overrides AS o (user_id, level, ends_at, reason, set_by, created_at, updated_at)
        VALUES (p_user_id, p_level, v_ends_at, v_reason, auth.uid(), NOW(), NOW())
        ON CONFLICT (user_id) DO UPDATE
        SET level = EXCLUDED.level, ends_at = EXCLUDED.ends_at, reason = EXCLUDED.reason,
            set_by = EXCLUDED.set_by, updated_at = NOW();
    END IF;

    -- Niveau (et prix) recalculés tout de suite
    v_after := (public._refresh_female_level(p_user_id)->>'level')::INTEGER;

    PERFORM public._admin_log(
        CASE WHEN p_level IS NULL THEN 'remove_female_manual_level' ELSE 'set_female_manual_level' END,
        p_user_id, v_reason, jsonb_build_object(
            'level', p_level,
            'until', p_until,
            'before', CASE WHEN v_old_active THEN jsonb_build_object('level', v_old.level, 'until', v_old_until) END,
            'level_before', v_before,
            'level_after', v_after));

    RETURN public.admin_get_female_level(p_user_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. ADMIN : ACTIVER OU RETIRER LE BADGE « CHOISIE PAR KAREA » (motif obligatoire, journal)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_karea_pick(p_user_id UUID, p_enabled BOOLEAN, p_reason TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_gender TEXT;
    v_current BOOLEAN;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF p_enabled IS NULL THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    SELECT gender, is_karea_pick INTO v_gender, v_current FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_current IS NOT DISTINCT FROM p_enabled THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    UPDATE public.profiles SET is_karea_pick = p_enabled, updated_at = NOW() WHERE id = p_user_id;

    PERFORM public._admin_log(CASE WHEN p_enabled THEN 'add_karea_pick' ELSE 'remove_karea_pick' END,
                              p_user_id, v_reason, jsonb_build_object('karea_pick', p_enabled));

    RETURN jsonb_build_object('karea_pick', p_enabled);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._female_manual_level(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_karea_pick() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_get_female_level(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_female_manual_level(UUID, INTEGER, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_karea_pick(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_female_level(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_female_manual_level(UUID, INTEGER, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_karea_pick(UUID, BOOLEAN, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. VÉRIFICATION (une seule ligne : tout doit être à true)
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.female_level_overrides') IS NOT NULL AS ok_table_niveau_manuel,
    position('KAREA niveau_manuel' IN pg_get_functiondef('public._refresh_female_level(uuid)'::regprocedure)) > 0
        AS ok_calcul_du_niveau,
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_karea_pick') AS ok_colonne_badge,
    EXISTS (SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgname = 'trg_protect_profile_karea_pick') AS ok_protection_badge,
    to_regprocedure('public.admin_get_female_level(uuid)') IS NOT NULL
        AND to_regprocedure('public.admin_set_female_manual_level(uuid,integer,date,text)') IS NOT NULL
        AND to_regprocedure('public.admin_set_karea_pick(uuid,boolean,text)') IS NOT NULL AS ok_fonctions,
    NOT has_function_privilege('anon', 'public.admin_set_karea_pick(uuid,boolean,text)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.admin_set_female_manual_level(uuid,integer,date,text)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public._female_manual_level(uuid)', 'EXECUTE')
        AND NOT has_table_privilege('authenticated', 'public.female_level_overrides', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.female_level_overrides', 'UPDATE') AS ok_droits,
    EXISTS (SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgname = 'trg_protect_call_rating') AS ok_notes_non_modifiables;
