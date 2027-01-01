-- ==============================================================================
-- KAREA - MESSAGES D'ACCUEIL DES FEMMES ET RAPPEL DU PROFIL
-- Fichier : supabase/sql/messages_accueil_femmes.sql
-- ------------------------------------------------------------------------------
-- Décisions du propriétaire (2027-01-01) :
--   - chaque femme peut écrire son propre message d'accueil (ex. « Coucou, moi c'est Lydie, appelle-moi ! ») ;
--   - un nouvel homme (compte créé après la mise en ligne) reçoit ce message de quelques femmes en ligne ;
--     seules les femmes qui ont écrit leur message sont concernées ; le message est marqué « message d'accueil » ;
--   - 3 messages d'accueil au plus par homme, au total, jamais deux fois de la même femme ;
--   - par vagues : s'il n'y a pas assez de femmes en ligne à son arrivée, il reçoit le reste plus tard,
--     pendant ses 3 premiers jours ;
--   - tant qu'une femme n'a pas de bio ou pas de message d'accueil : bandeau dans son profil (appli) et
--     notification de rappel, au plus une fois par semaine ; pas d'interrupteur dans la page Notifications.
--
-- Ce que fait ce script :
--  1. La file des notifications accepte le type 'profile_reminder' (contrainte push_outbox_kind_check :
--     seul objet existant modifié, après contrôle de la liste exacte des types).
--  2. Réglages app_config (Admin › Réglages), jamais écrasés s'ils existent déjà :
--       new_man_offers_since          date de mise en ligne, commune avec minute_offerte_hommes.sql ;
--       welcome_msg_enabled           true ;
--       welcome_msg_max_per_man       3 (de 0 à 3 : jamais plus de 3) ;
--       welcome_msg_wave_minutes      10 (minutes au moins entre deux vagues, de 1 à 1440) ;
--       welcome_msg_new_man_days      3 (jours après la création du compte, de 1 à 30) ;
--       profile_reminder_enabled      false : SÉCURITÉ TECHNIQUE, pas un choix des femmes. L'envoi actuel des
--                                     notifications (site en ligne) ne connaît pas ce nouveau type ; on l'allume
--                                     dans Admin › Réglages seulement quand la nouvelle appli est en ligne ;
--       profile_reminder_interval_days 7 (au moins 7).
--  3. Tables privées : female_welcome_messages (le message de chaque femme, 200 caractères au plus),
--     welcome_message_deliveries (qui a reçu le message de qui : une fois par couple homme / femme),
--     profile_reminders (date du dernier rappel de chaque femme).
--  4. Colonne messages.is_welcome (faux par défaut). Seul le serveur peut la mettre à vrai : un membre qui
--     l'envoie à vrai est remis à faux par le déclencheur trg_messages_welcome_guard.
--  5. Fonctions pour l'appli : get_my_welcome_message(), set_my_welcome_message(texte) (femmes seulement,
--     même filtre des coordonnées que les messages, texte vide = supprimé), receive_my_welcome_messages()
--     (appelée par l'appli du nouvel homme : le serveur choisit les femmes et écrit les messages).
--  6. Rappel : _profile_reminder_run(), chaque jour à 17 h 30 (heure de Kinshasa) par pg_cron
--     (tâche karea_profile_reminders). Il ne fait rien tant que profile_reminder_enabled est coupé.
--  7. Admin : admin_get_welcome_message(femme), admin_clear_welcome_message(femme, motif) (rôle 'admin',
--     motif de 3 caractères, journal welcome_message_clear), admin_welcome_message_stats().
--
-- Qui envoie un message d'accueil : une femme vérifiée, pas bannie ni suspendue, en ligne depuis moins de
-- 60 s, qui accepte les appels vidéo, qui a écrit son message, qui ne l'a jamais envoyé à cet homme et qui
-- n'a pas déjà une discussion avec lui. Celles qui ne sont pas en appel passent d'abord, puis celles qui en
-- ont envoyé le moins depuis 24 h, puis au hasard. Le message est un vrai message de la discussion (texte),
-- gratuit comme tous les messages ; l'homme le lit et répond comme d'habitude.
--
-- Ce qui ne change pas : la facturation, les tokens, les cadeaux, les règles des messages, la tâche
-- « réponses » (un message d'accueil n'est pas une réponse), la purge des messages après quelques jours.
--
-- Garde-fous : le script s'arrête sans rien changer s'il manque une table, une colonne ou une fonction,
-- ou si la liste des types de notifications n'est pas celle attendue. On peut le relancer.
-- ==============================================================================

DO $guard$
DECLARE
    v_missing TEXT;
    v_def TEXT;
    v_count INTEGER;
    v_values TEXT[];
BEGIN
    SELECT string_agg(x.s || '.' || x.t || '.' || x.c, ', ') INTO v_missing
    FROM (VALUES ('public', 'profiles', 'id'), ('public', 'profiles', 'gender'), ('public', 'profiles', 'first_name'),
                 ('public', 'profiles', 'bio'), ('public', 'profiles', 'is_verified'),
                 ('public', 'profiles', 'is_profile_completed'), ('public', 'profiles', 'status'),
                 ('public', 'profiles', 'last_seen_at'), ('public', 'profiles', 'in_call'),
                 ('public', 'profiles', 'accepts_video_calls'), ('public', 'profiles', 'created_at'),
                 ('public', 'messages', 'id'), ('public', 'messages', 'conversation_id'), ('public', 'messages', 'sender_id'),
                 ('public', 'messages', 'receiver_id'), ('public', 'messages', 'content'), ('public', 'messages', 'message_type'),
                 ('public', 'messages', 'created_at'),
                 ('public', 'conversations', 'id'), ('public', 'conversations', 'man_id'), ('public', 'conversations', 'woman_id'),
                 ('public', 'call_sessions', 'caller_id'), ('public', 'call_sessions', 'receiver_id'),
                 ('public', 'call_sessions', 'created_at'), ('public', 'call_sessions', 'started_at'),
                 ('public', 'push_outbox', 'user_id'), ('public', 'push_outbox', 'kind'), ('public', 'push_outbox', 'data'),
                 ('public', 'push_outbox', 'tag'), ('public', 'push_outbox', 'ref_id'), ('public', 'push_outbox', 'expires_at'),
                 ('public', 'push_subscriptions', 'user_id'),
                 ('public', 'app_config', 'key'), ('public', 'app_config', 'value'), ('public', 'app_config', 'description'),
                 ('auth', 'users', 'id'), ('auth', 'users', 'created_at')) AS x(s, t, c)
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                      JOIN pg_class r ON r.oid = a.attrelid
                      JOIN pg_namespace n ON n.oid = r.relnamespace
                      WHERE n.nspname = x.s AND r.relname = x.t AND a.attname = x.c
                        AND a.attnum > 0 AND NOT a.attisdropped);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Colonnes introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    -- Une colonne is_welcome déjà là doit être celle de ce script
    IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.messages'::regclass AND attname = 'is_welcome'
                  AND NOT attisdropped AND (atttypid <> 'boolean'::regtype OR NOT attnotnull)) THEN
        RAISE EXCEPTION 'messages.is_welcome existe déjà avec une autre forme. Script arrêté, rien n''a changé.';
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_account_restricted(uuid)', 'public._admin_log(text,uuid,text,jsonb)',
                      'public._is_full_admin()', 'public.is_admin()', 'public._cf_find(text)',
                      'public._push_kick()']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Fonctions introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    -- Une seule discussion par couple homme / femme (utilisé pour ne jamais en créer une deuxième)
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.conversations'::regclass AND contype = 'u'
                     AND pg_get_constraintdef(oid) = 'UNIQUE (man_id, woman_id)') THEN
        RAISE EXCEPTION 'Contrainte UNIQUE (man_id, woman_id) absente de conversations. Script arrêté, rien n''a changé.';
    END IF;

    -- La file des notifications appelle le site à chaque ajout
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                   WHERE tgname = 'trg_push_kick' AND tgrelid = 'public.push_outbox'::regclass AND tgenabled <> 'D') THEN
        RAISE EXCEPTION 'Déclencheur trg_push_kick absent ou coupé sur push_outbox. Script arrêté, rien n''a changé.';
    END IF;

    -- Types de notifications : exactement ceux de la production (ou déjà avec 'profile_reminder')
    SELECT count(*) INTO v_count
    FROM pg_constraint c
    WHERE c.conrelid = 'public.push_outbox'::regclass AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ~ '\mkind\M';
    IF v_count <> 1 THEN
        RAISE EXCEPTION '% contraintes sur push_outbox.kind (1 attendue). Script arrêté, rien n''a changé.', v_count;
    END IF;
    SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_missing, v_def
    FROM pg_constraint c
    WHERE c.conrelid = 'public.push_outbox'::regclass AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ~ '\mkind\M';
    IF v_missing <> 'push_outbox_kind_check' OR v_def !~ '^CHECK \(\(kind = ANY \(ARRAY\[' THEN
        RAISE EXCEPTION 'Forme inattendue de la contrainte push_outbox.kind (% : %). Script arrêté, rien n''a changé.', v_missing, v_def;
    END IF;
    SELECT array_agg(m[1] ORDER BY m[1]) INTO v_values FROM regexp_matches(v_def, '''([a-z_]+)''', 'g') AS m;
    IF v_values IS DISTINCT FROM ARRAY['announcement', 'call', 'call_missed', 'level_up', 'message', 'withdrawal_paid']
       AND v_values IS DISTINCT FROM ARRAY['announcement', 'call', 'call_missed', 'level_up', 'message', 'profile_reminder', 'withdrawal_paid'] THEN
        RAISE EXCEPTION 'Types de notifications inattendus (%). Script arrêté, rien n''a changé.', v_def;
    END IF;
END
$guard$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. FILE DES NOTIFICATIONS : le type 'profile_reminder' est accepté
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.push_outbox'::regclass AND conname = 'push_outbox_kind_check'
                     AND pg_get_constraintdef(oid) LIKE '%''profile_reminder''%') THEN
        ALTER TABLE public.push_outbox DROP CONSTRAINT push_outbox_kind_check;
        ALTER TABLE public.push_outbox ADD CONSTRAINT push_outbox_kind_check
            CHECK (kind IN ('call', 'call_missed', 'message', 'withdrawal_paid', 'level_up', 'announcement', 'profile_reminder'));
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. DATE DE MISE EN LIGNE (commune avec minute_offerte_hommes.sql, texte identique)
--    Seuls les comptes créés après cette date sont des « nouveaux hommes ». Fixée une fois.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._lock_new_man_offers_since()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Date de mise en ligne attendue.';
    END IF;
    BEGIN
        PERFORM (NEW.value #>> '{}')::TIMESTAMPTZ;
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Date de mise en ligne illisible.';
    END;
    IF TG_OP = 'UPDATE' AND NEW.value IS DISTINCT FROM OLD.value
       AND current_setting('karea.internal_config', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING'
            USING DETAIL = 'La date de mise en ligne des offres aux nouveaux hommes est fixée une fois pour toutes.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lock_new_man_offers_since ON public.app_config;
CREATE TRIGGER trg_lock_new_man_offers_since
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key = 'new_man_offers_since')
EXECUTE FUNCTION public._lock_new_man_offers_since();

INSERT INTO public.app_config (key, value, description) VALUES
    ('new_man_offers_since', to_jsonb(to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
     'Nouveaux hommes : date de mise en ligne de la minute offerte et des messages d''accueil. Seuls les comptes créés après cette date sont concernés. Fixée une fois, ne se change pas.')
ON CONFLICT (key) DO NOTHING;

-- Date de mise en ligne (NULL si absente ou illisible : aucune offre)
CREATE OR REPLACE FUNCTION public._new_man_since()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v TEXT;
BEGIN
    SELECT value #>> '{}' INTO v FROM public.app_config
    WHERE key = 'new_man_offers_since' AND jsonb_typeof(value) = 'string';
    IF v IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN v::TIMESTAMPTZ;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

-- Date de création du compte (la plus ancienne entre le compte de connexion et le profil)
CREATE OR REPLACE FUNCTION public._new_man_created_at(p_user UUID)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT LEAST(u.created_at, p.created_at)
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    WHERE p.id = p_user
$$;

-- ------------------------------------------------------------------------------
-- 3. RÉGLAGES (contrôlés à chaque écriture, jamais écrasés)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_welcome_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
    v_min INTEGER;
    v_max INTEGER;
BEGIN
    IF NEW.key IN ('welcome_msg_enabled', 'profile_reminder_enabled') THEN
        IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : true (allumé) ou false (coupé).';
        END IF;
        RETURN NEW;
    END IF;

    v_min := CASE NEW.key WHEN 'welcome_msg_max_per_man' THEN 0 WHEN 'welcome_msg_wave_minutes' THEN 1
                          WHEN 'welcome_msg_new_man_days' THEN 1 ELSE 7 END;
    v_max := CASE NEW.key WHEN 'welcome_msg_max_per_man' THEN 3 WHEN 'welcome_msg_wave_minutes' THEN 1440
                          WHEN 'welcome_msg_new_man_days' THEN 30 ELSE 90 END;
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : un nombre entier.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;
    IF v_num <> trunc(v_num) OR v_num < v_min OR v_num > v_max THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = format('Nombre entier, de %s à %s.', v_min, v_max);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_welcome_config ON public.app_config;
CREATE TRIGGER trg_validate_welcome_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('welcome_msg_enabled', 'welcome_msg_max_per_man', 'welcome_msg_wave_minutes',
                  'welcome_msg_new_man_days', 'profile_reminder_enabled', 'profile_reminder_interval_days'))
EXECUTE FUNCTION public.validate_welcome_config();

INSERT INTO public.app_config (key, value, description) VALUES
    ('welcome_msg_enabled', 'true'::jsonb,
     'Messages d''accueil : un nouvel homme reçoit le message d''accueil de quelques femmes en ligne. false = coupé.'),
    ('welcome_msg_max_per_man', '3'::jsonb,
     'Messages d''accueil : nombre au plus par nouvel homme, au total (jamais deux fois la même femme). De 0 à 3.'),
    ('welcome_msg_wave_minutes', '10'::jsonb,
     'Messages d''accueil : minutes au moins entre deux vagues (s''il n''y avait pas assez de femmes en ligne à son arrivée).'),
    ('welcome_msg_new_man_days', '3'::jsonb,
     'Messages d''accueil : jours après la création de son compte pendant lesquels un nouvel homme peut encore en recevoir.'),
    ('profile_reminder_enabled', 'false'::jsonb,
     'Rappel du profil des femmes (bio ou message d''accueil vide) : notification au plus une fois par semaine. À allumer seulement quand la nouvelle appli est en ligne.'),
    ('profile_reminder_interval_days', '7'::jsonb,
     'Rappel du profil des femmes : jours au moins entre deux rappels (7 au moins).')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._welcome_setting_int(p_key TEXT, p_default INTEGER, p_min INTEGER, p_max INTEGER)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN v IS NULL OR v <> trunc(v) THEN p_default ELSE LEAST(p_max, GREATEST(p_min, v))::INTEGER END
    FROM (SELECT (SELECT CASE jsonb_typeof(value) WHEN 'number' THEN (value #>> '{}')::NUMERIC END
                  FROM public.app_config WHERE key = p_key) AS v) s
$$;

CREATE OR REPLACE FUNCTION public._welcome_setting_bool(p_key TEXT, p_default BOOLEAN)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT CASE jsonb_typeof(value)
                                WHEN 'boolean' THEN (value #>> '{}')::BOOLEAN
                                WHEN 'string' THEN lower(value #>> '{}') = 'true'
                            END
                     FROM public.app_config WHERE key = p_key), p_default)
$$;

-- ------------------------------------------------------------------------------
-- 4. TABLES (privées : seules les fonctions du serveur les lisent)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.female_welcome_messages (
    woman_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (char_length(btrim(body)) >= 2 AND char_length(body) <= 200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.female_welcome_messages IS
    'KAREA : message d''accueil écrit par chaque femme (get_my_welcome_message / set_my_welcome_message).';

CREATE TABLE IF NOT EXISTS public.welcome_message_deliveries (
    man_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    woman_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (man_id, woman_id)
);
COMMENT ON TABLE public.welcome_message_deliveries IS
    'KAREA : messages d''accueil envoyés (une fois par couple homme / femme, 3 au plus par homme).';
CREATE INDEX IF NOT EXISTS welcome_message_deliveries_woman ON public.welcome_message_deliveries (woman_id, created_at);
CREATE INDEX IF NOT EXISTS welcome_message_deliveries_man ON public.welcome_message_deliveries (man_id, created_at);

CREATE TABLE IF NOT EXISTS public.profile_reminders (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_sent_at TIMESTAMPTZ NOT NULL,
    sent_count INTEGER NOT NULL DEFAULT 1
);
COMMENT ON TABLE public.profile_reminders IS
    'KAREA : dernier rappel « complète ton profil » envoyé à chaque femme (au plus une fois par semaine).';

ALTER TABLE public.female_welcome_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_message_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.female_welcome_messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.welcome_message_deliveries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.profile_reminders FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. MARQUE « MESSAGE D'ACCUEIL » : seul le serveur peut la mettre
-- ------------------------------------------------------------------------------
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_welcome BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public._messages_welcome_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_setting('karea.internal_welcome', true) IS DISTINCT FROM 'true' THEN
        IF TG_OP = 'INSERT' THEN
            NEW.is_welcome := FALSE;
        ELSE
            NEW.is_welcome := OLD.is_welcome;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_welcome_guard ON public.messages;
CREATE TRIGGER trg_messages_welcome_guard
BEFORE INSERT OR UPDATE OF is_welcome ON public.messages
FOR EACH ROW EXECUTE FUNCTION public._messages_welcome_guard();

-- ------------------------------------------------------------------------------
-- 6. LE MESSAGE D'ACCUEIL DE LA FEMME (page Profil)
-- ------------------------------------------------------------------------------
-- Son message, et ce qui manque à son profil ('bio', 'welcome', 'both' ou null) pour le bandeau
CREATE OR REPLACE FUNCTION public.get_my_welcome_message()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_gender TEXT;
    v_no_bio BOOLEAN;
    v_w public.female_welcome_messages;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;
    SELECT gender, NULLIF(btrim(COALESCE(bio, '')), '') IS NULL INTO v_gender, v_no_bio
    FROM public.profiles WHERE id = v_uid;
    IF v_gender IS DISTINCT FROM 'female' THEN
        RETURN jsonb_build_object('body', NULL, 'max_length', 200, 'missing', NULL);
    END IF;
    SELECT * INTO v_w FROM public.female_welcome_messages WHERE woman_id = v_uid;
    RETURN jsonb_build_object(
        'body', v_w.body,
        'updated_at', v_w.updated_at,
        'max_length', 200,
        'missing', CASE WHEN v_no_bio AND v_w.woman_id IS NULL THEN 'both'
                        WHEN v_no_bio THEN 'bio'
                        WHEN v_w.woman_id IS NULL THEN 'welcome' END
    );
END;
$$;

-- Écrire (ou effacer avec un texte vide) son message d'accueil : femmes seulement
CREATE OR REPLACE FUNCTION public.set_my_welcome_message(p_body TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_body TEXT := btrim(regexp_replace(COALESCE(p_body, ''), '\s+', ' ', 'g'));
    v_kind TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND gender = 'female') THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;

    IF v_body = '' THEN
        DELETE FROM public.female_welcome_messages WHERE woman_id = v_uid;
        RETURN public.get_my_welcome_message();
    END IF;
    IF char_length(v_body) < 2 OR char_length(v_body) > 200 THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;

    -- Même filtre des coordonnées que les messages (numéros, e-mails, liens, pseudos…)
    IF COALESCE((SELECT value #>> '{}' FROM public.app_config WHERE key = 'contact_filter_enabled'), 'true') <> 'false' THEN
        v_kind := public._cf_find(v_body);
        IF v_kind IS NOT NULL THEN
            RAISE EXCEPTION 'KAREA_CONTACT_BLOCKED' USING ERRCODE = 'P0001', HINT = v_kind;
        END IF;
    END IF;

    INSERT INTO public.female_welcome_messages (woman_id, body)
    VALUES (v_uid, v_body)
    ON CONFLICT (woman_id) DO UPDATE SET body = EXCLUDED.body, updated_at = NOW();

    RETURN public.get_my_welcome_message();
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. LE NOUVEL HOMME REÇOIT LES MESSAGES D'ACCUEIL (par vagues, décidé par le serveur)
--    Appelée par l'appli de l'homme (à l'ouverture et de temps en temps) : rien n'est choisi par le téléphone.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.receive_my_welcome_messages()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_me public.profiles;
    v_since TIMESTAMPTZ := public._new_man_since();
    v_max INTEGER := public._welcome_setting_int('welcome_msg_max_per_man', 3, 0, 3);
    v_days INTEGER := public._welcome_setting_int('welcome_msg_new_man_days', 3, 1, 30);
    v_wave INTEGER := public._welcome_setting_int('welcome_msg_wave_minutes', 10, 1, 1440);
    v_created TIMESTAMPTZ;
    v_done INTEGER;
    v_last TIMESTAMPTZ;
    v_left INTEGER;
    v_w RECORD;
    v_conv UUID;
    v_msg UUID;
    v_new INTEGER := 0;
    v_convs UUID[] := '{}';
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_me FROM public.profiles WHERE id = v_uid;
    IF v_me.id IS NULL OR v_me.gender IS DISTINCT FROM 'male' THEN
        RETURN jsonb_build_object('delivered', 0, 'total', 0, 'reason', 'not_male');
    END IF;
    IF NOT public._welcome_setting_bool('welcome_msg_enabled', TRUE) OR v_max <= 0 OR v_since IS NULL THEN
        RETURN jsonb_build_object('delivered', 0, 'total', 0, 'reason', 'off');
    END IF;
    v_created := public._new_man_created_at(v_uid);
    IF v_created IS NULL OR v_created < v_since THEN
        RETURN jsonb_build_object('delivered', 0, 'total', 0, 'reason', 'not_new');
    END IF;
    IF NOW() > v_created + make_interval(days => v_days) THEN
        RETURN jsonb_build_object('delivered', 0, 'total', 0, 'reason', 'window_over');
    END IF;
    IF v_me.is_profile_completed IS NOT TRUE OR public.is_account_restricted(v_uid) THEN
        RETURN jsonb_build_object('delivered', 0, 'total', 0, 'reason', 'not_ready');
    END IF;

    -- Une vague à la fois pour cet homme (deux onglets ouverts en même temps)
    PERFORM pg_advisory_xact_lock(hashtext('karea_welcome'), hashtext(v_uid::TEXT));

    SELECT count(*), max(created_at) INTO v_done, v_last
    FROM public.welcome_message_deliveries WHERE man_id = v_uid;
    IF v_done >= v_max THEN
        RETURN jsonb_build_object('delivered', 0, 'total', v_done, 'reason', 'done');
    END IF;
    IF v_last IS NOT NULL AND v_last > NOW() - make_interval(mins => v_wave) THEN
        RETURN jsonb_build_object('delivered', 0, 'total', v_done, 'reason', 'wait',
                                  'next_at', v_last + make_interval(mins => v_wave));
    END IF;
    v_left := v_max - v_done;

    FOR v_w IN
        SELECT p.id, w.body
        FROM public.profiles p
        JOIN public.female_welcome_messages w ON w.woman_id = p.id
        WHERE p.gender = 'female'
          AND p.is_verified IS TRUE
          AND p.status = 'online'
          AND p.last_seen_at > NOW() - INTERVAL '60 seconds'
          AND p.accepts_video_calls IS NOT FALSE
          AND NOT public.is_account_restricted(p.id)
          AND NOT EXISTS (SELECT 1 FROM public.welcome_message_deliveries d WHERE d.man_id = v_uid AND d.woman_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM public.conversations c WHERE c.man_id = v_uid AND c.woman_id = p.id)
        ORDER BY COALESCE(p.in_call, FALSE),
                 (SELECT count(*) FROM public.welcome_message_deliveries d2
                  WHERE d2.woman_id = p.id AND d2.created_at > NOW() - INTERVAL '24 hours'),
                 random()
        LIMIT v_left * 3
    LOOP
        EXIT WHEN v_new >= v_left;
        BEGIN
            v_conv := NULL;
            INSERT INTO public.conversations (man_id, woman_id)
            VALUES (v_uid, v_w.id)
            ON CONFLICT (man_id, woman_id) DO NOTHING
            RETURNING id INTO v_conv;

            IF v_conv IS NOT NULL THEN
                PERFORM set_config('karea.internal_welcome', 'true', true);
                INSERT INTO public.messages (conversation_id, sender_id, receiver_id, content, message_type, is_welcome)
                VALUES (v_conv, v_w.id, v_uid, v_w.body, 'text', TRUE)
                RETURNING id INTO v_msg;
                PERFORM set_config('karea.internal_welcome', '', true);

                INSERT INTO public.welcome_message_deliveries (man_id, woman_id, message_id, conversation_id)
                VALUES (v_uid, v_w.id, v_msg, v_conv);
                v_new := v_new + 1;
                v_convs := array_append(v_convs, v_conv);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            -- Message refusé par une règle des messages (filtre, compte…) : on passe à la femme suivante
            PERFORM set_config('karea.internal_welcome', '', true);
        END;
    END LOOP;

    RETURN jsonb_build_object(
        'delivered', v_new,
        'total', v_done + v_new,
        'reason', CASE WHEN v_new > 0 THEN 'ok' ELSE 'no_candidate' END,
        'conversations', to_jsonb(v_convs)
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RAPPEL « COMPLÈTE TON PROFIL » (bio ou message d'accueil vide), au plus une fois par semaine
--    Femmes vérifiées, pas bannies ni suspendues, qui ont un appareil pour les notifications et qui ne
--    sont pas dans l'appli à ce moment-là (elles voient alors le bandeau). Même jour de la semaine
--    (heure de Kinshasa) au plus tôt pour le rappel suivant.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._profile_reminder_run()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := public._welcome_setting_int('profile_reminder_interval_days', 7, 7, 90);
    v_today DATE := (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
    v_ids UUID[];
    v_missing TEXT[];
    v_total INTEGER;
    v_i INTEGER := 1;
    v_chunk CONSTANT INTEGER := 200;
BEGIN
    IF NOT public._welcome_setting_bool('profile_reminder_enabled', FALSE) THEN
        RETURN 0;
    END IF;

    SELECT array_agg(x.id ORDER BY x.id), array_agg(x.missing ORDER BY x.id) INTO v_ids, v_missing
    FROM (
        SELECT f.id,
               CASE WHEN f.no_bio AND f.no_welcome THEN 'both' WHEN f.no_bio THEN 'bio' ELSE 'welcome' END AS missing
        FROM (SELECT p.id, p.status, p.last_seen_at,
                     NULLIF(btrim(COALESCE(p.bio, '')), '') IS NULL AS no_bio,
                     NOT EXISTS (SELECT 1 FROM public.female_welcome_messages w WHERE w.woman_id = p.id) AS no_welcome
              FROM public.profiles p
              WHERE p.gender = 'female' AND p.is_verified IS TRUE) f
        WHERE (f.no_bio OR f.no_welcome)
          AND NOT public.is_account_restricted(f.id)
          AND NOT (f.status IS DISTINCT FROM 'offline' AND COALESCE(f.last_seen_at > NOW() - INTERVAL '60 seconds', FALSE))
          AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = f.id)
          AND NOT EXISTS (SELECT 1 FROM public.profile_reminders r
                          WHERE r.user_id = f.id
                            AND (r.last_sent_at AT TIME ZONE 'Africa/Kinshasa')::DATE > v_today - v_days)
    ) x;

    v_total := COALESCE(array_length(v_ids, 1), 0);

    -- Par paquets de 200 : chaque ajout appelle le site une fois (trg_push_kick)
    WHILE v_i <= v_total LOOP
        INSERT INTO public.push_outbox (user_id, kind, data, tag, ref_id, expires_at)
        SELECT u, 'profile_reminder', jsonb_build_object('missing', m), 'profile_reminder', NULL, NOW() + INTERVAL '1 day'
        FROM unnest(v_ids[v_i:v_i + v_chunk - 1], v_missing[v_i:v_i + v_chunk - 1]) AS x(u, m);
        v_i := v_i + v_chunk;
    END LOOP;

    IF v_total > 0 THEN
        INSERT INTO public.profile_reminders (user_id, last_sent_at, sent_count)
        SELECT u, NOW(), 1 FROM unnest(v_ids) AS u
        ON CONFLICT (user_id) DO UPDATE
        SET last_sent_at = EXCLUDED.last_sent_at, sent_count = public.profile_reminders.sent_count + 1;
    END IF;

    RETURN v_total;
END;
$$;

-- Chaque jour à 16 h 30 UTC = 17 h 30 à Kinshasa, si le planificateur pg_cron est actif
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'karea_profile_reminders'$q$;
        EXECUTE $q$SELECT cron.schedule('karea_profile_reminders', '30 16 * * *', 'SELECT public._profile_reminder_run()')$q$;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. ADMIN (fiche d'une femme, Réglages, Finances)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_welcome_message(p_user UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_w public.female_welcome_messages;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_w FROM public.female_welcome_messages WHERE woman_id = p_user;
    RETURN jsonb_build_object(
        'body', v_w.body,
        'updated_at', v_w.updated_at,
        'deliveries', (SELECT count(*) FROM public.welcome_message_deliveries WHERE woman_id = p_user),
        'deliveries_d7', (SELECT count(*) FROM public.welcome_message_deliveries
                          WHERE woman_id = p_user AND created_at >= NOW() - INTERVAL '7 days'),
        'last_reminder_at', (SELECT last_sent_at FROM public.profile_reminders WHERE user_id = p_user)
    );
END;
$$;

-- Effacer le message d'accueil d'une femme (texte déplacé…) : rôle 'admin', motif obligatoire, journal
CREATE OR REPLACE FUNCTION public.admin_clear_welcome_message(p_user UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_old TEXT;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF char_length(v_reason) < 3 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    DELETE FROM public.female_welcome_messages WHERE woman_id = p_user RETURNING body INTO v_old;
    IF v_old IS NULL THEN
        RAISE EXCEPTION 'KAREA_NOT_FOUND';
    END IF;
    PERFORM public._admin_log('welcome_message_clear', p_user, v_reason, jsonb_build_object('body', v_old));
    RETURN public.admin_get_welcome_message(p_user);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_welcome_message_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    WITH d AS (
        SELECT d.*,
               EXISTS (SELECT 1 FROM public.call_sessions cs
                       WHERE cs.caller_id = d.man_id AND cs.receiver_id = d.woman_id AND cs.created_at > d.created_at) AS called,
               EXISTS (SELECT 1 FROM public.call_sessions cs
                       WHERE cs.caller_id = d.man_id AND cs.receiver_id = d.woman_id AND cs.created_at > d.created_at
                         AND cs.started_at IS NOT NULL) AS answered,
               EXISTS (SELECT 1 FROM public.messages m
                       WHERE m.conversation_id = d.conversation_id AND m.sender_id = d.man_id
                         AND m.created_at > d.created_at) AS replied
        FROM public.welcome_message_deliveries d
    ), women AS (
        SELECT p.id,
               NULLIF(btrim(COALESCE(p.bio, '')), '') IS NULL AS no_bio,
               NOT EXISTS (SELECT 1 FROM public.female_welcome_messages w WHERE w.woman_id = p.id) AS no_welcome
        FROM public.profiles p
        WHERE p.gender = 'female' AND p.is_verified IS TRUE
    ), recent AS (
        SELECT d.created_at, d.man_id, d.woman_id, d.called, d.answered, d.replied,
               COALESCE(pm.first_name, '?') AS man_name, COALESCE(pw.first_name, '?') AS woman_name
        FROM d
        LEFT JOIN public.profiles pm ON pm.id = d.man_id
        LEFT JOIN public.profiles pw ON pw.id = d.woman_id
        ORDER BY d.created_at DESC
        LIMIT 20
    )
    SELECT jsonb_build_object(
        'settings', jsonb_build_object(
            'enabled', public._welcome_setting_bool('welcome_msg_enabled', TRUE),
            'max_per_man', public._welcome_setting_int('welcome_msg_max_per_man', 3, 0, 3),
            'wave_minutes', public._welcome_setting_int('welcome_msg_wave_minutes', 10, 1, 1440),
            'new_man_days', public._welcome_setting_int('welcome_msg_new_man_days', 3, 1, 30),
            'reminder_enabled', public._welcome_setting_bool('profile_reminder_enabled', FALSE),
            'reminder_interval_days', public._welcome_setting_int('profile_reminder_interval_days', 7, 7, 90),
            'since', public._new_man_since()),
        'women_with_message', (SELECT count(*) FROM public.female_welcome_messages),
        'verified_women', (SELECT count(*) FROM women),
        'verified_women_with_message', (SELECT count(*) FROM women WHERE NOT no_welcome),
        'verified_women_without_bio', (SELECT count(*) FROM women WHERE no_bio),
        'deliveries', (SELECT count(*) FROM d),
        'deliveries_d7', (SELECT count(*) FROM d WHERE created_at >= NOW() - INTERVAL '7 days'),
        'men_reached', (SELECT count(DISTINCT man_id) FROM d),
        'called', (SELECT count(*) FROM d WHERE called),
        'answered', (SELECT count(*) FROM d WHERE answered),
        'replied', (SELECT count(*) FROM d WHERE replied),
        'reminders_sent', (SELECT COALESCE(sum(sent_count), 0) FROM public.profile_reminders),
        'reminders_d7', (SELECT count(*) FROM public.profile_reminders WHERE last_sent_at >= NOW() - INTERVAL '7 days'),
        'recent', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                'created_at', r.created_at, 'man_id', r.man_id, 'man_name', r.man_name,
                                'woman_id', r.woman_id, 'woman_name', r.woman_name,
                                'called', r.called, 'answered', r.answered, 'replied', r.replied) ORDER BY r.created_at DESC)
                            FROM recent r), '[]'::JSONB)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. DROITS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._lock_new_man_offers_since() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_welcome_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._new_man_since() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._new_man_created_at(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_setting_int(TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._welcome_setting_bool(TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._messages_welcome_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._profile_reminder_run() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_welcome_message() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_welcome_message() TO authenticated;
REVOKE ALL ON FUNCTION public.set_my_welcome_message(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_welcome_message(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.receive_my_welcome_messages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_my_welcome_messages() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_get_welcome_message(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_welcome_message(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_clear_welcome_message(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_clear_welcome_message(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_welcome_message_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_welcome_message_stats() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes oui/non doivent valoir true
-- ------------------------------------------------------------------------------
SELECT
    (SELECT pg_get_constraintdef(oid) LIKE '%''profile_reminder''%' AND pg_get_constraintdef(oid) LIKE '%''announcement''%'
            AND pg_get_constraintdef(oid) LIKE '%''call''%'
     FROM pg_constraint WHERE conrelid = 'public.push_outbox'::regclass AND conname = 'push_outbox_kind_check') AS type_de_notification_accepte,
    (SELECT bool_and(c.relrowsecurity AND NOT has_table_privilege('authenticated', c.oid, 'SELECT')
                     AND NOT has_table_privilege('anon', c.oid, 'SELECT')
                     AND NOT has_table_privilege('authenticated', c.oid, 'INSERT'))
     FROM pg_class c
     WHERE c.oid IN (to_regclass('public.female_welcome_messages'), to_regclass('public.welcome_message_deliveries'),
                     to_regclass('public.profile_reminders'))
     HAVING count(*) = 3) AS tables_privees,
    (EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.messages'::regclass AND attname = 'is_welcome'
                AND atttypid = 'boolean'::regtype AND attnotnull AND NOT attisdropped)
     AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_messages_welcome_guard'
                    AND tgrelid = 'public.messages'::regclass AND tgenabled <> 'D')) AS marque_accueil_protegee,
    (SELECT bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('_profile_reminder_run', '_welcome_setting_int', '_welcome_setting_bool',
                                                   '_messages_welcome_guard', '_new_man_since', '_new_man_created_at',
                                                   'validate_welcome_config', '_lock_new_man_offers_since')) AS fonctions_internes_fermees,
    (SELECT bool_and(p.prosecdef AND 'search_path=public' = ANY (p.proconfig)
                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('get_my_welcome_message', 'set_my_welcome_message', 'receive_my_welcome_messages',
                                                   'admin_get_welcome_message', 'admin_clear_welcome_message',
                                                   'admin_welcome_message_stats')
     HAVING count(*) = 6) AS fonctions_de_l_appli,
    (EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_lock_new_man_offers_since' AND tgrelid = 'public.app_config'::regclass)
     AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_validate_welcome_config' AND tgrelid = 'public.app_config'::regclass)
     AND (SELECT count(*) = 6 FROM public.app_config
          WHERE key IN ('welcome_msg_enabled', 'welcome_msg_max_per_man', 'welcome_msg_wave_minutes',
                        'welcome_msg_new_man_days', 'profile_reminder_enabled', 'profile_reminder_interval_days'))) AS reglages_presents,
    (public._new_man_since() IS NOT NULL) AS date_de_mise_en_ligne_fixee,
    (CASE WHEN to_regclass('cron.job') IS NULL THEN FALSE
          ELSE (xpath('/row/n/text()', query_to_xml(
                    'SELECT count(*) AS n FROM cron.job WHERE jobname = ''karea_profile_reminders'' AND schedule = ''30 16 * * *''',
                    false, true, '')))[1]::TEXT = '1' END) AS rappel_planifie,
    (SELECT public._welcome_setting_int('welcome_msg_max_per_man', 3, 0, 3) || ' message(s) au plus par homme · vague toutes les '
            || public._welcome_setting_int('welcome_msg_wave_minutes', 10, 1, 1440) || ' min · pendant '
            || public._welcome_setting_int('welcome_msg_new_man_days', 3, 1, 30) || ' jours · rappels '
            || CASE WHEN public._welcome_setting_bool('profile_reminder_enabled', FALSE) THEN 'allumés' ELSE 'coupés (à allumer après la nouvelle appli)' END
            || ' (tous les ' || public._welcome_setting_int('profile_reminder_interval_days', 7, 7, 90) || ' jours au plus)') AS reglages,
    (SELECT to_char(public._new_man_since() AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI') || ' (Kinshasa)') AS mise_en_ligne,
    (SELECT count(*) FROM public.female_welcome_messages) AS femmes_avec_message,
    (SELECT count(*) FROM public.profiles WHERE gender = 'female' AND is_verified IS TRUE
        AND NULLIF(btrim(COALESCE(bio, '')), '') IS NULL) AS femmes_verifiees_sans_bio,
    (SELECT count(*) FROM public.welcome_message_deliveries) AS messages_accueil_envoyes;
