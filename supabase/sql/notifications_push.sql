-- ==============================================================================
-- KAREA - NOTIFICATIONS (WEB PUSH)
-- Fichier : supabase/sql/notifications_push.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Active l'extension « pg_net » (elle permet à la base d'appeler une adresse web).
--  2. Table « push_subscriptions » : les appareils de chaque membre qui ont accepté les
--     notifications (adresse d'envoi donnée par le navigateur, langue de l'appli sur cet appareil).
--  3. Table « notification_preferences » : ce que chaque membre veut recevoir
--     (appels, messages, retraits payés, nouveau niveau). Tout est activé par défaut.
--  4. Table « push_outbox » : la file d'attente des notifications à envoyer. Elle est remplie
--     par la base elle-même, à 4 moments :
--       - un appel vidéo direct sonne (pas le Hasard) → « Appel vidéo entrant » avec le prénom ;
--         s'il n'est pas décroché, la notification devient « Appel manqué » ;
--       - un message arrive alors que la personne n'a plus l'appli ouverte (aucun signe de vie
--         depuis 45 secondes) → au plus une notification par conversation et par minute ;
--       - un retrait passe à « payé » ;
--       - le niveau d'une femme monte.
--     Rien n'est mis dans la file si la personne n'a aucun appareil abonné ou a coupé ce type.
--  5. Dès qu'une notification entre dans la file, la base appelle le site
--     (adresse « push_dispatch_url » dans app_config), qui fait l'envoi avec les clés VAPID.
--     Le site ne reçoit rien de la base dans cet appel : il relit lui-même la file.
--  6. À la fin d'un appel décroché, le niveau de la femme est recalculé (même calcul que la page
--     Niveau) pour que la notification « nouveau niveau » arrive tout de suite.
--
-- Ces ajouts ne bloquent jamais un appel, un message, un retrait ou un niveau : en cas de
-- problème, la notification est simplement abandonnée.
-- Aucune fonction de facturation, de prix, de cadeau, de token ou de retrait n'est modifiée :
-- seuls des déclencheurs « après » sont ajoutés.
-- Script ré-exécutable.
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
        ('profiles', 'id'), ('profiles', 'first_name'), ('profiles', 'gender'),
        ('profiles', 'status'), ('profiles', 'last_seen_at'),
        ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'), ('call_sessions', 'call_type'),
        ('call_sessions', 'status'), ('call_sessions', 'started_at'),
        ('messages', 'conversation_id'), ('messages', 'sender_id'), ('messages', 'receiver_id'),
        ('messages', 'message_type'),
        ('withdrawals', 'user_id'), ('withdrawals', 'status'),
        ('female_level_state', 'user_id'), ('female_level_state', 'level'),
        ('app_config', 'key'), ('app_config', 'value')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    IF to_regprocedure('public._refresh_female_level(uuid)') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : fonction _refresh_female_level introuvable. Rien n''a été modifié.';
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. EXTENSION pg_net (appel du site depuis la base)
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ------------------------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------------------------
-- Appareils abonnés (un navigateur ou une appli installée = une ligne)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE CHECK (endpoint ~ '^https://' AND char_length(endpoint) <= 1000),
    p256dh TEXT NOT NULL CHECK (char_length(p256dh) BETWEEN 20 AND 200),
    auth TEXT NOT NULL CHECK (char_length(auth) BETWEEN 8 AND 100),
    -- Langue de l'appli sur cet appareil (textes des notifications)
    lang TEXT NOT NULL DEFAULT 'fr' CHECK (lang ~ '^[a-z]{2,3}$'),
    user_agent TEXT CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions (user_id, updated_at DESC);

COMMENT ON TABLE public.push_subscriptions IS
    'Notifications : appareils abonnés. Écriture seulement par save_push_subscription / delete_push_subscription.';

-- Ce que chaque membre veut recevoir (pas de ligne = tout activé)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    calls BOOLEAN NOT NULL DEFAULT TRUE,
    messages BOOLEAN NOT NULL DEFAULT TRUE,
    withdrawals BOOLEAN NOT NULL DEFAULT TRUE,
    levels BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.notification_preferences IS
    'Notifications : types activés par chaque membre (get_my_notification_settings / set_my_notification_setting).';

-- File d'attente des notifications (remplie par les déclencheurs, vidée par le site)
CREATE TABLE IF NOT EXISTS public.push_outbox (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('call', 'call_missed', 'message', 'withdrawal_paid', 'level_up')),
    -- Prénom, niveau, identifiants utiles au texte et au lien de la notification
    data JSONB NOT NULL DEFAULT '{}'::JSONB,
    -- Une nouvelle notification avec le même « tag » remplace l'ancienne sur l'appareil
    tag TEXT NOT NULL,
    ref_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'expired')),
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    claimed_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_outbox_status ON public.push_outbox (status, id);
CREATE INDEX IF NOT EXISTS idx_push_outbox_ref ON public.push_outbox (user_id, kind, ref_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_outbox_created ON public.push_outbox (created_at);

COMMENT ON TABLE public.push_outbox IS
    'Notifications : file d''attente. Lignes gardées 7 jours. Lue seulement par le site (rôle service).';

-- Aucun accès direct depuis l'application : tout passe par les fonctions ci-dessous
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
REVOKE ALL ON public.notification_preferences FROM anon, authenticated;
REVOKE ALL ON public.push_outbox FROM anon, authenticated;

-- Adresse du site appelée par la base (modifiable dans app_config)
INSERT INTO public.app_config (key, value, description)
VALUES ('push_dispatch_url', '"https://www.livekarea.app/api/push/dispatch"'::JSONB,
        'Notifications : adresse du site qui envoie les notifications en attente (appelée par la base)')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. MISE EN FILE (fonction interne)
-- ------------------------------------------------------------------------------
-- Ajoute une notification si la personne a un appareil abonné et n'a pas coupé ce type.
CREATE OR REPLACE FUNCTION public._push_enqueue(
    p_user UUID, p_kind TEXT, p_data JSONB, p_tag TEXT, p_ref TEXT, p_ttl INTERVAL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pref public.notification_preferences;
    v_on BOOLEAN;
BEGIN
    IF p_user IS NULL THEN
        RETURN FALSE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.push_subscriptions WHERE user_id = p_user) THEN
        RETURN FALSE;
    END IF;

    SELECT * INTO v_pref FROM public.notification_preferences WHERE user_id = p_user;
    v_on := CASE p_kind
        WHEN 'call' THEN COALESCE(v_pref.calls, TRUE)
        WHEN 'call_missed' THEN COALESCE(v_pref.calls, TRUE)
        WHEN 'message' THEN COALESCE(v_pref.messages, TRUE)
        WHEN 'withdrawal_paid' THEN COALESCE(v_pref.withdrawals, TRUE)
        WHEN 'level_up' THEN COALESCE(v_pref.levels, TRUE)
        ELSE FALSE
    END;
    IF NOT v_on THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.push_outbox (user_id, kind, data, tag, ref_id, expires_at)
    VALUES (p_user, p_kind, COALESCE(p_data, '{}'::JSONB), p_tag, p_ref, NOW() + p_ttl);
    RETURN TRUE;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. APPEL DU SITE dès qu'une notification entre dans la file
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_kick()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_url TEXT;
BEGIN
    BEGIN
        SELECT value #>> '{}' INTO v_url FROM public.app_config WHERE key = 'push_dispatch_url';
        IF v_url ~ '^https?://' THEN
            PERFORM net.http_post(
                url := v_url,
                body := '{}'::JSONB,
                headers := '{"Content-Type": "application/json"}'::JSONB,
                timeout_milliseconds := 10000
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications : site non appelé (%)', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_push_kick ON public.push_outbox;
CREATE TRIGGER trg_push_kick
AFTER INSERT ON public.push_outbox
FOR EACH STATEMENT EXECUTE FUNCTION public._push_kick();

-- ------------------------------------------------------------------------------
-- 5. APPELS : appel direct qui sonne, appel manqué, niveau recalculé en fin d'appel
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_on_call()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_direct BOOLEAN := COALESCE(NEW.call_type, 'direct') = 'direct';
    v_name TEXT;
    v_woman UUID;
BEGIN
    BEGIN
        -- Un appel direct se met à sonner : « Appel vidéo entrant » pour la personne appelée
        IF v_direct AND NEW.status = 'ringing'
           AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'ringing')
           AND NOT EXISTS (SELECT 1 FROM public.push_outbox
                           WHERE user_id = NEW.receiver_id AND kind = 'call' AND ref_id = NEW.id::TEXT) THEN
            SELECT first_name INTO v_name FROM public.profiles WHERE id = NEW.caller_id;
            PERFORM public._push_enqueue(
                NEW.receiver_id, 'call',
                jsonb_build_object('name', v_name, 'session_id', NEW.id),
                'call-' || NEW.id::TEXT, NEW.id::TEXT, INTERVAL '60 seconds'
            );
        END IF;

        IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
            -- Pas décroché : la notification devient « Appel manqué » (même tag, elle remplace la première)
            IF v_direct AND OLD.status = 'ringing' AND NEW.status = 'missed'
               AND EXISTS (SELECT 1 FROM public.push_outbox
                           WHERE user_id = NEW.receiver_id AND kind = 'call' AND ref_id = NEW.id::TEXT) THEN
                SELECT first_name INTO v_name FROM public.profiles WHERE id = NEW.caller_id;
                PERFORM public._push_enqueue(
                    NEW.receiver_id, 'call_missed',
                    jsonb_build_object('name', v_name, 'session_id', NEW.id),
                    'call-' || NEW.id::TEXT, NEW.id::TEXT, INTERVAL '1 day'
                );
            END IF;

            -- Appel décroché terminé : niveau de la femme recalculé (notification si elle monte)
            IF NEW.status = 'ended' AND (OLD.status = 'in_progress' OR NEW.started_at IS NOT NULL) THEN
                SELECT id INTO v_woman FROM public.profiles
                WHERE id IN (NEW.caller_id, NEW.receiver_id) AND gender = 'female'
                LIMIT 1;
                IF v_woman IS NOT NULL THEN
                    PERFORM public._refresh_female_level(v_woman);
                END IF;
            END IF;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications (appel) : %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_push_on_call ON public.call_sessions;
CREATE TRIGGER trg_push_on_call
AFTER INSERT OR UPDATE OF status ON public.call_sessions
FOR EACH ROW EXECUTE FUNCTION public._push_on_call();

-- ------------------------------------------------------------------------------
-- 6. MESSAGES : seulement si la personne n'a plus l'appli ouverte
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT;
    v_seen TIMESTAMPTZ;
    v_name TEXT;
BEGIN
    BEGIN
        -- Les lignes « Appel vidéo / Appel manqué » ont déjà leur notification d'appel
        IF COALESCE(NEW.message_type, 'text') NOT IN ('text', 'gift') OR NEW.receiver_id IS NULL OR NEW.receiver_id = NEW.sender_id THEN
            RETURN NULL;
        END IF;

        -- Appli ouverte (battement de présence toutes les 20 secondes) : pas de notification
        SELECT status, last_seen_at INTO v_status, v_seen FROM public.profiles WHERE id = NEW.receiver_id;
        IF v_status IS DISTINCT FROM 'offline' AND v_seen > NOW() - INTERVAL '45 seconds' THEN
            RETURN NULL;
        END IF;

        -- Au plus une notification par conversation et par minute
        IF EXISTS (SELECT 1 FROM public.push_outbox
                   WHERE user_id = NEW.receiver_id AND kind = 'message' AND ref_id = NEW.conversation_id::TEXT
                     AND created_at > NOW() - INTERVAL '60 seconds') THEN
            RETURN NULL;
        END IF;

        SELECT first_name INTO v_name FROM public.profiles WHERE id = NEW.sender_id;
        PERFORM public._push_enqueue(
            NEW.receiver_id, 'message',
            jsonb_build_object('name', v_name, 'conversation_id', NEW.conversation_id, 'gift', NEW.message_type = 'gift'),
            'msg-' || NEW.conversation_id::TEXT, NEW.conversation_id::TEXT, INTERVAL '1 day'
        );
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications (message) : %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_push_on_message ON public.messages;
CREATE TRIGGER trg_push_on_message
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public._push_on_message();

-- ------------------------------------------------------------------------------
-- 7. RETRAIT PAYÉ
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_on_withdrawal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
            PERFORM public._push_enqueue(
                NEW.user_id, 'withdrawal_paid',
                jsonb_build_object('withdrawal_id', NEW.id),
                'withdrawal-' || NEW.id::TEXT, NEW.id::TEXT, INTERVAL '3 days'
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications (retrait) : %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_push_on_withdrawal ON public.withdrawals;
CREATE TRIGGER trg_push_on_withdrawal
AFTER UPDATE OF status ON public.withdrawals
FOR EACH ROW EXECUTE FUNCTION public._push_on_withdrawal();

-- ------------------------------------------------------------------------------
-- 8. NOUVEAU NIVEAU (seulement quand il monte)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_on_level()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        IF NEW.level > (CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE COALESCE(OLD.level, 0) END) THEN
            PERFORM public._push_enqueue(
                NEW.user_id, 'level_up',
                jsonb_build_object('level', NEW.level),
                'level', NEW.level::TEXT, INTERVAL '3 days'
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications (niveau) : %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_push_on_level ON public.female_level_state;
CREATE TRIGGER trg_push_on_level
AFTER INSERT OR UPDATE OF level ON public.female_level_state
FOR EACH ROW EXECUTE FUNCTION public._push_on_level();

-- ------------------------------------------------------------------------------
-- 9. FONCTIONS DE L'APPLICATION (membre connecté)
-- ------------------------------------------------------------------------------
-- Enregistre l'appareil (appelé à chaque ouverture de l'appli quand les notifications sont autorisées)
CREATE OR REPLACE FUNCTION public.save_push_subscription(
    p_endpoint TEXT, p_p256dh TEXT, p_auth TEXT, p_lang TEXT DEFAULT NULL, p_user_agent TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_lang TEXT := lower(COALESCE(NULLIF(trim(p_lang), ''), 'fr'));
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR char_length(p_endpoint) > 1000
       OR p_p256dh IS NULL OR char_length(p_p256dh) NOT BETWEEN 20 AND 200
       OR p_auth IS NULL OR char_length(p_auth) NOT BETWEEN 8 AND 100 THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;
    IF v_lang !~ '^[a-z]{2,3}$' THEN
        v_lang := 'fr';
    END IF;

    -- Un appareil appartient au dernier compte connecté dessus
    INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, lang, user_agent)
    VALUES (v_uid, p_endpoint, p_p256dh, p_auth, v_lang, left(p_user_agent, 300))
    ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        lang = EXCLUDED.lang, user_agent = EXCLUDED.user_agent, updated_at = NOW();

    -- 10 appareils au plus par membre (les plus récents)
    DELETE FROM public.push_subscriptions
    WHERE user_id = v_uid
      AND id NOT IN (SELECT id FROM public.push_subscriptions WHERE user_id = v_uid
                     ORDER BY updated_at DESC LIMIT 10);
    RETURN TRUE;
END;
$$;

-- Retire l'appareil (déconnexion)
CREATE OR REPLACE FUNCTION public.delete_push_subscription(p_endpoint TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    DELETE FROM public.push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
    RETURN FOUND;
END;
$$;

-- Réglages de la page Notifications
CREATE OR REPLACE FUNCTION public.get_my_notification_settings()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_pref public.notification_preferences;
    v_gender TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    SELECT * INTO v_pref FROM public.notification_preferences WHERE user_id = v_uid;
    SELECT gender INTO v_gender FROM public.profiles WHERE id = v_uid;
    RETURN jsonb_build_object(
        'calls', COALESCE(v_pref.calls, TRUE),
        'messages', COALESCE(v_pref.messages, TRUE),
        'withdrawals', COALESCE(v_pref.withdrawals, TRUE),
        'levels', COALESCE(v_pref.levels, TRUE),
        'is_female', v_gender = 'female',
        'devices', (SELECT count(*) FROM public.push_subscriptions WHERE user_id = v_uid)
    );
END;
$$;

-- p_kind : 'calls', 'messages', 'withdrawals' ou 'levels'
CREATE OR REPLACE FUNCTION public.set_my_notification_setting(p_kind TEXT, p_enabled BOOLEAN)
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
    IF p_enabled IS NULL OR p_kind IS NULL OR p_kind NOT IN ('calls', 'messages', 'withdrawals', 'levels') THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;

    INSERT INTO public.notification_preferences AS n (user_id, calls, messages, withdrawals, levels, updated_at)
    VALUES (v_uid,
            CASE WHEN p_kind = 'calls' THEN p_enabled ELSE TRUE END,
            CASE WHEN p_kind = 'messages' THEN p_enabled ELSE TRUE END,
            CASE WHEN p_kind = 'withdrawals' THEN p_enabled ELSE TRUE END,
            CASE WHEN p_kind = 'levels' THEN p_enabled ELSE TRUE END,
            NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET calls = CASE WHEN p_kind = 'calls' THEN p_enabled ELSE n.calls END,
        messages = CASE WHEN p_kind = 'messages' THEN p_enabled ELSE n.messages END,
        withdrawals = CASE WHEN p_kind = 'withdrawals' THEN p_enabled ELSE n.withdrawals END,
        levels = CASE WHEN p_kind = 'levels' THEN p_enabled ELSE n.levels END,
        updated_at = NOW();

    RETURN public.get_my_notification_settings();
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. FONCTIONS DU SITE (rôle service seulement : clé secrète du serveur Vercel)
-- ------------------------------------------------------------------------------
-- Prend les notifications en attente (chacune une seule fois, même si deux envois tournent en même temps)
CREATE OR REPLACE FUNCTION public.push_claim_outbox(p_limit INTEGER DEFAULT 50)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rows JSONB;
BEGIN
    -- Trop tard (un appel qui ne sonne plus…) : abandonnée
    UPDATE public.push_outbox SET status = 'expired'
    WHERE status IN ('pending', 'sending') AND expires_at < NOW();
    -- Envoi interrompu depuis plus de 2 minutes : on réessaie (3 essais au plus)
    UPDATE public.push_outbox SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'pending' END
    WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL '2 minutes';
    -- Historique gardé 7 jours
    DELETE FROM public.push_outbox WHERE created_at < NOW() - INTERVAL '7 days';

    WITH picked AS (
        SELECT id FROM public.push_outbox
        WHERE status = 'pending'
        ORDER BY id
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
        FOR UPDATE SKIP LOCKED
    ), claimed AS (
        UPDATE public.push_outbox o
        SET status = 'sending', claimed_at = NOW(), attempts = o.attempts + 1
        FROM picked
        WHERE o.id = picked.id
        RETURNING o.*
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', c.id,
        'kind', c.kind,
        'data', c.data,
        'tag', c.tag,
        'expires_at', c.expires_at,
        'subscriptions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'lang', s.lang))
            FROM public.push_subscriptions s WHERE s.user_id = c.user_id
        ), '[]'::JSONB)
    ) ORDER BY c.id), '[]'::JSONB)
    INTO v_rows
    FROM claimed c;

    RETURN v_rows;
END;
$$;

-- Résultat de l'envoi : envoyées, à réessayer, appareils qui n'existent plus
CREATE OR REPLACE FUNCTION public.push_complete_outbox(
    p_sent BIGINT[], p_failed BIGINT[], p_gone_endpoints TEXT[], p_error TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sent INTEGER;
    v_failed INTEGER;
    v_gone INTEGER;
BEGIN
    UPDATE public.push_outbox SET status = 'sent', sent_at = NOW(), error = NULL
    WHERE id = ANY(COALESCE(p_sent, '{}')) AND status = 'sending';
    GET DIAGNOSTICS v_sent = ROW_COUNT;

    UPDATE public.push_outbox
    SET status = CASE WHEN attempts >= 3 OR expires_at < NOW() THEN 'failed' ELSE 'pending' END,
        error = left(p_error, 500)
    WHERE id = ANY(COALESCE(p_failed, '{}')) AND status = 'sending';
    GET DIAGNOSTICS v_failed = ROW_COUNT;

    DELETE FROM public.push_subscriptions WHERE endpoint = ANY(COALESCE(p_gone_endpoints, '{}'));
    GET DIAGNOSTICS v_gone = ROW_COUNT;

    RETURN jsonb_build_object('sent', v_sent, 'failed', v_failed, 'removed_devices', v_gone);
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. DROITS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._push_enqueue(UUID, TEXT, JSONB, TEXT, TEXT, INTERVAL) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_kick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_on_call() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_on_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_on_withdrawal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._push_on_level() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.save_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_push_subscription(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_notification_settings() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_my_notification_setting(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_push_subscription(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_notification_settings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_my_notification_setting(TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.push_claim_outbox(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_complete_outbox(BIGINT[], BIGINT[], TEXT[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_claim_outbox(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.push_complete_outbox(BIGINT[], BIGINT[], TEXT[], TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 12. VÉRIFICATION (une seule ligne : tout doit être à true)
-- ------------------------------------------------------------------------------
SELECT
    to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NOT NULL
        AND has_function_privilege('net.http_post(text,jsonb,jsonb,jsonb,integer)', 'EXECUTE') AS ok_pg_net,
    to_regclass('public.push_subscriptions') IS NOT NULL
        AND to_regclass('public.notification_preferences') IS NOT NULL
        AND to_regclass('public.push_outbox') IS NOT NULL AS ok_tables,
    (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN
        ('trg_push_kick', 'trg_push_on_call', 'trg_push_on_message', 'trg_push_on_withdrawal', 'trg_push_on_level')) = 5
        AS ok_declencheurs,
    (SELECT value #>> '{}' FROM public.app_config WHERE key = 'push_dispatch_url') ~ '^https://' AS ok_adresse_du_site,
    has_function_privilege('authenticated', 'public.save_push_subscription(text,text,text,text,text)', 'EXECUTE')
        AND has_function_privilege('authenticated', 'public.set_my_notification_setting(text,boolean)', 'EXECUTE')
        AND has_function_privilege('service_role', 'public.push_claim_outbox(integer)', 'EXECUTE')
        AND has_function_privilege('service_role', 'public.push_complete_outbox(bigint[],bigint[],text[],text)', 'EXECUTE')
        AS ok_fonctions,
    NOT has_function_privilege('authenticated', 'public.push_claim_outbox(integer)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.push_claim_outbox(integer)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public._push_enqueue(uuid,text,jsonb,text,text,interval)', 'EXECUTE')
        AND NOT has_function_privilege('anon', 'public.save_push_subscription(text,text,text,text,text)', 'EXECUTE')
        AND NOT has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT')
        AND NOT has_table_privilege('authenticated', 'public.push_outbox', 'SELECT')
        AND NOT has_table_privilege('anon', 'public.notification_preferences', 'SELECT') AS ok_droits;
