-- ==============================================================================
-- KAREA - NIVEAUX DES FEMMES ET PRIX DES APPELS DIRECTS
-- Fichier : supabase/sql/niveaux_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Table « female_levels » : les 7 niveaux (0 à 6), avec pour chacun les crédits à gagner
--     dans la semaine et le prix maximum débloqué (tokens/min). Modifiables dans Admin › Réglages
--     (admin_save_female_level : motif obligatoire, noté dans le journal admin).
--  2. Niveau de chaque femme, calculé par le serveur :
--       - crédits de la semaine = sa part sur les appels (directs et Hasard) + les cadeaux reçus ;
--       - semaine du lundi 00:00 au dimanche 23:59, heure de Kinshasa ;
--       - niveau = celui des meilleurs gains entre cette semaine et la semaine dernière ;
--       - elle ne descend jamais de plus d'un niveau par semaine.
--  3. Prix par minute choisi par la femme (profiles.price_per_minute) :
--       - set_my_call_price : seulement un des prix des niveaux qu'elle a atteints ;
--       - si son niveau baisse, un prix trop haut baisse tout seul au maximum autorisé.
--  4. Interrupteur « accepter les appels vidéo » (profiles.accepts_video_calls, set_my_video_calls) :
--     coupé, plus personne ne peut l'appeler en appel direct. Le Hasard ne change pas
--     (elle y entre elle-même depuis la page Hasard).
--  5. Au début de chaque appel direct, le serveur fixe le prix de l'appel (son prix, borné par
--     son niveau) : la facturation (process_call_billing_tick) l'applique pendant tout l'appel.
--     Dans la facturation, seules les deux lignes du plancher « 25 » écrit en dur sont remplacées :
--     le Hasard et le partage (female_share_percentage, 40 %) ne changent pas.
--
-- Rien ne change pour le Hasard, les cadeaux, les achats ni les retraits.
-- Script ré-exécutable : les niveaux déjà modifiés dans l'admin sont conservés.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_def TEXT;
    c_old1 CONSTANT TEXT := 'v_rate_per_min := COALESCE(v_session.price_per_minute, v_woman.price_per_minute, 25)::BIGINT;';
    c_old2 CONSTANT TEXT := 'IF v_rate_per_min < 25 THEN v_rate_per_min := 25; END IF;';
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'price_per_minute'), ('profiles', 'token_balance'),
        ('profiles', 'updated_at'),
        ('call_sessions', 'id'), ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'),
        ('call_sessions', 'call_type'), ('call_sessions', 'price_per_minute'),
        ('transactions', 'payer_id'), ('transactions', 'payee_id'), ('transactions', 'payee_earnings'),
        ('transactions', 'type'), ('transactions', 'created_at'),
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
    FROM unnest(ARRAY['public.is_admin()', 'public._is_full_admin()', 'public._admin_log(text,uuid,text,jsonb)',
                      'public.process_call_billing_tick(uuid,integer)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- La facturation doit contenir exactement une fois chacune des deux lignes à remplacer
    -- (ou avoir déjà été modifiée par ce script)
    v_def := pg_get_functiondef('public.process_call_billing_tick(uuid,integer)'::regprocedure);
    IF position('KAREA niveaux_femmes' IN v_def) = 0 THEN
        IF (length(v_def) - length(replace(v_def, c_old1, ''))) / length(c_old1) <> 1
           OR (length(v_def) - length(replace(v_def, c_old2, ''))) / length(c_old2) <> 1 THEN
            RAISE EXCEPTION 'Arrêt : la fonction de facturation (process_call_billing_tick) n''a plus la forme attendue. Rien n''a été modifié : envoie-moi son code actuel.';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. TABLE DES NIVEAUX (modifiable dans Admin › Réglages)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_levels (
    level INTEGER PRIMARY KEY CHECK (level BETWEEN 0 AND 50),
    -- Crédits à gagner dans la semaine pour atteindre ce niveau
    min_weekly_credits BIGINT NOT NULL CHECK (min_weekly_credits >= 0),
    -- Prix maximum par minute débloqué par ce niveau (tokens/min)
    max_price_per_minute INTEGER NOT NULL CHECK (max_price_per_minute >= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Valeurs de départ (une valeur déjà modifiée dans l'admin n'est pas écrasée)
INSERT INTO public.female_levels (level, min_weekly_credits, max_price_per_minute) VALUES
    (0, 0, 25),
    (1, 1000, 30),
    (2, 3000, 35),
    (3, 5000, 40),
    (4, 8000, 45),
    (5, 12000, 50),
    (6, 20000, 60)
ON CONFLICT (level) DO NOTHING;

ALTER TABLE public.female_levels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Niveaux : lecture par les membres connectés" ON public.female_levels;
CREATE POLICY "Niveaux : lecture par les membres connectés"
ON public.female_levels FOR SELECT TO authenticated USING (true);
-- Aucune écriture directe : seulement admin_save_female_level
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.female_levels FROM anon, authenticated;
GRANT SELECT ON public.female_levels TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. INTERRUPTEUR « ACCEPTER LES APPELS VIDÉO »
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS accepts_video_calls BOOLEAN NOT NULL DEFAULT TRUE;

-- ------------------------------------------------------------------------------
-- 3. NIVEAU DE CHAQUE FEMME (calculé par le serveur, lu par elle seule et par l'équipe)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_level_state (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Niveau actuel, pour la semaine « week_start »
    level INTEGER NOT NULL DEFAULT 0,
    -- Lundi (heure de Kinshasa) de la semaine du dernier calcul
    week_start DATE NOT NULL,
    -- Niveau final de la semaine précédente : le niveau de la semaine ne descend pas plus bas que lui − 1
    previous_week_level INTEGER NOT NULL DEFAULT 0,
    this_week_credits BIGINT NOT NULL DEFAULT 0,
    last_week_credits BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.female_level_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Niveau : lecture par la femme et l'équipe" ON public.female_level_state;
CREATE POLICY "Niveau : lecture par la femme et l'équipe"
ON public.female_level_state FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.female_level_state FROM anon, authenticated;
GRANT SELECT ON public.female_level_state TO authenticated;

-- Gains d'une femme sur une semaine : lecture rapide
CREATE INDEX IF NOT EXISTS idx_transactions_payee_created ON public.transactions (payee_id, created_at);

-- ------------------------------------------------------------------------------
-- 4. CALCULS (serveur uniquement)
-- ------------------------------------------------------------------------------
-- Lundi de la semaine en cours, heure de Kinshasa
CREATE OR REPLACE FUNCTION public._female_level_week(p_at TIMESTAMPTZ DEFAULT NOW())
RETURNS DATE
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT date_trunc('week', p_at AT TIME ZONE 'Africa/Kinshasa')::DATE;
$$;

-- Lundi 00:00 (heure de Kinshasa) d'une semaine, en date absolue
CREATE OR REPLACE FUNCTION public._female_week_bound(p_week DATE)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT p_week::TIMESTAMP AT TIME ZONE 'Africa/Kinshasa';
$$;

-- Crédits gagnés par une femme dans une semaine : sa part sur les appels (directs et Hasard)
-- et sur les cadeaux. Un cadeau crée deux lignes (gift_sent / gift_received) : une seule est comptée.
CREATE OR REPLACE FUNCTION public._female_week_credits(p_user UUID, p_week DATE)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(FLOOR(SUM(t.payee_earnings)), 0)::BIGINT
    FROM public.transactions t
    WHERE t.payee_id = p_user
      AND t.payer_id <> p_user
      AND t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final',
                     'hasard_intro', 'hasard_minute', 'gift', 'gift_received')
      AND t.created_at >= public._female_week_bound(p_week)
      AND t.created_at < public._female_week_bound(p_week + 7);
$$;

-- Niveau atteint avec un nombre de crédits
CREATE OR REPLACE FUNCTION public._female_level_for(p_credits BIGINT)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(max(level), 0) FROM public.female_levels WHERE min_weekly_credits <= COALESCE(p_credits, 0);
$$;

-- Prix appliqué : le plus haut des prix débloqués (niveaux ≤ son niveau) qui ne dépasse pas son choix ;
-- au moins le prix du niveau 0
CREATE OR REPLACE FUNCTION public._female_effective_price(p_level INTEGER, p_chosen NUMERIC)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT max(max_price_per_minute) FROM public.female_levels
         WHERE level <= COALESCE(p_level, 0) AND max_price_per_minute <= COALESCE(p_chosen, 0)),
        (SELECT max_price_per_minute FROM public.female_levels ORDER BY level LIMIT 1)
    );
$$;

-- Calcule et enregistre le niveau d'une femme, et remet son prix dans les limites de son niveau.
-- Renvoie NULL si le profil n'est pas celui d'une femme.
CREATE OR REPLACE FUNCTION public._refresh_female_level(p_user UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_gender TEXT;
    v_price NUMERIC;
    v_state public.female_level_state;
    v_week DATE := public._female_level_week();
    v_w DATE;
    v_prev_final INTEGER;
    v_this BIGINT;
    v_last BIGINT;
    v_level INTEGER;
    v_new_price INTEGER;
BEGIN
    SELECT gender, price_per_minute INTO v_gender, v_price FROM public.profiles WHERE id = p_user;
    IF v_gender IS DISTINCT FROM 'female' THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_state FROM public.female_level_state WHERE user_id = p_user;
    IF v_state.user_id IS NULL THEN
        -- Premier calcul : on part de la semaine dernière, sans plancher
        v_w := v_week - 7;
        v_prev_final := 0;
    ELSE
        v_w := LEAST(v_state.week_start, v_week);
        v_prev_final := v_state.previous_week_level;
        -- Après plus d'un an sans calcul, inutile de remonter plus loin (le plancher est retombé à 0)
        IF v_w < v_week - 364 THEN
            v_w := v_week - 364;
        END IF;
    END IF;

    -- Semaines terminées depuis le dernier calcul : niveau final de chacune,
    -- en ne descendant jamais de plus d'un niveau par semaine
    WHILE v_w < v_week LOOP
        v_prev_final := GREATEST(
            public._female_level_for(GREATEST(public._female_week_credits(p_user, v_w), public._female_week_credits(p_user, v_w - 7))),
            v_prev_final - 1,
            0);
        v_w := v_w + 7;
    END LOOP;

    -- Semaine en cours : meilleurs gains entre cette semaine et la semaine dernière
    v_this := public._female_week_credits(p_user, v_week);
    v_last := public._female_week_credits(p_user, v_week - 7);
    v_level := GREATEST(public._female_level_for(GREATEST(v_this, v_last)), v_prev_final - 1, 0);

    -- Prix : jamais au-dessus du maximum de son niveau (ni sous le prix du niveau 0)
    v_new_price := public._female_effective_price(v_level, v_price);
    IF v_new_price IS DISTINCT FROM v_price THEN
        UPDATE public.profiles SET price_per_minute = v_new_price, updated_at = NOW() WHERE id = p_user;
    END IF;

    INSERT INTO public.female_level_state AS s (user_id, level, week_start, previous_week_level, this_week_credits, last_week_credits, updated_at)
    VALUES (p_user, v_level, v_week, v_prev_final, v_this, v_last, NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET level = EXCLUDED.level,
        week_start = EXCLUDED.week_start,
        previous_week_level = EXCLUDED.previous_week_level,
        this_week_credits = EXCLUDED.this_week_credits,
        last_week_credits = EXCLUDED.last_week_credits,
        updated_at = NOW();

    RETURN jsonb_build_object(
        'level', v_level,
        'previous_week_level', v_prev_final,
        'week_start', v_week,
        'this_week_credits', v_this,
        'last_week_credits', v_last,
        'price_per_minute', v_new_price,
        'price_changed', v_new_price IS DISTINCT FROM v_price
    );
END;
$$;

-- Prix d'un appel direct avec cette femme (niveau recalculé au passage)
CREATE OR REPLACE FUNCTION public.female_call_price(p_user UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN COALESCE(
        (public._refresh_female_level(p_user)->>'price_per_minute')::INTEGER,
        (SELECT max_price_per_minute FROM public.female_levels ORDER BY level LIMIT 1));
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. CE QUE LA FEMME APPELLE DEPUIS SES PAGES « NIVEAU » ET « PARAMÈTRES DU CHAT »
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_female_level()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_state JSONB;
    v_level INTEGER;
    v_this BIGINT;
    v_next public.female_levels;
    v_current public.female_levels;
    v_accepts BOOLEAN;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    v_state := public._refresh_female_level(v_uid);
    IF v_state IS NULL THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    v_level := (v_state->>'level')::INTEGER;
    v_this := (v_state->>'this_week_credits')::BIGINT;
    SELECT * INTO v_current FROM public.female_levels WHERE level <= v_level ORDER BY level DESC LIMIT 1;
    SELECT * INTO v_next FROM public.female_levels WHERE level > v_level ORDER BY level LIMIT 1;
    SELECT accepts_video_calls INTO v_accepts FROM public.profiles WHERE id = v_uid;

    RETURN (v_state - 'price_changed') || jsonb_build_object(
        'week_end', (v_state->>'week_start')::DATE + 6,
        'floor_level', GREATEST((v_state->>'previous_week_level')::INTEGER - 1, 0),
        'max_price_per_minute', v_current.max_price_per_minute,
        'next_level', v_next.level,
        'next_level_credits', v_next.min_weekly_credits,
        'next_level_max_price', v_next.max_price_per_minute,
        -- « Gagne encore X crédits pour monter » : ce qui manque cette semaine pour le niveau suivant
        'credits_to_next', CASE WHEN v_next.level IS NULL THEN NULL ELSE GREATEST(v_next.min_weekly_credits - v_this, 0) END,
        'progress_percent', CASE
            WHEN v_next.level IS NULL THEN 100
            WHEN v_next.min_weekly_credits <= 0 THEN 100
            ELSE LEAST(100, FLOOR(v_this * 100.0 / v_next.min_weekly_credits))::INTEGER END,
        'allowed_prices', (SELECT COALESCE(jsonb_agg(max_price_per_minute ORDER BY level), '[]'::JSONB)
                           FROM public.female_levels WHERE level <= v_level),
        'accepts_video_calls', COALESCE(v_accepts, TRUE),
        'levels', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'level', level, 'min_weekly_credits', min_weekly_credits, 'max_price_per_minute', max_price_per_minute)
                       ORDER BY level), '[]'::JSONB) FROM public.female_levels)
    );
END;
$$;

-- Choisir son prix par minute : seulement un des prix des niveaux atteints
CREATE OR REPLACE FUNCTION public.set_my_call_price(p_price INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_state JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    v_state := public._refresh_female_level(v_uid);
    IF v_state IS NULL THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF p_price IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.female_levels
        WHERE level <= (v_state->>'level')::INTEGER AND max_price_per_minute = p_price
    ) THEN
        RAISE EXCEPTION 'KAREA_PRICE_NOT_ALLOWED';
    END IF;

    UPDATE public.profiles SET price_per_minute = p_price, updated_at = NOW() WHERE id = v_uid;
    RETURN public.get_my_female_level();
END;
$$;

-- Accepter ou couper les appels vidéo directs
CREATE OR REPLACE FUNCTION public.set_my_video_calls(p_enabled BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    IF p_enabled IS NULL THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND gender = 'female') THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    UPDATE public.profiles SET accepts_video_calls = p_enabled, updated_at = NOW() WHERE id = v_uid;
    RETURN public.get_my_female_level();
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. DÉBUT D'UN APPEL DIRECT : interrupteur de la femme et prix fixé par le serveur
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._prepare_direct_call()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_gender TEXT;
    v_caller_balance NUMERIC;
    v_receiver_gender TEXT;
    v_receiver_accepts BOOLEAN;
    v_woman UUID;
BEGIN
    -- Le Hasard garde son propre prix (hasard_* dans app_config)
    IF NEW.call_type IS NOT DISTINCT FROM 'random' THEN
        RETURN NEW;
    END IF;

    SELECT gender, token_balance INTO v_caller_gender, v_caller_balance FROM public.profiles WHERE id = NEW.caller_id;
    SELECT gender, accepts_video_calls INTO v_receiver_gender, v_receiver_accepts FROM public.profiles WHERE id = NEW.receiver_id;

    IF v_receiver_gender = 'female' THEN
        v_woman := NEW.receiver_id;
        IF v_receiver_accepts IS FALSE THEN
            RAISE EXCEPTION 'KAREA_CALLS_DISABLED';
        END IF;
    ELSIF v_caller_gender = 'female' THEN
        v_woman := NEW.caller_id;
    ELSE
        RETURN NEW;
    END IF;

    -- Prix de l'appel : celui choisi par la femme, borné par son niveau (gardé pendant tout l'appel)
    NEW.price_per_minute := public.female_call_price(v_woman);

    -- L'homme qui appelle doit pouvoir payer la première minute
    IF v_caller_gender = 'male' AND COALESCE(v_caller_balance, 0) < NEW.price_per_minute THEN
        RAISE EXCEPTION 'Solde insuffisant : vous devez posséder au moins % tokens pour 1 minute d''appel.', NEW.price_per_minute;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_direct_call ON public.call_sessions;
CREATE TRIGGER trg_prepare_direct_call
BEFORE INSERT ON public.call_sessions
FOR EACH ROW EXECUTE FUNCTION public._prepare_direct_call();

-- ------------------------------------------------------------------------------
-- 7. PROTECTION : le prix et l'interrupteur ne se changent que par set_my_call_price / set_my_video_calls
--    (une modification directe depuis l'application est refusée ; les fonctions du serveur passent)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_call_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user IN ('anon', 'authenticated')
       AND (NEW.price_per_minute IS DISTINCT FROM OLD.price_per_minute
            OR NEW.accepts_video_calls IS DISTINCT FROM OLD.accepts_video_calls) THEN
        RAISE EXCEPTION 'KAREA_CALL_SETTINGS_PROTECTED';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_call_settings ON public.profiles;
CREATE TRIGGER trg_protect_profile_call_settings
BEFORE UPDATE OF price_per_minute, accepts_video_calls ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_call_settings();

-- ------------------------------------------------------------------------------
-- 8. FACTURATION DES APPELS DIRECTS : prix de l'appel au lieu du plancher « 25 » écrit en dur
--    Seules ces deux lignes de process_call_billing_tick sont remplacées (branche des appels directs) :
--      v_rate_per_min := COALESCE(v_session.price_per_minute, v_woman.price_per_minute, 25)::BIGINT;
--      IF v_rate_per_min < 25 THEN v_rate_per_min := 25; END IF;
--    Tout le reste de la fonction (Hasard, partage, débit, crédit) est gardé tel quel.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_def TEXT := pg_get_functiondef('public.process_call_billing_tick(uuid,integer)'::regprocedure);
    c_old1 CONSTANT TEXT := 'v_rate_per_min := COALESCE(v_session.price_per_minute, v_woman.price_per_minute, 25)::BIGINT;';
    c_new1 CONSTANT TEXT := 'v_rate_per_min := COALESCE(v_session.price_per_minute, public.female_call_price(v_woman.id))::BIGINT;';
    c_old2 CONSTANT TEXT := 'IF v_rate_per_min < 25 THEN v_rate_per_min := 25; END IF;';
    c_new2 CONSTANT TEXT := 'IF v_rate_per_min IS NULL OR v_rate_per_min < 1 THEN v_rate_per_min := public.female_call_price(v_woman.id); END IF; -- KAREA niveaux_femmes : prix choisi par la femme, borné par son niveau';
BEGIN
    IF position('KAREA niveaux_femmes' IN v_def) > 0 THEN
        RAISE NOTICE 'Facturation déjà à jour : rien à changer.';
        RETURN;
    END IF;
    EXECUTE replace(replace(v_def, c_old1, c_new1), c_old2, c_new2);
END $$;

-- ------------------------------------------------------------------------------
-- 9. ADMIN › RÉGLAGES : modifier un niveau (motif obligatoire, noté dans le journal)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_save_female_level(
    p_level INTEGER,
    p_min_weekly_credits BIGINT,
    p_max_price_per_minute INTEGER,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_row public.female_levels;
    v_prev public.female_levels;
    v_next public.female_levels;
    v_adjusted INTEGER := 0;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.female_levels WHERE level = p_level FOR UPDATE;
    IF v_row.level IS NULL THEN
        RAISE EXCEPTION 'KAREA_LEVEL_NOT_FOUND';
    END IF;
    IF p_min_weekly_credits IS NULL OR p_min_weekly_credits < 0 OR p_min_weekly_credits > 1000000000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de crédits, 0 ou plus.';
    END IF;
    IF p_max_price_per_minute IS NULL OR p_max_price_per_minute < 1 OR p_max_price_per_minute > 100000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Un prix en tokens doit être un nombre entier d''au moins 1.';
    END IF;
    IF v_row.level = (SELECT min(level) FROM public.female_levels) AND p_min_weekly_credits <> 0 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le premier niveau commence toujours à 0 crédit.';
    END IF;

    SELECT * INTO v_prev FROM public.female_levels WHERE level < p_level ORDER BY level DESC LIMIT 1;
    SELECT * INTO v_next FROM public.female_levels WHERE level > p_level ORDER BY level LIMIT 1;
    IF v_prev.level IS NOT NULL AND (p_min_weekly_credits <= v_prev.min_weekly_credits OR p_max_price_per_minute <= v_prev.max_price_per_minute) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = format(
            'Le niveau %s doit demander plus de crédits (plus de %s) et débloquer un prix plus haut (plus de %s) que le niveau %s.',
            p_level, v_prev.min_weekly_credits, v_prev.max_price_per_minute, v_prev.level);
    END IF;
    IF v_next.level IS NOT NULL AND (p_min_weekly_credits >= v_next.min_weekly_credits OR p_max_price_per_minute >= v_next.max_price_per_minute) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = format(
            'Le niveau %s doit demander moins de crédits (moins de %s) et débloquer un prix plus bas (moins de %s) que le niveau %s.',
            p_level, v_next.min_weekly_credits, v_next.max_price_per_minute, v_next.level);
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_row.min_weekly_credits = p_min_weekly_credits AND v_row.max_price_per_minute = p_max_price_per_minute THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    UPDATE public.female_levels
    SET min_weekly_credits = p_min_weekly_credits, max_price_per_minute = p_max_price_per_minute, updated_at = NOW()
    WHERE level = p_level;

    -- Niveaux et prix de toutes les femmes recalculés avec les nouvelles valeurs
    SELECT count(*) FILTER (WHERE (r->>'price_changed')::BOOLEAN) INTO v_adjusted
    FROM (SELECT public._refresh_female_level(id) AS r FROM public.profiles WHERE gender = 'female') x;

    PERFORM public._admin_log('update_female_level', NULL, v_reason, jsonb_build_object(
        'table', 'female_levels', 'level', p_level,
        'before', jsonb_build_object('min_weekly_credits', v_row.min_weekly_credits, 'max_price_per_minute', v_row.max_price_per_minute),
        'after', jsonb_build_object('min_weekly_credits', p_min_weekly_credits, 'max_price_per_minute', p_max_price_per_minute),
        'prices_adjusted', v_adjusted));

    RETURN jsonb_build_object('level', p_level, 'min_weekly_credits', p_min_weekly_credits,
                              'max_price_per_minute', p_max_price_per_minute, 'prices_adjusted', v_adjusted);
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._female_level_week(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_week_bound(DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_week_credits(UUID, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_level_for(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_effective_price(INTEGER, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._refresh_female_level(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.female_call_price(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._prepare_direct_call() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_call_settings() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_female_level() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_female_level() TO authenticated;
REVOKE ALL ON FUNCTION public.set_my_call_price(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_call_price(INTEGER) TO authenticated;
REVOKE ALL ON FUNCTION public.set_my_video_calls(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_video_calls(BOOLEAN) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_save_female_level(INTEGER, BIGINT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_female_level(INTEGER, BIGINT, INTEGER, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 11. PREMIER CALCUL POUR TOUTES LES FEMMES
-- ------------------------------------------------------------------------------
DROP TABLE IF EXISTS pg_temp._niveaux_premier_calcul;
CREATE TEMP TABLE _niveaux_premier_calcul (user_id UUID, result JSONB);
INSERT INTO _niveaux_premier_calcul
SELECT id, public._refresh_female_level(id) FROM public.profiles WHERE gender = 'female';

-- ------------------------------------------------------------------------------
-- 12. CONTRÔLE : les colonnes « ok_… » doivent être « true »
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM public.female_levels) = 7 AS ok_sept_niveaux,
    NOT EXISTS (
        SELECT 1 FROM public.female_levels a JOIN public.female_levels b ON b.level > a.level
        WHERE b.min_weekly_credits <= a.min_weekly_credits OR b.max_price_per_minute <= a.max_price_per_minute
    ) AND (SELECT min_weekly_credits FROM public.female_levels ORDER BY level LIMIT 1) = 0 AS ok_niveaux_coherents,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles'
            AND column_name = 'accepts_video_calls') AS ok_interrupteur_appels,
    position('KAREA niveaux_femmes' IN pg_get_functiondef('public.process_call_billing_tick(uuid,integer)'::regprocedure)) > 0
        AS ok_facturation_prix_femme,
    position('hasard_price_per_minute' IN pg_get_functiondef('public.process_call_billing_tick(uuid,integer)'::regprocedure)) > 0
        AS ok_hasard_intact,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_prepare_direct_call') AS ok_prix_fixe_au_debut_appel,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profile_call_settings') AS ok_prix_protege,
    (SELECT jsonb_object_agg('niveau ' || lvl, n) FROM (
        SELECT (result->>'level')::INTEGER AS lvl, count(*) AS n FROM _niveaux_premier_calcul GROUP BY 1 ORDER BY 1) x) AS femmes_par_niveau,
    (SELECT count(*) FROM _niveaux_premier_calcul WHERE (result->>'price_changed')::BOOLEAN) AS prix_remis_dans_les_limites;
