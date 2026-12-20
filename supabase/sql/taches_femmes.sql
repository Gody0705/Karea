-- ==============================================================================
-- KAREA - TÂCHES DES FEMMES (QUOTIDIENNES ET HEBDOMADAIRE)
-- Fichier : supabase/sql/taches_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois, APRÈS niveaux_femmes.sql.
--
-- Ce que fait ce script :
--  1. Table « female_tasks » : les tâches, leur objectif et leur récompense (en crédits).
--     Modifiables dans Admin › Réglages (admin_save_female_task : motif obligatoire, journal admin).
--     Valeurs de départ :
--       - daily_online   : être en ligne 60 minutes dans la journée       → +5 crédits
--       - daily_calls    : 3 appels vidéo d'au moins 60 secondes           → +10 crédits
--       - daily_replies  : répondre à 10 messages                          → +5 crédits
--       - weekly_credits : gagner 3 000 crédits dans la semaine            → +50 crédits
--  2. Temps en ligne : mesuré par le serveur à chaque battement de présence de l'application
--     (toutes les 20 secondes). C'est l'horloge du serveur qui compte, pas celle du téléphone ;
--     un trou de plus de 90 secondes (application fermée) n'est pas compté.
--  3. Journée : de minuit à minuit, heure de Kinshasa. Semaine : du lundi au dimanche (comme les niveaux).
--  4. Réclamation : seulement par une femme vérifiée, une seule fois par jour (ou par semaine)
--     pour chaque tâche, et seulement si l'objectif est atteint. Le serveur vérifie tout et verse
--     la récompense sur ses crédits (earned_tokens).
--  5. Les bonus de tâches sont enregistrés à part (table « female_task_claims ») : ils ne sont PAS
--     des transactions d'appels ou de cadeaux, ils ne comptent donc ni pour la tâche hebdomadaire
--     ni pour les niveaux. Admin › Finances les affiche dans une case « Bonus tâches ».
--
-- Rien ne change pour les appels, la facturation, les cadeaux, les achats, les niveaux ni les retraits.
-- Script ré-exécutable : les tâches déjà modifiées dans l'admin sont conservées.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'earned_tokens'),
        ('profiles', 'last_seen_at'), ('profiles', 'status'), ('profiles', 'updated_at'),
        ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'), ('call_sessions', 'status'),
        ('call_sessions', 'started_at'), ('call_sessions', 'ended_at'), ('call_sessions', 'duration_seconds'),
        ('call_sessions', 'created_at'),
        ('conversations', 'id'), ('conversations', 'woman_id'),
        ('messages', 'conversation_id'), ('messages', 'sender_id'), ('messages', 'created_at'), ('messages', 'message_type'),
        ('admin_logs', 'action'),
        ('app_config', 'key')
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
                      'public._female_level_week(timestamp with time zone)', 'public._female_week_bound(date)',
                      'public._female_week_credits(uuid,date)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Exécute d''abord niveaux_femmes.sql. Rien n''a été modifié.', v_missing;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. TABLE DES TÂCHES (modifiable dans Admin › Réglages)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_tasks (
    task_key TEXT PRIMARY KEY CHECK (task_key IN ('daily_online', 'daily_calls', 'daily_replies', 'weekly_credits')),
    -- 'day' : remise à zéro chaque jour à minuit ; 'week' : chaque lundi à minuit (heure de Kinshasa)
    period TEXT NOT NULL CHECK (period IN ('day', 'week')),
    -- Objectif : minutes en ligne, nombre d'appels, nombre de réponses ou crédits gagnés
    target INTEGER NOT NULL CHECK (target >= 1),
    -- Récompense versée sur les crédits de la femme
    reward_credits INTEGER NOT NULL CHECK (reward_credits >= 1),
    -- Appels seulement : durée minimale d'un appel pour qu'il compte
    min_call_seconds INTEGER CHECK (min_call_seconds IS NULL OR min_call_seconds >= 1),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Valeurs de départ (une valeur déjà modifiée dans l'admin n'est pas écrasée)
INSERT INTO public.female_tasks (task_key, period, target, reward_credits, min_call_seconds, sort_order) VALUES
    ('daily_online', 'day', 60, 5, NULL, 1),
    ('daily_calls', 'day', 3, 10, 60, 2),
    ('daily_replies', 'day', 10, 5, NULL, 3),
    ('weekly_credits', 'week', 3000, 50, NULL, 4)
ON CONFLICT (task_key) DO NOTHING;

ALTER TABLE public.female_tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Tâches : lecture par les membres connectés" ON public.female_tasks;
CREATE POLICY "Tâches : lecture par les membres connectés"
ON public.female_tasks FOR SELECT TO authenticated USING (true);
-- Aucune écriture directe : seulement admin_save_female_task
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.female_tasks FROM anon, authenticated;
GRANT SELECT ON public.female_tasks TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. RÉCLAMATIONS = BONUS TÂCHES (enregistrés à part, jamais dans « transactions »)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_task_claims (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    task_key TEXT NOT NULL,
    -- Jour (tâche quotidienne) ou lundi de la semaine (tâche hebdomadaire), heure de Kinshasa
    period_start DATE NOT NULL,
    progress BIGINT NOT NULL,
    target INTEGER NOT NULL,
    reward_credits INTEGER NOT NULL CHECK (reward_credits >= 1),
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Une seule réclamation par tâche et par jour (ou par semaine)
    CONSTRAINT uq_female_task_claim UNIQUE (user_id, task_key, period_start)
);

CREATE INDEX IF NOT EXISTS idx_female_task_claims_claimed ON public.female_task_claims (claimed_at);

ALTER TABLE public.female_task_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Bonus tâches : lecture par la femme et l'équipe" ON public.female_task_claims;
CREATE POLICY "Bonus tâches : lecture par la femme et l'équipe"
ON public.female_task_claims FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.female_task_claims FROM anon, authenticated;
GRANT SELECT ON public.female_task_claims TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. TEMPS EN LIGNE PAR JOUR (mesuré par le serveur)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_online_time (
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Jour, heure de Kinshasa
    day DATE NOT NULL,
    seconds NUMERIC(10, 3) NOT NULL DEFAULT 0,
    -- Heure du serveur au dernier battement de présence
    last_ping_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, day)
);

ALTER TABLE public.female_online_time ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Temps en ligne : lecture par la femme et l'équipe" ON public.female_online_time;
CREATE POLICY "Temps en ligne : lecture par la femme et l'équipe"
ON public.female_online_time FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.female_online_time FROM anon, authenticated;
GRANT SELECT ON public.female_online_time TO authenticated;

-- Chaque battement de présence (profiles.last_seen_at, toutes les 20 s) ajoute le temps écoulé
-- depuis le précédent, mesuré avec l'horloge du serveur. Plus de 90 s d'écart = application fermée :
-- rien n'est ajouté. Plusieurs onglets ouverts n'ajoutent pas plus que le temps réel.
-- Une erreur ici ne bloque jamais le battement de présence.
CREATE OR REPLACE FUNCTION public._track_female_online_time()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now TIMESTAMPTZ := NOW();
BEGIN
    BEGIN
        INSERT INTO public.female_online_time AS o (user_id, day, seconds, last_ping_at)
        VALUES (NEW.id, (v_now AT TIME ZONE 'Africa/Kinshasa')::DATE, 0, v_now)
        ON CONFLICT (user_id, day) DO UPDATE
        SET seconds = LEAST(86400, o.seconds + CASE
                WHEN EXCLUDED.last_ping_at > o.last_ping_at
                 AND EXCLUDED.last_ping_at - o.last_ping_at <= INTERVAL '90 seconds'
                THEN EXTRACT(EPOCH FROM (EXCLUDED.last_ping_at - o.last_ping_at))
                ELSE 0 END),
            last_ping_at = GREATEST(o.last_ping_at, EXCLUDED.last_ping_at);
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_track_female_online_time ON public.profiles;
CREATE TRIGGER trg_track_female_online_time
AFTER UPDATE OF last_seen_at ON public.profiles
FOR EACH ROW
WHEN (NEW.gender = 'female'
      AND NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at
      AND NEW.status IS DISTINCT FROM 'offline')
EXECUTE FUNCTION public._track_female_online_time();

-- Lectures rapides : appels d'une femme et messages d'une conversation
CREATE INDEX IF NOT EXISTS idx_call_sessions_receiver_created ON public.call_sessions (receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_call_sessions_caller_created ON public.call_sessions (caller_id, created_at);

-- ------------------------------------------------------------------------------
-- 4. PROGRESSION (serveur uniquement)
-- ------------------------------------------------------------------------------
-- Jour en cours, heure de Kinshasa
CREATE OR REPLACE FUNCTION public._female_task_day(p_at TIMESTAMPTZ DEFAULT NOW())
RETURNS DATE
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT (p_at AT TIME ZONE 'Africa/Kinshasa')::DATE;
$$;

-- Minuit (heure de Kinshasa) d'un jour, en date absolue
CREATE OR REPLACE FUNCTION public._female_day_bound(p_day DATE)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SET search_path = public
AS $$
    SELECT p_day::TIMESTAMP AT TIME ZONE 'Africa/Kinshasa';
$$;

-- Progression d'une tâche pour une femme :
--   daily_online   : minutes en ligne dans la journée
--   daily_calls    : appels vidéo (directs ou Hasard) commencés dans la journée et qui ont duré au moins
--                    min_call_seconds. La durée retenue est la plus courte entre l'heure de début → fin
--                    (serveur) et la durée enregistrée par la facturation : un appel décroché puis coupé
--                    tout de suite ne compte pas.
--   daily_replies  : messages envoyés dans la journée juste après un message de l'homme dans la même
--                    conversation (plusieurs messages d'affilée = une seule réponse). Les lignes
--                    « Appel vidéo · … » ajoutées par le serveur (message_type = 'call') ne comptent pas.
--   weekly_credits : crédits gagnés dans la semaine, appels + cadeaux (même calcul que les niveaux ;
--                    les bonus de tâches n'y sont pas)
CREATE OR REPLACE FUNCTION public._female_task_progress(p_user UUID, p_task public.female_tasks, p_day DATE, p_week DATE)
RETURNS BIGINT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_from TIMESTAMPTZ := public._female_day_bound(p_day);
    v_to TIMESTAMPTZ := public._female_day_bound(p_day + 1);
    v_result BIGINT := 0;
BEGIN
    IF p_task.task_key = 'daily_online' THEN
        SELECT COALESCE(FLOOR(seconds / 60), 0)::BIGINT INTO v_result
        FROM public.female_online_time WHERE user_id = p_user AND day = p_day;

    ELSIF p_task.task_key = 'daily_calls' THEN
        SELECT count(*) INTO v_result
        FROM public.call_sessions s
        WHERE (s.receiver_id = p_user OR s.caller_id = p_user)
          AND s.status IN ('in_progress', 'ended')
          AND COALESCE(s.started_at, s.created_at) >= v_from
          AND COALESCE(s.started_at, s.created_at) < v_to
          AND LEAST(
                EXTRACT(EPOCH FROM (COALESCE(s.ended_at, NOW()) - COALESCE(s.started_at, s.created_at))),
                COALESCE(s.duration_seconds, 0)
              ) >= COALESCE(p_task.min_call_seconds, 1);

    ELSIF p_task.task_key = 'daily_replies' THEN
        SELECT count(*) INTO v_result
        FROM public.conversations c
        JOIN public.messages m ON m.conversation_id = c.id
        WHERE c.woman_id = p_user
          AND m.sender_id = p_user
          AND m.created_at >= v_from
          AND m.created_at < v_to
          AND m.message_type IS DISTINCT FROM 'call'
          -- Le message précédent (hors lignes d'appel) vient de l'homme
          AND (SELECT prev.sender_id
               FROM public.messages prev
               WHERE prev.conversation_id = m.conversation_id
                 AND prev.message_type IS DISTINCT FROM 'call'
                 AND (prev.created_at < m.created_at OR (prev.created_at = m.created_at AND prev.id < m.id))
               ORDER BY prev.created_at DESC, prev.id DESC
               LIMIT 1) <> p_user;

    ELSIF p_task.task_key = 'weekly_credits' THEN
        v_result := public._female_week_credits(p_user, p_week);
    END IF;

    RETURN COALESCE(v_result, 0);
END;
$$;

-- État des tâches d'une femme (tâches actives seulement)
CREATE OR REPLACE FUNCTION public._female_tasks_state(p_user UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day DATE := public._female_task_day();
    v_week DATE := public._female_level_week();
    v_verified BOOLEAN;
    v_earned NUMERIC;
    v_tasks JSONB := '[]'::JSONB;
    v_task public.female_tasks;
    v_period DATE;
    v_progress BIGINT;
    v_claim public.female_task_claims;
    v_claimable INTEGER := 0;
    v_claimable_credits BIGINT := 0;
BEGIN
    SELECT COALESCE(is_verified, FALSE), earned_tokens INTO v_verified, v_earned FROM public.profiles WHERE id = p_user;

    FOR v_task IN SELECT * FROM public.female_tasks WHERE is_active ORDER BY sort_order, task_key LOOP
        v_period := CASE WHEN v_task.period = 'week' THEN v_week ELSE v_day END;
        v_progress := public._female_task_progress(p_user, v_task, v_day, v_week);
        SELECT * INTO v_claim FROM public.female_task_claims
        WHERE user_id = p_user AND task_key = v_task.task_key AND period_start = v_period;

        IF v_claim.id IS NULL AND v_progress >= v_task.target AND v_verified THEN
            v_claimable := v_claimable + 1;
            v_claimable_credits := v_claimable_credits + v_task.reward_credits;
        END IF;

        v_tasks := v_tasks || jsonb_build_object(
            'task_key', v_task.task_key,
            'period', v_task.period,
            'target', v_task.target,
            -- Affichage « 2/3 » : jamais plus haut que l'objectif
            'progress', LEAST(v_progress, v_task.target),
            'reward_credits', v_task.reward_credits,
            'min_call_seconds', v_task.min_call_seconds,
            'status', CASE WHEN v_claim.id IS NOT NULL THEN 'claimed'
                           WHEN v_progress >= v_task.target THEN 'completed'
                           ELSE 'in_progress' END,
            'claimed_at', v_claim.claimed_at);
    END LOOP;

    RETURN jsonb_build_object(
        'verified', v_verified,
        'day', v_day,
        'week_start', v_week,
        'week_end', v_week + 6,
        'earned_tokens', FLOOR(COALESCE(v_earned, 0)),
        'claimable_count', v_claimable,
        'claimable_credits', v_claimable_credits,
        'tasks', v_tasks);
END;
$$;

-- Réclame une tâche si elle est finie et pas encore réclamée ; renvoie les crédits versés (0 sinon).
-- À appeler avec la ligne du profil verrouillée (FOR UPDATE) par l'appelant.
CREATE OR REPLACE FUNCTION public._claim_female_task(p_user UUID, p_task public.female_tasks)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_day DATE := public._female_task_day();
    v_week DATE := public._female_level_week();
    v_period DATE;
    v_progress BIGINT;
    v_id UUID;
BEGIN
    v_period := CASE WHEN p_task.period = 'week' THEN v_week ELSE v_day END;
    IF EXISTS (SELECT 1 FROM public.female_task_claims
               WHERE user_id = p_user AND task_key = p_task.task_key AND period_start = v_period) THEN
        RETURN 0;
    END IF;
    v_progress := public._female_task_progress(p_user, p_task, v_day, v_week);
    IF v_progress < p_task.target THEN
        RETURN 0;
    END IF;

    INSERT INTO public.female_task_claims (user_id, task_key, period_start, progress, target, reward_credits)
    VALUES (p_user, p_task.task_key, v_period, v_progress, p_task.target, p_task.reward_credits)
    ON CONFLICT (user_id, task_key, period_start) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN 0;
    END IF;

    -- Versement sur ses crédits (drapeau interne : passe la protection des soldes)
    PERFORM set_config('karea.internal_billing', 'true', true);
    UPDATE public.profiles
    SET earned_tokens = COALESCE(earned_tokens, 0) + p_task.reward_credits, updated_at = NOW()
    WHERE id = p_user;
    PERFORM set_config('karea.internal_billing', 'false', true);

    RETURN p_task.reward_credits;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. CE QUE LA FEMME APPELLE DEPUIS LA PAGE « TÂCHES »
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_female_tasks()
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
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND gender = 'female') THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    RETURN public._female_tasks_state(v_uid);
END;
$$;

-- Réclamer une tâche
CREATE OR REPLACE FUNCTION public.claim_my_female_task(p_task_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_task public.female_tasks;
    v_period DATE;
    v_credited INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    -- Verrou : deux réclamations en même temps ne versent jamais deux fois
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF NOT COALESCE(v_profile.is_verified, FALSE) THEN
        RAISE EXCEPTION 'KAREA_VERIFICATION_REQUIRED';
    END IF;

    SELECT * INTO v_task FROM public.female_tasks WHERE task_key = p_task_key AND is_active;
    IF v_task.task_key IS NULL THEN
        RAISE EXCEPTION 'KAREA_TASK_NOT_FOUND';
    END IF;

    v_period := CASE WHEN v_task.period = 'week' THEN public._female_level_week() ELSE public._female_task_day() END;
    IF EXISTS (SELECT 1 FROM public.female_task_claims
               WHERE user_id = v_uid AND task_key = v_task.task_key AND period_start = v_period) THEN
        RAISE EXCEPTION 'KAREA_TASK_ALREADY_CLAIMED';
    END IF;

    v_credited := public._claim_female_task(v_uid, v_task);
    IF v_credited = 0 THEN
        RAISE EXCEPTION 'KAREA_TASK_NOT_COMPLETED';
    END IF;

    RETURN public._female_tasks_state(v_uid) || jsonb_build_object('credited', v_credited, 'claimed_count', 1);
END;
$$;

-- Tout réclamer : toutes les tâches finies et pas encore réclamées
CREATE OR REPLACE FUNCTION public.claim_all_my_female_tasks()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_task public.female_tasks;
    v_one INTEGER;
    v_credited INTEGER := 0;
    v_count INTEGER := 0;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
    IF v_profile.gender IS DISTINCT FROM 'female' THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF NOT COALESCE(v_profile.is_verified, FALSE) THEN
        RAISE EXCEPTION 'KAREA_VERIFICATION_REQUIRED';
    END IF;

    FOR v_task IN SELECT * FROM public.female_tasks WHERE is_active ORDER BY sort_order, task_key LOOP
        v_one := public._claim_female_task(v_uid, v_task);
        IF v_one > 0 THEN
            v_credited := v_credited + v_one;
            v_count := v_count + 1;
        END IF;
    END LOOP;

    RETURN public._female_tasks_state(v_uid) || jsonb_build_object('credited', v_credited, 'claimed_count', v_count);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. ADMIN › RÉGLAGES : modifier une tâche (motif obligatoire, noté dans le journal)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_save_female_task(
    p_task_key TEXT,
    p_target INTEGER,
    p_reward_credits INTEGER,
    p_is_active BOOLEAN,
    p_min_call_seconds INTEGER DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_row public.female_tasks;
    v_min_call INTEGER;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.female_tasks WHERE task_key = p_task_key FOR UPDATE;
    IF v_row.task_key IS NULL THEN
        RAISE EXCEPTION 'KAREA_TASK_NOT_FOUND';
    END IF;
    IF p_target IS NULL OR p_target < 1 OR p_target > 1000000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Objectif : nombre entier d''au moins 1.';
    END IF;
    IF p_task_key = 'daily_online' AND p_target > 1440 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Une journée compte 1 440 minutes au plus.';
    END IF;
    IF p_reward_credits IS NULL OR p_reward_credits < 1 OR p_reward_credits > 1000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Récompense : nombre entier de crédits, au moins 1.';
    END IF;
    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Indiquez si la tâche est active.';
    END IF;
    IF p_task_key = 'daily_calls' THEN
        IF p_min_call_seconds IS NULL OR p_min_call_seconds < 1 OR p_min_call_seconds > 86400 THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Durée minimale d''un appel : nombre entier de secondes, au moins 1.';
        END IF;
        v_min_call := p_min_call_seconds;
    ELSE
        v_min_call := NULL;
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_row.target = p_target AND v_row.reward_credits = p_reward_credits AND v_row.is_active = p_is_active
       AND v_row.min_call_seconds IS NOT DISTINCT FROM v_min_call THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    UPDATE public.female_tasks
    SET target = p_target, reward_credits = p_reward_credits, is_active = p_is_active,
        min_call_seconds = v_min_call, updated_at = NOW()
    WHERE task_key = p_task_key;

    PERFORM public._admin_log('update_female_task', NULL, v_reason, jsonb_build_object(
        'table', 'female_tasks', 'task_key', p_task_key,
        'before', jsonb_build_object('target', v_row.target, 'reward_credits', v_row.reward_credits,
                                     'is_active', v_row.is_active, 'min_call_seconds', v_row.min_call_seconds),
        'after', jsonb_build_object('target', p_target, 'reward_credits', p_reward_credits,
                                    'is_active', p_is_active, 'min_call_seconds', v_min_call)));

    RETURN jsonb_build_object('task_key', p_task_key, 'target', p_target, 'reward_credits', p_reward_credits,
                              'is_active', p_is_active, 'min_call_seconds', v_min_call);
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. ADMIN › FINANCES : case « Bonus tâches »
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_female_task_stats(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := CASE WHEN p_days IN (7, 30) THEN p_days ELSE 30 END;
    v_start TIMESTAMPTZ;
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    -- Même début de période que les autres chiffres des Finances (admin_finance_stats)
    v_start := date_trunc('day', NOW()) - make_interval(days => v_days - 1);

    SELECT jsonb_build_object(
        'days', v_days,
        'total_credits', COALESCE(sum(reward_credits), 0),
        'total_claims', count(*),
        'period_credits', COALESCE(sum(reward_credits) FILTER (WHERE claimed_at >= v_start), 0),
        'period_claims', count(*) FILTER (WHERE claimed_at >= v_start),
        'period_women', count(DISTINCT user_id) FILTER (WHERE claimed_at >= v_start),
        'by_task', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'task_key', x.task_key,
                       'total_credits', x.total_credits,
                       'period_credits', x.period_credits,
                       'period_claims', x.period_claims) ORDER BY x.task_key)
            FROM (SELECT task_key,
                         sum(reward_credits) AS total_credits,
                         COALESCE(sum(reward_credits) FILTER (WHERE claimed_at >= v_start), 0) AS period_credits,
                         count(*) FILTER (WHERE claimed_at >= v_start) AS period_claims
                  FROM public.female_task_claims GROUP BY task_key) x), '[]'::JSONB))
    INTO v_result
    FROM public.female_task_claims;

    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._track_female_online_time() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_task_day(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_day_bound(DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_task_progress(UUID, public.female_tasks, DATE, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_tasks_state(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._claim_female_task(UUID, public.female_tasks) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_female_tasks() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_my_female_task(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_all_my_female_tasks() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_female_task(TEXT, INTEGER, INTEGER, BOOLEAN, INTEGER, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_female_task_stats(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_female_tasks() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_my_female_task(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_all_my_female_tasks() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_female_task(TEXT, INTEGER, INTEGER, BOOLEAN, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_female_task_stats(INTEGER) TO authenticated;

-- ------------------------------------------------------------------------------
-- 9. VÉRIFICATION (une seule ligne : tout doit être à true)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM public.female_tasks) = 4 AS ok_quatre_taches,
    (SELECT bool_and(reward_credits >= 1 AND target >= 1) FROM public.female_tasks) AS ok_valeurs,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_track_female_online_time' AND NOT tgisinternal) AS ok_temps_en_ligne,
    to_regprocedure('public.get_my_female_tasks()') IS NOT NULL
        AND to_regprocedure('public.claim_my_female_task(text)') IS NOT NULL
        AND to_regprocedure('public.claim_all_my_female_tasks()') IS NOT NULL AS ok_fonctions_femmes,
    to_regprocedure('public.admin_save_female_task(text,integer,integer,boolean,integer,text)') IS NOT NULL
        AND to_regprocedure('public.admin_female_task_stats(integer)') IS NOT NULL AS ok_fonctions_admin,
    NOT has_function_privilege('anon', 'public.claim_all_my_female_tasks()', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public._claim_female_task(uuid,public.female_tasks)', 'EXECUTE') AS ok_droits;
