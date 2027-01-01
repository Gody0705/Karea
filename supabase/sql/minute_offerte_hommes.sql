-- ==============================================================================
-- KAREA - MINUTE D'APPEL OFFERTE AUX NOUVEAUX HOMMES
-- Fichier : supabase/sql/minute_offerte_hommes.sql
-- ------------------------------------------------------------------------------
-- Décisions du propriétaire (2027-01-01) :
--   - chaque nouvel homme a droit UNE SEULE FOIS à une minute d'appel gratuite, même sans tokens ;
--   - une seule fois par compte ET par appareil ;
--   - seulement les comptes créés après la mise en ligne (date fixée à la première exécution) ;
--   - la femme est payée normalement pour cette minute : c'est Karea qui paie ;
--   - au plus 10 minutes offertes par femme et par jour (réglable) ;
--   - accord pour modifier les 3 fonctions de facturation start_direct_call, _prepare_direct_call et
--     _call_bill_due, avec contrôle par empreinte md5 (relevé de production du 2027-01-01).
--
-- Ce que fait ce script :
--  1. Réglages app_config (Admin › Réglages), jamais écrasés s'ils existent déjà :
--       new_man_offers_since            date de mise en ligne (NOW() à la première exécution), commune
--                                       avec messages_accueil_femmes.sql ; ne se change plus ensuite ;
--       new_man_free_call_minutes       1 (de 0 à 5 ; 0 = coupé) ;
--       free_call_max_per_woman_per_day 10 (de 0 à 100, minutes offertes par femme et par jour,
--                                       heure de Kinshasa).
--  2. Table privée free_call_minutes : une ligne par homme qui a reçu sa minute (appel, femme, prix,
--     appareils de l'homme à ce moment-là). Gardée même si le compte est supprimé, pour que l'offre
--     reste « une seule fois par compte et par appareil ».
--  3. Qui a droit à la minute (_free_call_status, décidé par le serveur) : un homme, compte créé après
--     la mise en ligne, qui ne l'a jamais reçue, qui a au moins un appareil connu (user_devices), dont
--     aucun appareil n'a déjà servi à une minute offerte, et sur lequel aucun homme inscrit AVANT la mise
--     en ligne n'a de compte. Pour une femme donnée : ses minutes offertes du jour + la minute ≤ le plafond.
--  4. start_direct_call et _prepare_direct_call : l'homme qui n'a pas assez de tokens peut quand même
--     lancer l'appel s'il a droit à la minute. Plafond de la femme atteint : erreur
--     KAREA_FREE_CALL_WOMAN_LIMIT (l'appli proposera une autre femme). Sinon, le même refus qu'avant.
--  5. _call_bill_due : au décrochage d'un appel DIRECT lancé par un homme qui y a droit, la minute est
--     réservée (free_call_minutes). Pour cette minute : la femme reçoit sa part habituelle, la ligne
--     habituelle est écrite dans transactions (même prix, mêmes parts, type call_minute, description
--     « … (offerte par Karea) »), mais le solde de l'homme ne bouge pas. La minute suivante se paie comme
--     d'habitude : sans tokens, le serveur termine l'appel (comme aujourd'hui).
--  6. Fonctions pour l'appli : get_my_free_call() (l'homme a-t-il encore sa minute ?),
--     get_my_call_free_minutes(appel) (minutes offertes dans cet appel). Admin : admin_free_call_stats().
--
-- Ce qui ne change pas : les prix, les parts (female_share_percentage), les arrondis, le Hasard (jamais
-- offert), un appel lancé par une femme (jamais offert), un homme qui a des tokens et n'a plus droit à la
-- minute, les cadeaux, les niveaux, les tâches, le parrainage. Tant que la nouvelle appli n'est pas en ligne,
-- l'appli actuelle envoie l'homme sans tokens vers la boutique avant même d'appeler : rien ne change pour lui.
--
-- Garde-fous : le script s'arrête sans rien changer si une des 3 fonctions n'a plus le texte relevé en
-- production le 2027-01-01 (empreinte md5) ou s'il manque une table, une colonne ou une fonction.
-- On peut le relancer : il reconnaît ses propres fonctions (marque KAREA_FREE_CALL).
--
-- Ordre : après g3_facturation_serveur.sql et niveaux_femmes.sql. Si l'un d'eux est ré-exécuté, ré-exécuter
-- ce fichier ensuite (ils remettent leur version sans minute offerte ; le garde-fou les reconnaît).
-- Le script de recherche securite_recherche_abus_soldes_appels.sql lit free_call_minutes : il tourne après.
-- ==============================================================================

DO $guard$
DECLARE
    v_missing TEXT;
    v_fn RECORD;
    v_md5 TEXT;
BEGIN
    -- Tables et colonnes utilisées
    SELECT string_agg(x.s || '.' || x.t || '.' || x.c, ', ') INTO v_missing
    FROM (VALUES ('public', 'profiles', 'id'), ('public', 'profiles', 'gender'), ('public', 'profiles', 'created_at'),
                 ('public', 'profiles', 'first_name'), ('public', 'profiles', 'token_balance'),
                 ('public', 'profiles', 'earned_tokens'), ('public', 'profiles', 'in_call'), ('public', 'profiles', 'status'),
                 ('public', 'profiles', 'price_per_minute'), ('public', 'profiles', 'updated_at'),
                 ('public', 'call_sessions', 'id'), ('public', 'call_sessions', 'caller_id'),
                 ('public', 'call_sessions', 'receiver_id'), ('public', 'call_sessions', 'call_type'),
                 ('public', 'call_sessions', 'status'), ('public', 'call_sessions', 'price_per_minute'),
                 ('public', 'call_sessions', 'started_at'), ('public', 'call_sessions', 'channel_name'),
                 ('public', 'transactions', 'session_id'), ('public', 'transactions', 'payer_id'),
                 ('public', 'transactions', 'payee_id'), ('public', 'transactions', 'amount'),
                 ('public', 'transactions', 'payee_earnings'), ('public', 'transactions', 'platform_fee'),
                 ('public', 'transactions', 'type'), ('public', 'transactions', 'minute_number'),
                 ('public', 'transactions', 'description'), ('public', 'transactions', 'created_at'),
                 ('public', 'user_devices', 'user_id'), ('public', 'user_devices', 'device_id'),
                 ('public', 'token_purchases', 'user_id'), ('public', 'token_purchases', 'tokens'),
                 ('public', 'token_purchases', 'created_at'),
                 ('public', 'app_config', 'key'), ('public', 'app_config', 'value'),
                 ('public', 'app_config', 'description'), ('public', 'app_config', 'updated_at'),
                 ('auth', 'users', 'id'), ('auth', 'users', 'created_at')) AS x(s, t, c)
    WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                      JOIN pg_class r ON r.oid = a.attrelid
                      JOIN pg_namespace n ON n.oid = r.relnamespace
                      WHERE n.nspname = x.s AND r.relname = x.t AND a.attname = x.c
                        AND a.attnum > 0 AND NOT a.attisdropped);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Colonnes introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.female_call_price(uuid)', 'public._call_config_number(text)',
                      'public._call_paid_seconds(uuid,text)', 'public.is_admin()',
                      'public.accept_direct_call(uuid)', 'public.process_call_billing_tick(uuid,integer)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Fonctions introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.transactions'::regclass AND conname = 'transactions_type_check'
                     AND pg_get_constraintdef(oid) LIKE '%''call_minute''%') THEN
        RAISE EXCEPTION 'Le type call_minute n''est pas accepté par transactions. Script arrêté, rien n''a changé.';
    END IF;
    IF to_regclass('public.transactions_call_unit_once') IS NULL THEN
        RAISE EXCEPTION 'Index transactions_call_unit_once absent (G3 pas exécuté ?). Script arrêté, rien n''a changé.';
    END IF;

    -- Les 3 fonctions modifiées ont le texte relevé en production le 2027-01-01 (ou sont déjà celles de ce script)
    FOR v_fn IN
        SELECT * FROM (VALUES
            ('public.start_direct_call(uuid)', '41ebfc630608718e6828bd49428e2bbb'),
            ('public._prepare_direct_call()', '4855edb05aed6181d958ee5bcfc485e3'),
            ('public._call_bill_due(uuid)', 'fbc9a225cb61b4e9390c423212c25ac5')) AS x(sig, fp)
    LOOP
        IF to_regprocedure(v_fn.sig) IS NULL THEN
            RAISE EXCEPTION '% est introuvable. Script arrêté, rien n''a changé.', v_fn.sig;
        END IF;
        SELECT md5(regexp_replace(prosrc, '\s+', '', 'g')) INTO v_md5
        FROM pg_proc WHERE oid = to_regprocedure(v_fn.sig);
        IF v_md5 <> v_fn.fp AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure(v_fn.sig)
                                                AND prosecdef AND position('KAREA_FREE_CALL' IN prosrc) > 0) THEN
            RAISE EXCEPTION '% a changé depuis le relevé du 2027-01-01. Script arrêté, rien n''a changé. Envoie le résultat de : SELECT pg_get_functiondef(''%''::regprocedure);',
                v_fn.sig, v_fn.sig;
        END IF;
    END LOOP;
END
$guard$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. DATE DE MISE EN LIGNE (commune avec messages_accueil_femmes.sql, texte identique)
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
-- 2. RÉGLAGES DE LA MINUTE OFFERTE (contrôlés à chaque écriture, jamais écrasés)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_free_call_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
    v_max INTEGER;
BEGIN
    v_max := CASE NEW.key WHEN 'new_man_free_call_minutes' THEN 5 ELSE 100 END;
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : un nombre entier de minutes.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > v_max THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = format('Nombre entier de minutes, de 0 à %s (0 = coupé).', v_max);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_free_call_config ON public.app_config;
CREATE TRIGGER trg_validate_free_call_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('new_man_free_call_minutes', 'free_call_max_per_woman_per_day'))
EXECUTE FUNCTION public.validate_free_call_config();

INSERT INTO public.app_config (key, value, description) VALUES
    ('new_man_free_call_minutes', '1'::jsonb,
     'Minute offerte : minutes d''appel offertes une seule fois à chaque nouvel homme (par compte et par appareil), même sans tokens. La femme est payée normalement, Karea paie. 0 = coupé.'),
    ('free_call_max_per_woman_per_day', '10'::jsonb,
     'Minute offerte : minutes offertes au plus par femme et par jour (heure de Kinshasa). Au-delà, l''homme choisit une autre femme. 0 = plus aucune minute offerte.')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._free_call_setting()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN v IS NULL OR v < 0 OR v > 5 OR v <> trunc(v) THEN 0 ELSE v::INTEGER END
    FROM (SELECT public._call_config_number('new_man_free_call_minutes') AS v) s
$$;

CREATE OR REPLACE FUNCTION public._free_call_woman_cap()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN v IS NULL OR v < 0 OR v > 100 OR v <> trunc(v) THEN 0 ELSE v::INTEGER END
    FROM (SELECT public._call_config_number('free_call_max_per_woman_per_day') AS v) s
$$;

-- ------------------------------------------------------------------------------
-- 3. MINUTES OFFERTES (table privée : seules les fonctions du serveur la lisent)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.free_call_minutes (
    man_id UUID PRIMARY KEY,
    woman_id UUID,
    session_id UUID REFERENCES public.call_sessions(id) ON DELETE SET NULL,
    device_ids TEXT[] NOT NULL DEFAULT '{}',
    minutes INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 5),
    price_per_minute NUMERIC NOT NULL CHECK (price_per_minute >= 1),
    female_credits_per_minute NUMERIC NOT NULL CHECK (female_credits_per_minute >= 0),
    day_kinshasa DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.free_call_minutes IS
    'KAREA : minute d''appel offerte à un nouvel homme (une ligne par homme, gardée après la suppression du compte pour l''appareil). Lue et écrite seulement par les fonctions du serveur.';
CREATE UNIQUE INDEX IF NOT EXISTS free_call_minutes_session ON public.free_call_minutes (session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS free_call_minutes_woman_day ON public.free_call_minutes (woman_id, day_kinshasa);
CREATE INDEX IF NOT EXISTS free_call_minutes_devices ON public.free_call_minutes USING GIN (device_ids);
ALTER TABLE public.free_call_minutes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.free_call_minutes FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. QUI A DROIT À LA MINUTE (décidé par le serveur)
--    'off' réglage à 0, plafond par femme à 0 ou date absente · 'not_new' pas un homme ou compte d'avant la mise en ligne ·
--    'used' déjà reçue · 'no_device' aucun appareil connu · 'device_used' appareil qui a déjà servi ·
--    'device_old_account' appareil d'un homme inscrit avant la mise en ligne ·
--    'woman_limit' plafond du jour de cette femme atteint · 'ok'
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._free_call_status(p_man UUID, p_woman UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_minutes INTEGER := public._free_call_setting();
    v_cap INTEGER := public._free_call_woman_cap();
    v_since TIMESTAMPTZ := public._new_man_since();
    v_gender TEXT;
    v_created TIMESTAMPTZ;
    v_devices TEXT[];
    v_used INTEGER;
BEGIN
    -- Coupé : réglage à 0, plafond par femme à 0 (ou plus petit que la minute offerte), date absente
    IF v_minutes <= 0 OR v_cap < v_minutes OR v_since IS NULL THEN
        RETURN 'off';
    END IF;

    SELECT gender INTO v_gender FROM public.profiles WHERE id = p_man;
    v_created := public._new_man_created_at(p_man);
    IF v_gender IS DISTINCT FROM 'male' OR v_created IS NULL OR v_created < v_since THEN
        RETURN 'not_new';
    END IF;

    IF EXISTS (SELECT 1 FROM public.free_call_minutes WHERE man_id = p_man) THEN
        RETURN 'used';
    END IF;

    SELECT array_agg(DISTINCT device_id) INTO v_devices
    FROM public.user_devices WHERE user_id = p_man AND device_id IS NOT NULL AND device_id <> '';
    IF v_devices IS NULL THEN
        RETURN 'no_device';
    END IF;

    -- Appareil qui a déjà servi à une minute offerte (appareils gardés à ce moment-là, ou appareils actuels)
    IF EXISTS (SELECT 1 FROM public.free_call_minutes f WHERE f.device_ids && v_devices)
       OR EXISTS (SELECT 1 FROM public.free_call_minutes f
                  JOIN public.user_devices d ON d.user_id = f.man_id
                  WHERE d.device_id = ANY (v_devices)) THEN
        RETURN 'device_used';
    END IF;

    -- Appareil d'un homme déjà inscrit avant la mise en ligne (pas un nouvel homme)
    IF EXISTS (SELECT 1 FROM public.user_devices d
               JOIN public.profiles o ON o.id = d.user_id
               WHERE d.device_id = ANY (v_devices) AND d.user_id <> p_man AND o.gender = 'male'
                 AND public._new_man_created_at(o.id) < v_since) THEN
        RETURN 'device_old_account';
    END IF;

    IF p_woman IS NOT NULL THEN
        SELECT COALESCE(SUM(minutes), 0) INTO v_used FROM public.free_call_minutes
        WHERE woman_id = p_woman AND day_kinshasa = (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
        IF v_used + v_minutes > v_cap THEN
            RETURN 'woman_limit';
        END IF;
    END IF;

    RETURN 'ok';
END;
$$;

-- Réserve la minute pour cet appel (une seule fois) ; renvoie le nombre de minutes offertes, ou 0
CREATE OR REPLACE FUNCTION public._free_call_grant(p_session_id UUID, p_man UUID, p_woman UUID,
                                                   p_price NUMERIC, p_female_credits NUMERIC)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_minutes INTEGER;
BEGIN
    -- Une réservation à la fois (appareil partagé, plafond de la femme) ; c'est rare et très court
    PERFORM pg_advisory_xact_lock(hashtext('karea_free_call_grant'));

    IF public._free_call_status(p_man, p_woman) <> 'ok' THEN
        RETURN 0;
    END IF;
    v_minutes := public._free_call_setting();

    INSERT INTO public.free_call_minutes (man_id, woman_id, session_id, device_ids, minutes, price_per_minute,
                                          female_credits_per_minute, day_kinshasa)
    SELECT p_man, p_woman, p_session_id,
           COALESCE((SELECT array_agg(DISTINCT device_id) FROM public.user_devices WHERE user_id = p_man), '{}'),
           v_minutes, p_price, p_female_credits, (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE
    ON CONFLICT (man_id) DO NOTHING;
    IF NOT FOUND THEN
        RETURN 0;
    END IF;
    RETURN v_minutes;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. DÉBUT D'UN APPEL DIRECT : l'homme qui a droit à la minute peut appeler sans tokens
--    (texte de production du 2027-01-01, seul le contrôle du solde change)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_direct_call(p_callee_id UUID)
RETURNS public.call_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- KAREA_FREE_CALL : un nouvel homme qui a encore sa minute offerte peut appeler sans tokens.
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller public.profiles;
    v_callee public.profiles;
    v_session_id UUID := gen_random_uuid();
    v_session public.call_sessions;
    v_callee_rate INTEGER;
    v_required_tokens NUMERIC;
    v_free_status TEXT;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    IF v_caller_id = p_callee_id THEN
        RAISE EXCEPTION 'Vous ne pouvez pas vous appeler vous-même.';
    END IF;

    -- Verrouillage des deux lignes (caller et callee)
    PERFORM 1 FROM public.profiles
    WHERE id IN (v_caller_id, p_callee_id)
    ORDER BY id
    FOR UPDATE;

    SELECT * INTO v_caller FROM public.profiles WHERE id = v_caller_id;
    SELECT * INTO v_callee FROM public.profiles WHERE id = p_callee_id;

    IF v_caller.id IS NULL OR v_callee.id IS NULL THEN
        RAISE EXCEPTION 'Profil introuvable.';
    END IF;

    IF v_caller.gender = v_callee.gender THEN
        RAISE EXCEPTION 'Appel non autorisé.';
    END IF;

    IF v_caller.in_call THEN
        RAISE EXCEPTION 'Vous êtes déjà en appel.';
    END IF;

    IF v_callee.status <> 'online' THEN
        RAISE EXCEPTION 'Ce profil n''est pas en ligne.';
    END IF;

    IF v_callee.in_call THEN
        RAISE EXCEPTION 'Ce profil est déjà en appel.';
    END IF;

    -- Déterminer le tarif effectif de la femme (par paliers de 25 à 60)
    v_callee_rate := COALESCE(v_callee.price_per_minute, 25);
    IF v_callee_rate < 25 THEN
        v_callee_rate := 25;
    ELSIF v_callee_rate > 60 THEN
        v_callee_rate := 60;
    END IF;

    -- RÈGLE PRÉ-APPEL : L'homme doit avoir au moins 1 minute de tokens,
    -- sauf s'il a encore sa minute offerte (Karea paie la femme pour cette minute)
    v_required_tokens := v_callee_rate;
    IF v_caller.gender = 'male' AND COALESCE(v_caller.token_balance, 0) < v_required_tokens THEN
        v_free_status := public._free_call_status(v_caller_id, p_callee_id);
        IF v_free_status = 'woman_limit' THEN
            RAISE EXCEPTION 'KAREA_FREE_CALL_WOMAN_LIMIT';
        ELSIF v_free_status IS DISTINCT FROM 'ok' THEN
            RAISE EXCEPTION 'Solde insuffisant : vous devez posséder au moins % tokens pour 1 minute d''appel.', v_required_tokens;
        END IF;
    END IF;

    INSERT INTO public.call_sessions (
        id,
        caller_id,
        receiver_id,
        call_type,
        status,
        price_per_minute,
        channel_name,
        total_cost,
        female_earnings,
        platform_fee
    )
    VALUES (
        v_session_id,
        v_caller_id,
        p_callee_id,
        'direct',
        'ringing',
        v_callee_rate,
        'karea_' || v_session_id::text,
        0,
        0,
        0
    )
    RETURNING * INTO v_session;

    UPDATE public.profiles
    SET in_call = TRUE, updated_at = NOW()
    WHERE id IN (v_caller_id, p_callee_id);

    RETURN v_session;
END;
$$;

-- Déclencheur du début d'appel direct (texte de production du 2027-01-01, seul le contrôle du solde change)
CREATE OR REPLACE FUNCTION public._prepare_direct_call()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- KAREA_FREE_CALL : le contrôle du solde laisse passer l'homme qui a encore sa minute offerte.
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

    -- L'homme qui appelle doit pouvoir payer la première minute, sauf s'il a encore sa minute offerte
    IF v_caller_gender = 'male' AND COALESCE(v_caller_balance, 0) < NEW.price_per_minute
       AND public._free_call_status(NEW.caller_id, NEW.receiver_id) IS DISTINCT FROM 'ok' THEN
        RAISE EXCEPTION 'Solde insuffisant : vous devez posséder au moins % tokens pour 1 minute d''appel.', NEW.price_per_minute;
    END IF;

    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. FACTURATION (texte de production du 2027-01-01, G3) : la minute offerte est payée par Karea
--    Mêmes prix, mêmes parts, mêmes arrondis ; seul le solde de l'homme ne bouge pas pour cette minute.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._call_bill_due(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- KAREA_FREE_CALL : minute(s) offerte(s) par Karea au nouvel homme qui a lancé un appel direct.
DECLARE
    v_session public.call_sessions;
    v_caller public.profiles;
    v_receiver public.profiles;
    v_man public.profiles;
    v_woman public.profiles;
    v_elapsed INTEGER;
    v_intro NUMERIC;
    v_rate NUMERIC;
    v_pct NUMERIC;
    v_female_share BIGINT;
    v_platform_share BIGINT;
    v_unit_type TEXT;
    v_target INTEGER := 0;
    v_min INTEGER;
    v_short_at INTEGER;
    v_cost NUMERIC := 0;
    v_fem NUMERIC := 0;
    v_plat NUMERIC := 0;
    v_free INTEGER := 0;
BEGIN
    PERFORM set_config('karea.internal_billing', 'true', true);

    SELECT * INTO v_session FROM public.call_sessions WHERE id = p_session_id FOR UPDATE;
    IF v_session.id IS NULL OR v_session.status <> 'in_progress' OR v_session.started_at IS NULL THEN
        RETURN jsonb_build_object('billed', false);
    END IF;

    SELECT * INTO v_caller FROM public.profiles WHERE id = v_session.caller_id FOR UPDATE;
    SELECT * INTO v_receiver FROM public.profiles WHERE id = v_session.receiver_id FOR UPDATE;
    IF v_caller.gender = 'male' THEN
        v_man := v_caller;
        v_woman := v_receiver;
    ELSE
        v_man := v_receiver;
        v_woman := v_caller;
    END IF;

    v_elapsed := GREATEST(0, floor(EXTRACT(EPOCH FROM (NOW() - v_session.started_at))))::INTEGER;

    IF v_session.call_type = 'random' THEN
        -- Hasard : forfait de départ, puis une minute à 0:30, 1:30, 2:30… (tarifs d'app_config)
        v_intro := public._call_config_number('hasard_intro_price');
        v_rate := public._call_config_number('hasard_price_per_minute');
        v_pct := public._call_config_number('hasard_female_share_percentage');
        IF v_intro IS NULL OR v_intro < 1 OR v_intro <> trunc(v_intro)
           OR v_rate IS NULL OR v_rate < 1 OR v_rate <> trunc(v_rate)
           OR v_pct IS NULL OR v_pct < 0 OR v_pct > 100 THEN
            RAISE EXCEPTION 'KAREA_CALL_CONFIG_INVALID';
        END IF;
        v_unit_type := 'hasard_minute';

        IF NOT EXISTS (SELECT 1 FROM public.transactions
                       WHERE session_id = p_session_id AND type = 'hasard_intro') THEN
            IF COALESCE(v_man.token_balance, 0) < v_intro THEN
                v_short_at := 0;
            ELSE
                v_female_share := FLOOR(v_intro * (v_pct / 100.0))::BIGINT;
                v_platform_share := v_intro - v_female_share;

                UPDATE public.profiles SET token_balance = token_balance - v_intro, updated_at = NOW() WHERE id = v_man.id;
                UPDATE public.profiles SET earned_tokens = earned_tokens + v_female_share, updated_at = NOW() WHERE id = v_woman.id;

                INSERT INTO public.transactions (payer_id, payee_id, amount, payee_earnings, platform_fee, session_id, type, description)
                VALUES (v_man.id, v_woman.id, v_intro, v_female_share, v_platform_share, p_session_id, 'hasard_intro', 'Hasard : Forfait intro 30s');

                v_man.token_balance := v_man.token_balance - v_intro;
                v_woman.earned_tokens := v_woman.earned_tokens + v_female_share;
                v_cost := v_cost + v_intro;
                v_fem := v_fem + v_female_share;
                v_plat := v_plat + v_platform_share;
            END IF;
        END IF;

        IF v_short_at IS NULL AND v_elapsed >= public._hasard_intro_seconds() THEN
            v_target := ((v_elapsed - public._hasard_intro_seconds()) / 60) + 1;
        END IF;
        v_female_share := FLOOR(v_rate * (v_pct / 100.0))::BIGINT;
    ELSE
        -- Appel direct : une minute payée au début de chaque minute (prix fixé au début de l'appel)
        v_pct := public._call_config_number('female_share_percentage');
        IF v_pct IS NULL OR v_pct < 0 OR v_pct > 100 THEN
            RAISE EXCEPTION 'KAREA_CALL_CONFIG_INVALID';
        END IF;
        v_rate := COALESCE(v_session.price_per_minute, public.female_call_price(v_woman.id))::BIGINT;
        IF v_rate IS NULL OR v_rate < 1 THEN v_rate := public.female_call_price(v_woman.id); END IF;
        IF v_rate IS NULL OR v_rate < 1 THEN
            RAISE EXCEPTION 'KAREA_CALL_CONFIG_INVALID';
        END IF;
        v_unit_type := 'call_minute';
        v_target := (v_elapsed / 60) + 1;
        v_female_share := ROUND(v_rate * (v_pct / 100.0))::BIGINT;

        -- Minute offerte : seulement un appel lancé par l'homme ; réservée avant la 1re minute, une seule fois
        IF v_session.caller_id = v_man.id AND v_man.gender = 'male' THEN
            SELECT minutes INTO v_free FROM public.free_call_minutes
            WHERE session_id = p_session_id AND man_id = v_man.id;
            IF v_free IS NULL AND NOT EXISTS (SELECT 1 FROM public.transactions
                                              WHERE session_id = p_session_id AND type = 'call_minute') THEN
                v_free := public._free_call_grant(p_session_id, v_man.id, v_woman.id, v_rate, v_female_share);
            END IF;
            v_free := COALESCE(v_free, 0);
        END IF;
    END IF;
    v_platform_share := v_rate - v_female_share;

    FOR v_min IN 1..v_target LOOP
        IF NOT EXISTS (SELECT 1 FROM public.transactions
                       WHERE session_id = p_session_id AND minute_number = v_min AND type = v_unit_type) THEN
            -- Minute offerte : pas de contrôle du solde, le solde de l'homme ne bouge pas
            IF v_min > v_free AND COALESCE(v_man.token_balance, 0) < v_rate THEN
                v_short_at := v_min;
                EXIT;
            END IF;

            IF v_min > v_free THEN
                UPDATE public.profiles SET token_balance = token_balance - v_rate, updated_at = NOW() WHERE id = v_man.id;
            END IF;
            UPDATE public.profiles SET earned_tokens = earned_tokens + v_female_share, updated_at = NOW() WHERE id = v_woman.id;

            INSERT INTO public.transactions (payer_id, payee_id, amount, payee_earnings, platform_fee, session_id, minute_number, type, description)
            VALUES (v_man.id, v_woman.id, v_rate, v_female_share, v_platform_share, p_session_id, v_min, v_unit_type,
                    CASE WHEN v_unit_type = 'hasard_minute' THEN 'Hasard : Minute ' || v_min
                         WHEN v_min <= v_free THEN 'Minute ' || v_min || ' d''appel vidéo (offerte par Karea)'
                         ELSE 'Minute ' || v_min || ' d''appel vidéo' END);

            IF v_min > v_free THEN
                v_man.token_balance := v_man.token_balance - v_rate;
            END IF;
            v_woman.earned_tokens := v_woman.earned_tokens + v_female_share;
            v_cost := v_cost + v_rate;
            v_fem := v_fem + v_female_share;
            v_plat := v_plat + v_platform_share;
        END IF;
    END LOOP;

    UPDATE public.call_sessions
    SET duration_seconds = v_elapsed,
        total_cost = COALESCE(total_cost, 0) + v_cost,
        female_earnings = COALESCE(female_earnings, 0) + v_fem,
        platform_fee = COALESCE(platform_fee, 0) + v_plat,
        updated_at = NOW()
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
        'billed', true,
        'insufficient', v_short_at IS NOT NULL,
        'current_minute', v_short_at,
        'rate_per_minute', v_rate,
        'man_balance', v_man.token_balance,
        'woman_earnings', v_woman.earned_tokens,
        'elapsed_seconds', v_elapsed,
        'paid_seconds', public._call_paid_seconds(p_session_id, v_session.call_type),
        'free_minutes', v_free
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. POUR L'APPLI ET L'ADMIN
-- ------------------------------------------------------------------------------
-- L'homme connecté a-t-il encore sa minute offerte ? (sans la femme : le plafond est vu à l'appel)
CREATE OR REPLACE FUNCTION public.get_my_free_call()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_status TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;
    v_status := public._free_call_status(v_uid, NULL);
    RETURN jsonb_build_object(
        'available', v_status = 'ok',
        'minutes', CASE WHEN v_status = 'ok' THEN public._free_call_setting() ELSE 0 END,
        'reason', CASE WHEN v_status IN ('ok', 'used', 'off', 'no_device') THEN v_status ELSE 'not_eligible' END
    );
END;
$$;

-- Minutes offertes dans cet appel (0 si aucune), pour l'homme de l'appel seulement
CREATE OR REPLACE FUNCTION public.get_my_call_free_minutes(p_session_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT minutes FROM public.free_call_minutes
                     WHERE session_id = p_session_id AND man_id = auth.uid()), 0)
$$;

-- Admin › Finances : ce que coûte la minute offerte et ce qu'elle rapporte
CREATE OR REPLACE FUNCTION public.admin_free_call_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rate NUMERIC := public._call_config_number('withdrawal_rate_usd');
    v_today DATE := (NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE;
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    WITH billed AS (
        SELECT f.man_id, count(t.id) AS minutes, COALESCE(sum(t.amount), 0) AS tokens,
               COALESCE(sum(t.payee_earnings), 0) AS credits
        FROM public.free_call_minutes f
        JOIN public.transactions t ON t.session_id = f.session_id AND t.type = 'call_minute'
                                   AND t.minute_number <= f.minutes AND t.payer_id = f.man_id
        GROUP BY f.man_id
    ), bought AS (
        SELECT f.man_id, COALESCE(sum(tp.tokens), 0) AS tokens
        FROM public.free_call_minutes f
        JOIN public.token_purchases tp ON tp.user_id = f.man_id AND tp.created_at > f.created_at
        GROUP BY f.man_id
    ), recent AS (
        SELECT f.created_at, f.minutes, f.man_id, f.woman_id,
               COALESCE(pm.first_name, 'Compte supprimé') AS man_name,
               COALESCE(pw.first_name, 'Compte supprimé') AS woman_name,
               COALESCE(b.credits, 0) AS credits,
               (bo.man_id IS NOT NULL) AS bought_after
        FROM public.free_call_minutes f
        LEFT JOIN public.profiles pm ON pm.id = f.man_id
        LEFT JOIN public.profiles pw ON pw.id = f.woman_id
        LEFT JOIN billed b ON b.man_id = f.man_id
        LEFT JOIN bought bo ON bo.man_id = f.man_id
        ORDER BY f.created_at DESC
        LIMIT 20
    )
    SELECT jsonb_build_object(
        'settings', jsonb_build_object('minutes', public._free_call_setting(),
                                       'max_per_woman_per_day', public._free_call_woman_cap(),
                                       'since', public._new_man_since()),
        'granted', (SELECT count(*) FROM public.free_call_minutes),
        'granted_today', (SELECT count(*) FROM public.free_call_minutes WHERE day_kinshasa = v_today),
        'granted_d7', (SELECT count(*) FROM public.free_call_minutes WHERE created_at >= NOW() - INTERVAL '7 days'),
        'free_minutes', (SELECT COALESCE(sum(minutes), 0) FROM billed),
        'free_tokens', (SELECT COALESCE(sum(tokens), 0) FROM billed),
        'women_credits', (SELECT COALESCE(sum(credits), 0) FROM billed),
        'women_usd', CASE WHEN v_rate IS NULL THEN NULL
                          ELSE round((SELECT COALESCE(sum(credits), 0) FROM billed) * v_rate, 2) END,
        'buyers', (SELECT count(*) FROM bought),
        'buyers_tokens', (SELECT COALESCE(sum(tokens), 0) FROM bought),
        'recent', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                'created_at', r.created_at, 'minutes', r.minutes,
                                'man_id', r.man_id, 'man_name', r.man_name,
                                'woman_id', r.woman_id, 'woman_name', r.woman_name,
                                'credits', r.credits, 'bought_after', r.bought_after) ORDER BY r.created_at DESC)
                            FROM recent r), '[]'::JSONB)
    ) INTO v_result;
    RETURN v_result;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. DROITS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._lock_new_man_offers_since() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_free_call_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._new_man_since() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._new_man_created_at(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._free_call_setting() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._free_call_woman_cap() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._free_call_status(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._free_call_grant(UUID, UUID, UUID, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_bill_due(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.start_direct_call(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_direct_call(UUID) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_free_call() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_free_call() TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_call_free_minutes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_call_free_minutes(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_free_call_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_free_call_stats() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes oui/non doivent valoir true
-- ------------------------------------------------------------------------------
SELECT
    (SELECT bool_and(prosecdef AND position('KAREA_FREE_CALL' IN prosrc) > 0 AND 'search_path=public' = ANY (proconfig))
     FROM pg_proc WHERE oid IN ('public.start_direct_call(uuid)'::regprocedure, 'public._prepare_direct_call()'::regprocedure,
                               'public._call_bill_due(uuid)'::regprocedure)) AS trois_fonctions_avec_minute_offerte,
    (SELECT position('ROUND(v_rate * (v_pct / 100.0))' IN prosrc) > 0 AND position('female_share_percentage' IN prosrc) > 0
            AND position('hasard_intro_price' IN prosrc) > 0 AND position('v_min > v_free' IN prosrc) > 0
     FROM pg_proc WHERE oid = 'public._call_bill_due(uuid)'::regprocedure) AS memes_prix_et_memes_parts,
    (SELECT position('KAREA_FREE_CALL_WOMAN_LIMIT' IN prosrc) > 0 AND position('Solde insuffisant' IN prosrc) > 0
     FROM pg_proc WHERE oid = 'public.start_direct_call(uuid)'::regprocedure) AS refus_gardes,
    (EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_prepare_direct_call'
                AND tgrelid = 'public.call_sessions'::regclass AND tgenabled <> 'D')) AS declencheur_debut_appel_actif,
    (to_regclass('public.free_call_minutes') IS NOT NULL
     AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.free_call_minutes'::regclass)
     AND NOT has_table_privilege('authenticated', 'public.free_call_minutes', 'SELECT')
     AND NOT has_table_privilege('anon', 'public.free_call_minutes', 'SELECT')
     AND NOT has_table_privilege('authenticated', 'public.free_call_minutes', 'INSERT')) AS table_privee,
    (SELECT bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('_free_call_status', '_free_call_grant', '_free_call_setting',
                                                   '_free_call_woman_cap', '_new_man_since', '_new_man_created_at',
                                                   '_call_bill_due')) AS fonctions_internes_fermees,
    (has_function_privilege('authenticated', 'public.start_direct_call(uuid)', 'EXECUTE')
     AND has_function_privilege('authenticated', 'public.get_my_free_call()', 'EXECUTE')
     AND has_function_privilege('authenticated', 'public.get_my_call_free_minutes(uuid)', 'EXECUTE')
     AND has_function_privilege('authenticated', 'public.admin_free_call_stats()', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.start_direct_call(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.get_my_free_call()', 'EXECUTE')) AS fonctions_de_l_appli,
    (EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_lock_new_man_offers_since' AND tgrelid = 'public.app_config'::regclass)
     AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_validate_free_call_config' AND tgrelid = 'public.app_config'::regclass)) AS reglages_controles,
    (public._new_man_since() IS NOT NULL) AS date_de_mise_en_ligne_fixee,
    (SELECT count(*) = 0 FROM public.profiles p
     WHERE p.gender = 'male' AND public._new_man_created_at(p.id) < public._new_man_since()
       AND public._free_call_status(p.id, NULL) NOT IN ('not_new', 'off')) AS hommes_deja_inscrits_exclus,
    (SELECT to_char(public._new_man_since() AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI') || ' (Kinshasa)') AS mise_en_ligne,
    (SELECT public._free_call_setting() || ' min offerte(s) · ' || public._free_call_woman_cap() || ' min au plus par femme et par jour') AS reglages,
    (SELECT count(*) FROM public.free_call_minutes) AS minutes_deja_offertes,
    (SELECT count(*) FROM public.call_sessions WHERE status = 'in_progress') AS appels_en_cours;
