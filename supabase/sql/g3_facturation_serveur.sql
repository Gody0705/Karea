-- ==============================================================================
-- KAREA - G3 : la durée facturée est mesurée par le serveur, plus par le téléphone
-- ------------------------------------------------------------------------------
-- Audit de sécurité du 2026-12-24, faille G3. Construit sur les textes de production
-- relevés le 2026-12-26 (étape 1). Décisions du propriétaire du 2026-12-26 :
--   D1 : chaque minute commencée est payée une seule fois. Plus de 5 secondes au décrochage,
--        plus de secondes facturées en plus à la fin. Le Hasard lit ses tarifs dans app_config.
--   D2 : le nettoyage fait par la recherche Hasard est corrigé.
--   D3 : tant que l'homme n'a envoyé aucun battement dans un appel (appli actuelle, Hasard lancé
--        par une femme), le battement de l'autre personne facture, toujours avec l'horloge du serveur.
--
-- Ce que fait ce script :
--  1. process_call_billing_tick (même nom, mêmes paramètres : l'appli actuelle continue de marcher) :
--     le nombre de secondes envoyé par l'appli n'est plus lu. Le serveur compte depuis le décrochage
--     (started_at). Le battement de l'homme facture ce qui est dû ; celui de la femme est un signe de
--     vie. Rien n'est facturé pendant la sonnerie. Une minute que l'homme ne peut pas payer : le
--     serveur termine l'appel.
--  2. Présence : table privée call_presence (dernier battement de chaque personne, jamais diffusée
--     en temps réel). Si l'autre personne n'a plus donné signe de vie depuis call_absence_seconds
--     (45 s), l'appel est terminé sans facturer la minute suivante. Une personne qui n'a jamais
--     envoyé de battement (appli actuelle) n'est pas concernée.
--  3. accept_direct_call : au décrochage, le serveur facture tout de suite la première minute
--     (appel direct) ou le forfait de départ (Hasard). Plus de ligne « call_pickup ».
--  4. end_direct_call : plus de facturation à la seconde à la fin (« call_final_reconcile »).
--     La durée exacte reste enregistrée.
--  5. find_random_match : tarifs du Hasard lus dans app_config (plus de 3 ni de 15 écrits en dur).
--     Le nettoyage ne ferme plus que les appels abandonnés :
--       - un Hasard qui sonne depuis plus de 15 s (comme avant) ;
--       - un appel direct qui sonne depuis plus de call_token_ringing_seconds (90 s) ;
--       - un appel en cours que plus personne ne paie (fin de la dernière minute payée dépassée
--         de plus de call_absence_seconds).
--     Avant, chaque recherche coupait TOUS les appels de plus de 5 minutes et TOUS les appels qui
--     sonnaient depuis 15 s, et le statut « cancelled » (refusé par la table) faisait échouer la
--     recherche de la personne qu'on appelait.
--  6. get_call_token_window : lue par la fonction agora-token (modifiée plus tard, après accord).
--     Interrupteur call_short_tokens_enabled coupé (valeur de départ) : jetons d'une heure, comme
--     aujourd'hui. Allumé : la durée de la sonnerie pendant qu'il sonne, puis la fin de la dernière
--     minute payée + call_token_margin_seconds (30 s). Appel terminé : refusé.
--  7. Réglages app_config (Admin › Réglages, contrôlés par trg_validate_call_timing_config) :
--     call_absence_seconds = 45, call_token_margin_seconds = 30, call_token_ringing_seconds = 90,
--     call_short_tokens_enabled = false. Les valeurs déjà présentes ne sont jamais écrasées.
--  8. Index unique : une même minute (ou le forfait du Hasard) ne peut être payée qu'une fois.
--
-- Ce qui ne change pas : les prix (prix d'un appel direct fixé au début de l'appel, tarifs du Hasard
-- dans app_config), les parts (female_share_percentage, hasard_female_share_percentage), les mêmes
-- arrondis qu'aujourd'hui, start_direct_call, les cadeaux, les niveaux, les tâches, la notation, le
-- parrainage. Une minute qui commence dans les dernières secondes avant le raccrochage, avant le
-- battement suivant (toutes les 3 s), n'est pas facturée.
--
-- Garde-fous : le script s'arrête sans rien changer si une des 4 fonctions modifiées n'a plus le texte
-- relevé en production le 2026-12-26 (empreinte md5), s'il manque un tarif dans app_config, ou si une
-- minute a déjà été payée deux fois. On peut le relancer : il reconnaît ses propres fonctions.
-- ==============================================================================

DO $guard$
DECLARE
    v_missing TEXT;
    v_fn RECORD;
    v_md5 TEXT;
    v_num NUMERIC;
    v_dups INTEGER;
BEGIN
    -- Tables et colonnes utilisées
    SELECT string_agg(t || '.' || c, ', ') INTO v_missing
    FROM (VALUES ('call_sessions', 'id'), ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'),
                 ('call_sessions', 'call_type'), ('call_sessions', 'status'), ('call_sessions', 'price_per_minute'),
                 ('call_sessions', 'started_at'), ('call_sessions', 'ended_at'), ('call_sessions', 'duration_seconds'),
                 ('call_sessions', 'total_cost'), ('call_sessions', 'female_earnings'), ('call_sessions', 'platform_fee'),
                 ('call_sessions', 'created_at'), ('call_sessions', 'updated_at'), ('call_sessions', 'channel_name'),
                 ('transactions', 'session_id'), ('transactions', 'payer_id'), ('transactions', 'payee_id'),
                 ('transactions', 'amount'), ('transactions', 'payee_earnings'), ('transactions', 'platform_fee'),
                 ('transactions', 'type'), ('transactions', 'minute_number'), ('transactions', 'description'),
                 ('profiles', 'gender'), ('profiles', 'token_balance'), ('profiles', 'earned_tokens'),
                 ('profiles', 'in_call'), ('profiles', 'updated_at'),
                 ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description')) AS x(t, c)
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = x.t AND column_name = x.c);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Colonnes introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    -- Types de transactions acceptés par la table
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.transactions'::regclass AND conname = 'transactions_type_check'
                     AND pg_get_constraintdef(oid) LIKE '%''call_minute''%'
                     AND pg_get_constraintdef(oid) LIKE '%''hasard_intro''%'
                     AND pg_get_constraintdef(oid) LIKE '%''hasard_minute''%') THEN
        RAISE EXCEPTION 'Les types call_minute, hasard_intro et hasard_minute ne sont pas tous acceptés par transactions. Script arrêté, rien n''a changé.';
    END IF;

    IF to_regprocedure('public.female_call_price(uuid)') IS NULL THEN
        RAISE EXCEPTION 'female_call_price(uuid) est introuvable. Script arrêté, rien n''a changé.';
    END IF;

    -- Tarifs et parts lus par la facturation : présents et valables (aucun prix n'est inventé)
    FOR v_fn IN
        SELECT * FROM (VALUES ('female_share_percentage', 0, 100, FALSE),
                              ('hasard_female_share_percentage', 0, 100, FALSE),
                              ('hasard_intro_price', 1, 100000, TRUE),
                              ('hasard_price_per_minute', 1, 100000, TRUE)) AS x(k, lo, hi, whole)
    LOOP
        SELECT CASE jsonb_typeof(v) WHEN 'number' THEN (v #>> '{}')::NUMERIC
                    WHEN 'string' THEN CASE WHEN (v #>> '{}') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' THEN (v #>> '{}')::NUMERIC END END
        INTO v_num
        FROM (SELECT CASE WHEN jsonb_typeof(value) = 'array' THEN value -> 0 ELSE value END AS v
              FROM public.app_config WHERE key = v_fn.k) c;
        IF v_num IS NULL OR v_num < v_fn.lo OR v_num > v_fn.hi OR (v_fn.whole AND v_num <> trunc(v_num)) THEN
            RAISE EXCEPTION 'Réglage app_config « % » absent ou invalide. Script arrêté, rien n''a changé.', v_fn.k;
        END IF;
    END LOOP;

    -- Les 4 fonctions modifiées ont le texte relevé en production (ou sont déjà celles de ce script)
    FOR v_fn IN
        SELECT * FROM (VALUES
            ('public.process_call_billing_tick(uuid, integer)', '99103a83be2d829fea108bca597a9e11'),
            ('public.accept_direct_call(uuid)', '241a3d9c6e03e9934f334d48ac8a4dfb'),
            ('public.end_direct_call(uuid, text)', '32f4dada40c3e64989c656a2fa8e93fb'),
            ('public.find_random_match()', 'dc748237d8346ec711817150679c7fcd')) AS x(sig, fp)
    LOOP
        IF to_regprocedure(v_fn.sig) IS NULL THEN
            RAISE EXCEPTION '% est introuvable. Script arrêté, rien n''a changé.', v_fn.sig;
        END IF;
        SELECT md5(regexp_replace(prosrc, '\s+', '', 'g')) INTO v_md5
        FROM pg_proc WHERE oid = to_regprocedure(v_fn.sig);
        IF v_md5 <> v_fn.fp AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure(v_fn.sig)
                                                AND prosecdef AND position('KAREA_G3' IN prosrc) > 0) THEN
            RAISE EXCEPTION '% a changé depuis le relevé du 2026-12-26. Script arrêté, rien n''a changé. Envoie le résultat de : SELECT pg_get_functiondef(''%''::regprocedure);',
                v_fn.sig, v_fn.sig;
        END IF;
    END LOOP;

    -- Aucune minute (ni forfait du Hasard) payée deux fois pour un même appel
    SELECT count(*) INTO v_dups FROM (
        SELECT 1 FROM public.transactions
        WHERE session_id IS NOT NULL AND type IN ('call_minute', 'hasard_intro', 'hasard_minute')
        GROUP BY session_id, type, COALESCE(minute_number, 0)
        HAVING count(*) > 1) d;
    IF v_dups > 0 THEN
        RAISE EXCEPTION '% minute(s) déjà payée(s) deux fois pour un même appel. Script arrêté, rien n''a changé. Envoie le résultat de : SELECT session_id, type, minute_number, count(*) FROM public.transactions WHERE session_id IS NOT NULL AND type IN (''call_minute'', ''hasard_intro'', ''hasard_minute'') GROUP BY 1, 2, 3 HAVING count(*) > 1;', v_dups;
    END IF;
END
$guard$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (contrôlés à chaque écriture, valeurs existantes jamais écrasées)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_call_timing_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_num NUMERIC;
    v_min INTEGER;
    v_max INTEGER;
BEGIN
    IF NEW.key = 'call_short_tokens_enabled' THEN
        IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'boolean' THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : true (allumé) ou false (coupé).';
        END IF;
        RETURN NEW;
    END IF;

    v_min := CASE NEW.key WHEN 'call_absence_seconds' THEN 15 WHEN 'call_token_margin_seconds' THEN 10 ELSE 30 END;
    v_max := CASE NEW.key WHEN 'call_token_margin_seconds' THEN 300 ELSE 600 END;
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : un nombre de secondes.';
    END IF;
    v_num := (NEW.value #>> '{}')::NUMERIC;
    IF v_num <> trunc(v_num) OR v_num < v_min OR v_num > v_max THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = format('Nombre entier de secondes, de %s à %s.', v_min, v_max);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_call_timing_config() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_call_timing_config ON public.app_config;
CREATE TRIGGER trg_validate_call_timing_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('call_absence_seconds', 'call_token_margin_seconds', 'call_token_ringing_seconds', 'call_short_tokens_enabled'))
EXECUTE FUNCTION public.validate_call_timing_config();

INSERT INTO public.app_config (key, value, description) VALUES
    ('call_absence_seconds', '45'::jsonb,
     'Appels : secondes sans signe de vie de l''une des deux personnes avant que le serveur termine l''appel, sans facturer la minute suivante. Réseaux instables : ne pas descendre trop bas.'),
    ('call_token_margin_seconds', '30'::jsonb,
     'Appels : marge du jeton vidéo après la fin de la dernière minute payée (seulement quand les jetons courts sont allumés).'),
    ('call_token_ringing_seconds', '90'::jsonb,
     'Appels : durée du jeton vidéo pendant la sonnerie. Un appel direct qui sonne plus longtemps est marqué manqué.'),
    ('call_short_tokens_enabled', 'false'::jsonb,
     'Appels : jetons vidéo courts (fin de la minute payée + marge). Coupé : jetons d''une heure, comme avant.')
ON CONFLICT (key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. PRÉSENCE PENDANT L'APPEL (privée : seules les fonctions du serveur la lisent)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.call_presence (
    session_id UUID NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (session_id, user_id)
);
COMMENT ON TABLE public.call_presence IS
    'KAREA G3 : dernier battement de chaque personne pendant un appel. Lue et écrite seulement par les fonctions du serveur.';
ALTER TABLE public.call_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.call_presence FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. UNE MINUTE (OU LE FORFAIT DU HASARD) N'EST PAYÉE QU'UNE FOIS
-- ------------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS transactions_call_unit_once
    ON public.transactions (session_id, type, COALESCE(minute_number, 0))
    WHERE session_id IS NOT NULL AND type IN ('call_minute', 'hasard_intro', 'hasard_minute');

-- ------------------------------------------------------------------------------
-- 4. CALCULS COMMUNS (internes : aucun membre ne peut les appeler)
-- ------------------------------------------------------------------------------
-- Nombre lu dans app_config (nombre, texte chiffré ou ancien format [nombre]) ; NULL s'il manque
CREATE OR REPLACE FUNCTION public._call_config_number(p_key TEXT)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE jsonb_typeof(v)
               WHEN 'number' THEN (v #>> '{}')::NUMERIC
               WHEN 'string' THEN CASE WHEN (v #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' THEN (v #>> '{}')::NUMERIC END
           END
    FROM (SELECT CASE WHEN jsonb_typeof(value) = 'array' THEN value -> 0 ELSE value END AS v
          FROM public.app_config WHERE key = p_key) c
$$;

-- Délai en secondes (réglage d'app_config), repli si la clé manque
CREATE OR REPLACE FUNCTION public._call_timing_seconds(p_key TEXT, p_fallback INTEGER)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT GREATEST(1, COALESCE(round(public._call_config_number(p_key))::INTEGER, p_fallback))
$$;

CREATE OR REPLACE FUNCTION public._call_short_tokens_enabled()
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
                     FROM public.app_config WHERE key = 'call_short_tokens_enabled'), FALSE)
$$;

-- Durée couverte par le forfait de départ du Hasard (comme avant : les 30 premières secondes)
CREATE OR REPLACE FUNCTION public._hasard_intro_seconds()
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$ SELECT 30 $$;

-- Secondes déjà payées depuis le décrochage
CREATE OR REPLACE FUNCTION public._call_paid_seconds(p_session_id UUID, p_call_type TEXT)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE WHEN p_call_type = 'random' THEN
                    CASE WHEN bool_or(t.type = 'hasard_intro') THEN public._hasard_intro_seconds() ELSE 0 END
                    + COALESCE(max(t.minute_number) FILTER (WHERE t.type = 'hasard_minute'), 0) * 60
                ELSE COALESCE(max(t.minute_number) FILTER (WHERE t.type = 'call_minute'), 0) * 60
           END::INTEGER
    FROM public.transactions t
    WHERE t.session_id = p_session_id AND t.type IN ('call_minute', 'hasard_intro', 'hasard_minute')
$$;

-- Termine un appel qui sonne ou qui est en cours (aucune facturation ici)
CREATE OR REPLACE FUNCTION public._call_close(p_session_id UUID, p_status TEXT, p_duration INTEGER DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.call_sessions;
BEGIN
    UPDATE public.call_sessions
    SET status = p_status,
        ended_at = NOW(),
        duration_seconds = COALESCE(p_duration, duration_seconds),
        updated_at = NOW()
    WHERE id = p_session_id
      AND status IN ('initiated', 'ringing', 'in_progress')
    RETURNING * INTO v_session;

    IF v_session.id IS NULL THEN
        RETURN;
    END IF;

    DELETE FROM public.call_presence WHERE session_id = p_session_id;

    UPDATE public.profiles
    SET in_call = FALSE, updated_at = NOW()
    WHERE id IN (v_session.caller_id, v_session.receiver_id);
END;
$$;

-- Facture, avec l'horloge du serveur, tout ce qui est dû et pas encore payé.
-- Mêmes prix, mêmes parts et mêmes arrondis qu'avant (texte de production du 2026-12-26).
CREATE OR REPLACE FUNCTION public._call_bill_due(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    END IF;
    v_platform_share := v_rate - v_female_share;

    FOR v_min IN 1..v_target LOOP
        IF NOT EXISTS (SELECT 1 FROM public.transactions
                       WHERE session_id = p_session_id AND minute_number = v_min AND type = v_unit_type) THEN
            IF COALESCE(v_man.token_balance, 0) < v_rate THEN
                v_short_at := v_min;
                EXIT;
            END IF;

            UPDATE public.profiles SET token_balance = token_balance - v_rate, updated_at = NOW() WHERE id = v_man.id;
            UPDATE public.profiles SET earned_tokens = earned_tokens + v_female_share, updated_at = NOW() WHERE id = v_woman.id;

            INSERT INTO public.transactions (payer_id, payee_id, amount, payee_earnings, platform_fee, session_id, minute_number, type, description)
            VALUES (v_man.id, v_woman.id, v_rate, v_female_share, v_platform_share, p_session_id, v_min, v_unit_type,
                    CASE WHEN v_unit_type = 'hasard_minute' THEN 'Hasard : Minute ' || v_min
                         ELSE 'Minute ' || v_min || ' d''appel vidéo' END);

            v_man.token_balance := v_man.token_balance - v_rate;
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
        'paid_seconds', public._call_paid_seconds(p_session_id, v_session.call_type)
    );
END;
$$;

-- Nettoyage des appels abandonnés (appelé par la recherche Hasard)
CREATE OR REPLACE FUNCTION public._call_cleanup_stale()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_absence INTEGER := public._call_timing_seconds('call_absence_seconds', 45);
    v_ringing INTEGER := public._call_timing_seconds('call_token_ringing_seconds', 90);
    v_row RECORD;
    v_count INTEGER := 0;
BEGIN
    -- Hasard qui sonne depuis plus de 15 secondes (comme avant)
    UPDATE public.call_sessions
    SET status = 'missed', ended_at = NOW(), updated_at = NOW()
    WHERE status = 'ringing' AND call_type = 'random' AND created_at < (NOW() - INTERVAL '15 seconds');

    -- Appel direct qui sonne depuis plus que la durée de sonnerie
    UPDATE public.call_sessions
    SET status = 'missed', ended_at = NOW(), updated_at = NOW()
    WHERE status = 'ringing' AND call_type = 'direct' AND created_at < (NOW() - make_interval(secs => v_ringing));

    -- Appel en cours que plus personne ne paie (ou ancien appel sans heure de décrochage)
    FOR v_row IN
        SELECT s.id FROM public.call_sessions s
        WHERE s.status = 'in_progress'
          AND ((s.started_at IS NULL AND s.created_at < (NOW() - INTERVAL '5 minutes'))
               OR (s.started_at IS NOT NULL
                   AND s.started_at + make_interval(secs => public._call_paid_seconds(s.id, s.call_type) + v_absence) < NOW()))
        FOR UPDATE SKIP LOCKED
    LOOP
        PERFORM public._call_close(v_row.id, 'ended', NULL);
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public._call_config_number(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_timing_seconds(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_short_tokens_enabled() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._hasard_intro_seconds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_paid_seconds(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_close(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_bill_due(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._call_cleanup_stale() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. DÉCROCHAGE : la première minute (ou le forfait du Hasard) est payée tout de suite
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_direct_call(p_session_id uuid)
 RETURNS call_sessions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
-- KAREA_G3 : au décrochage, le serveur facture tout de suite la première minute (appel direct)
-- ou le forfait de départ (Hasard). Plus de bloc de 5 secondes.
DECLARE
    v_user_id UUID := auth.uid();
    v_session public.call_sessions;
    v_bill JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    PERFORM set_config('karea.internal_billing', 'true', true);

    SELECT * INTO v_session
    FROM public.call_sessions
    WHERE id = p_session_id
      AND receiver_id = v_user_id
      AND status = 'ringing'
    FOR UPDATE;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'Cet appel n''est plus disponible.';
    END IF;

    -- L'appel décroche (les déclencheurs vérifient les comptes et la vérification des femmes)
    UPDATE public.call_sessions
    SET status = 'in_progress',
        started_at = NOW(),
        duration_seconds = 0,
        total_cost = 0,
        female_earnings = 0,
        platform_fee = 0,
        updated_at = NOW()
    WHERE id = p_session_id;

    UPDATE public.profiles
    SET in_call = TRUE, updated_at = NOW()
    WHERE id IN (v_session.caller_id, v_session.receiver_id);

    v_bill := public._call_bill_due(p_session_id);

    -- L'homme ne peut plus payer la première minute : l'appel s'arrête tout de suite, rien n'est facturé
    IF COALESCE((v_bill ->> 'insufficient')::BOOLEAN, FALSE) THEN
        PERFORM public._call_close(p_session_id, 'ended', 0);
    END IF;

    SELECT * INTO v_session FROM public.call_sessions WHERE id = p_session_id;
    RETURN v_session;
END;
$function$;

-- ------------------------------------------------------------------------------
-- 6. BATTEMENT PENDANT L'APPEL : durée du serveur, présence, minute payée au début
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_call_billing_tick(p_session_id uuid, p_elapsed_seconds integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
-- KAREA_G3 : la durée est celle du serveur (depuis le décrochage) ; p_elapsed_seconds n'est plus lu.
-- Le battement de l'homme paie ce qui est dû ; celui de la femme est un signe de vie.
-- Tant que l'homme n'a envoyé aucun battement (ancienne appli), le battement de l'autre facture.
DECLARE
    v_user_id UUID := auth.uid();
    v_session public.call_sessions;
    v_caller_gender TEXT;
    v_man_id UUID;
    v_woman_id UUID;
    v_partner_id UUID;
    v_partner_seen TIMESTAMPTZ;
    v_elapsed INTEGER;
    v_bill JSONB;
    v_rate NUMERIC;
    v_paid INTEGER;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    PERFORM set_config('karea.internal_billing', 'true', true);

    SELECT * INTO v_session FROM public.call_sessions WHERE id = p_session_id FOR UPDATE;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'Session introuvable.';
    END IF;

    IF v_session.caller_id <> v_user_id AND v_session.receiver_id <> v_user_id THEN
        RAISE EXCEPTION 'Accès refusé.';
    END IF;

    IF v_session.status IN ('ended', 'rejected', 'missed', 'busy') THEN
        RETURN jsonb_build_object('success', false, 'reason', 'call_ended', 'should_hangup', true);
    END IF;

    SELECT gender INTO v_caller_gender FROM public.profiles WHERE id = v_session.caller_id;
    IF v_caller_gender = 'male' THEN
        v_man_id := v_session.caller_id;
        v_woman_id := v_session.receiver_id;
    ELSE
        v_man_id := v_session.receiver_id;
        v_woman_id := v_session.caller_id;
    END IF;
    v_partner_id := CASE WHEN v_user_id = v_session.caller_id THEN v_session.receiver_id ELSE v_session.caller_id END;

    -- Signe de vie de la personne qui envoie ce battement
    INSERT INTO public.call_presence (session_id, user_id, last_seen_at)
    VALUES (p_session_id, v_user_id, NOW())
    ON CONFLICT (session_id, user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at;

    -- Ça sonne encore : rien n'est facturé
    IF v_session.status <> 'in_progress' OR v_session.started_at IS NULL THEN
        RETURN jsonb_build_object('success', true, 'should_hangup', false, 'reason', 'not_started');
    END IF;

    v_elapsed := GREATEST(0, floor(EXTRACT(EPOCH FROM (NOW() - v_session.started_at))))::INTEGER;

    -- L'autre personne ne donne plus signe de vie : l'appel s'arrête, sans facturer la minute suivante
    SELECT last_seen_at INTO v_partner_seen
    FROM public.call_presence
    WHERE session_id = p_session_id AND user_id = v_partner_id;

    IF v_partner_seen IS NOT NULL
       AND v_partner_seen < NOW() - make_interval(secs => public._call_timing_seconds('call_absence_seconds', 45)) THEN
        PERFORM public._call_close(p_session_id, 'ended',
            LEAST(v_elapsed, GREATEST(0, floor(EXTRACT(EPOCH FROM (v_partner_seen - v_session.started_at))))::INTEGER));
        RETURN jsonb_build_object('success', true, 'should_hangup', true, 'reason', 'partner_absent');
    END IF;

    IF v_user_id = v_man_id
       OR NOT EXISTS (SELECT 1 FROM public.call_presence WHERE session_id = p_session_id AND user_id = v_man_id) THEN
        v_bill := public._call_bill_due(p_session_id);

        -- Minute que l'homme ne peut pas payer : le serveur termine l'appel
        IF COALESCE((v_bill ->> 'insufficient')::BOOLEAN, FALSE) THEN
            PERFORM public._call_close(p_session_id, 'ended', v_elapsed);
            RETURN jsonb_strip_nulls(jsonb_build_object(
                'success', true,
                'should_hangup', true,
                'reason', 'insufficient_balance',
                'current_minute', v_bill -> 'current_minute',
                'rate_per_minute', v_bill -> 'rate_per_minute',
                'man_balance', CASE WHEN v_user_id = v_man_id THEN v_bill -> 'man_balance' END,
                'woman_earnings', CASE WHEN v_user_id = v_woman_id THEN v_bill -> 'woman_earnings' END
            ));
        END IF;

        v_rate := (v_bill ->> 'rate_per_minute')::NUMERIC;
        v_paid := (v_bill ->> 'paid_seconds')::INTEGER;
    ELSE
        v_rate := CASE WHEN v_session.call_type = 'random' THEN public._call_config_number('hasard_price_per_minute')
                       ELSE v_session.price_per_minute END;
        v_paid := public._call_paid_seconds(p_session_id, v_session.call_type);
    END IF;

    RETURN jsonb_strip_nulls(jsonb_build_object(
        'success', true,
        'should_hangup', false,
        'man_balance', CASE WHEN v_user_id = v_man_id THEN (SELECT token_balance FROM public.profiles WHERE id = v_man_id) END,
        'woman_earnings', CASE WHEN v_user_id = v_woman_id THEN (SELECT earned_tokens FROM public.profiles WHERE id = v_woman_id) END,
        'rate_per_minute', v_rate,
        'elapsed_seconds', v_elapsed,
        'paid_seconds', v_paid,
        'paid_until', v_session.started_at + make_interval(secs => v_paid)
    ));
END;
$function$;

-- ------------------------------------------------------------------------------
-- 7. FIN D'APPEL : plus de secondes facturées en plus, durée exacte enregistrée
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.end_direct_call(p_session_id uuid, p_reason text DEFAULT 'ended'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
-- KAREA_G3 : plus de facturation à la seconde à la fin (chaque minute commencée est déjà payée).
DECLARE
    v_user_id UUID := auth.uid();
    v_session public.call_sessions;
    v_final_status TEXT;
BEGIN
    SELECT * INTO v_session
    FROM public.call_sessions
    WHERE id = p_session_id
    FOR UPDATE;

    IF v_session.id IS NULL THEN
        RETURN;
    END IF;

    -- Vérifier que l'appelant est participant ou appel interne
    IF v_user_id IS NOT NULL AND v_session.caller_id <> v_user_id AND v_session.receiver_id <> v_user_id THEN
        RETURN;
    END IF;

    IF v_session.status IN ('ringing', 'in_progress', 'initiated') THEN
        v_final_status := CASE
            WHEN v_session.status = 'in_progress' THEN 'ended'
            WHEN p_reason IN ('rejected', 'missed') THEN p_reason
            ELSE 'missed'
        END;

        PERFORM public._call_close(p_session_id, v_final_status,
            CASE WHEN v_session.status = 'in_progress' AND v_session.started_at IS NOT NULL
                 THEN GREATEST(0, floor(EXTRACT(EPOCH FROM (NOW() - v_session.started_at))))::INTEGER
            END);
    END IF;

    UPDATE public.profiles
    SET in_call = FALSE, updated_at = NOW()
    WHERE id IN (v_session.caller_id, v_session.receiver_id);
END;
$function$;

-- ------------------------------------------------------------------------------
-- 8. HASARD : tarifs d'app_config et nettoyage des seuls appels abandonnés
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.find_random_match()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
-- KAREA_G3 : forfait et prix lus dans app_config ; le nettoyage ne ferme que les appels abandonnés.
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller public.profiles;
    v_target_gender TEXT;
    v_last_hasard_partner_id UUID;
    v_matched_user public.profiles;
    v_session_id UUID := gen_random_uuid();
    v_session public.call_sessions;
    v_online_count INT := 0;
    v_channel_name TEXT;
    v_intro_price NUMERIC;
    v_price_per_minute NUMERIC;
    v_payer_id UUID;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_caller FROM public.profiles WHERE id = v_caller_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil appelant introuvable.';
    END IF;

    IF v_caller.gender = 'male' THEN
        v_target_gender := 'female';
    ELSIF v_caller.gender = 'female' THEN
        v_target_gender := 'male';
    ELSE
        RETURN jsonb_build_object('success', false, 'reason', 'gender_unknown');
    END IF;

    -- Compte suspendu ou banni
    IF public.is_account_restricted(v_caller_id) THEN
        RETURN jsonb_build_object('success', false, 'reason', 'account_restricted');
    END IF;

    -- Vérification du profil obligatoire pour les femmes
    IF v_caller.gender = 'female' AND NOT v_caller.is_verified THEN
        RETURN jsonb_build_object('success', false, 'reason', 'verification_required');
    END IF;

    -- Tarifs du Hasard (app_config) : sans eux, pas de rencontre
    v_intro_price := public._call_config_number('hasard_intro_price');
    v_price_per_minute := public._call_config_number('hasard_price_per_minute');
    IF v_intro_price IS NULL OR v_intro_price < 1 OR v_intro_price <> trunc(v_intro_price)
       OR v_price_per_minute IS NULL OR v_price_per_minute < 1 OR v_price_per_minute <> trunc(v_price_per_minute) THEN
        RETURN jsonb_build_object('success', false, 'reason', 'config_missing');
    END IF;

    -- Si c'est l'homme qui lance, il doit pouvoir payer le forfait de départ
    IF v_caller.gender = 'male' AND COALESCE(v_caller.token_balance, 0) < v_intro_price THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'insufficient_balance',
            'required_tokens', v_intro_price,
            'current_balance', COALESCE(v_caller.token_balance, 0)
        );
    END IF;

    UPDATE public.profiles
    SET last_seen_at = NOW(), status = 'online', in_call = FALSE
    WHERE id = v_caller_id;

    -- Nettoyage des appels abandonnés seulement (les appels qui se passent bien ne sont jamais coupés)
    PERFORM public._call_cleanup_stale();

    -- Les appels qui sonnent encore pour cette personne s'arrêtent : elle lance une nouvelle recherche
    -- (« missed » : le statut « cancelled » n'est pas accepté par la table)
    UPDATE public.call_sessions
    SET status = 'missed', ended_at = NOW(), updated_at = NOW()
    WHERE (caller_id = v_caller_id OR receiver_id = v_caller_id) AND status = 'ringing';

    UPDATE public.profiles p
    SET in_call = FALSE
    WHERE p.in_call = TRUE
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.caller_id = p.id OR cs.receiver_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      );

    -- Compteur (un homme n'est proposé que s'il peut payer le forfait de départ)
    SELECT COUNT(*) INTO v_online_count
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND p.gender = v_target_gender
      AND p.last_seen_at >= (NOW() - INTERVAL '60 seconds')
      AND p.is_available_for_random IS NOT FALSE
      AND (p.gender <> 'female' OR p.is_verified)
      AND NOT (p.account_status = 'banned' OR (p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW())))
      AND p.in_call = FALSE
      AND (v_target_gender = 'female' OR COALESCE(p.token_balance, 0) >= v_intro_price)
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      );

    -- Dernier partenaire Hasard
    SELECT CASE WHEN caller_id = v_caller_id THEN receiver_id ELSE caller_id END
    INTO v_last_hasard_partner_id
    FROM public.call_sessions
    WHERE call_type = 'random'
      AND (caller_id = v_caller_id OR receiver_id = v_caller_id)
      AND status IN ('in_progress', 'ended')
    ORDER BY created_at DESC
    LIMIT 1;

    -- Sélection au hasard, avec verrou
    SELECT * INTO v_matched_user
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND p.gender = v_target_gender
      AND p.last_seen_at >= (NOW() - INTERVAL '60 seconds')
      AND p.is_available_for_random IS NOT FALSE
      AND (p.gender <> 'female' OR p.is_verified)
      AND NOT (p.account_status = 'banned' OR (p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW())))
      AND p.in_call = FALSE
      AND (v_target_gender = 'female' OR COALESCE(p.token_balance, 0) >= v_intro_price)
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      )
    ORDER BY
      (CASE WHEN v_last_hasard_partner_id IS NOT NULL AND p.id = v_last_hasard_partner_id THEN 2 ELSE 1 END),
      RANDOM()
    LIMIT 1
    FOR UPDATE OF p SKIP LOCKED;

    IF v_matched_user.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'no_user_available',
            'online_count', v_online_count,
            'target_gender', v_target_gender
        );
    END IF;

    -- L'homme paie toujours
    IF v_caller.gender = 'male' THEN
        v_payer_id := v_caller_id;
    ELSE
        v_payer_id := v_matched_user.id;
    END IF;

    v_channel_name := 'karea_' || v_session_id::text;

    INSERT INTO public.call_sessions (
        id, caller_id, receiver_id, status, call_type,
        price_per_minute, channel_name, created_at
    )
    VALUES (
        v_session_id, v_caller_id, v_matched_user.id, 'ringing', 'random',
        v_price_per_minute::INTEGER, v_channel_name, NOW()
    )
    RETURNING * INTO v_session;

    UPDATE public.profiles
    SET in_call = TRUE, updated_at = NOW()
    WHERE id IN (v_caller_id, v_matched_user.id);

    RETURN jsonb_build_object(
        'success', true,
        'online_count', v_online_count,
        'target_gender', v_target_gender,
        'payer_id', v_payer_id,
        'session', to_jsonb(v_session),
        'partner', jsonb_build_object(
            'id', v_matched_user.id,
            'first_name', v_matched_user.first_name,
            'avatar_url', v_matched_user.avatar_url,
            'city', v_matched_user.city,
            'gender', v_matched_user.gender
        )
    );
END;
$function$;

-- ------------------------------------------------------------------------------
-- 9. DURÉE DU JETON VIDÉO (lue par la fonction agora-token)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_call_token_window(p_channel_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
-- KAREA_G3 : jusqu'à quand le jeton vidéo de cette personne peut durer.
DECLARE
    v_user_id UUID := auth.uid();
    v_session public.call_sessions;
    v_expires TIMESTAMPTZ;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'auth_required');
    END IF;

    IF p_channel_name IS NULL
       OR p_channel_name !~* '^karea_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_channel');
    END IF;

    SELECT * INTO v_session FROM public.call_sessions WHERE id = substr(p_channel_name, 7)::UUID;
    IF v_session.id IS NULL OR (v_session.caller_id <> v_user_id AND v_session.receiver_id <> v_user_id) THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'not_participant');
    END IF;

    IF v_session.status NOT IN ('ringing', 'in_progress') THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'call_ended');
    END IF;

    -- Interrupteur coupé : jeton d'une heure, comme avant
    IF NOT public._call_short_tokens_enabled() THEN
        RETURN jsonb_build_object('allowed', true, 'short_tokens', false);
    END IF;

    IF v_session.status = 'ringing' OR v_session.started_at IS NULL THEN
        v_expires := COALESCE(v_session.created_at, NOW())
                     + make_interval(secs => public._call_timing_seconds('call_token_ringing_seconds', 90));
    ELSE
        v_expires := v_session.started_at
                     + make_interval(secs => public._call_paid_seconds(v_session.id, v_session.call_type)
                                             + public._call_timing_seconds('call_token_margin_seconds', 30));
    END IF;

    IF v_expires <= NOW() THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'not_paid');
    END IF;

    RETURN jsonb_build_object(
        'allowed', true,
        'short_tokens', true,
        'ttl_seconds', ceil(EXTRACT(EPOCH FROM (v_expires - NOW())))::INTEGER,
        'expires_at', v_expires
    );
END;
$$;
REVOKE ALL ON FUNCTION public.get_call_token_window(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_call_token_window(TEXT) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes oui/non doivent valoir true ; l'interrupteur reste coupé
-- ------------------------------------------------------------------------------
SELECT
    (SELECT prosecdef AND position('KAREA_G3' IN prosrc) > 0 AND position('p_elapsed_seconds >=' IN prosrc) = 0
            AND 'search_path=public' = ANY (proconfig)
     FROM pg_proc WHERE oid = 'public.process_call_billing_tick(uuid, integer)'::regprocedure) AS duree_du_serveur,
    (SELECT prosecdef AND position('KAREA_G3' IN prosrc) > 0 AND position('call_pickup' IN prosrc) = 0
     FROM pg_proc WHERE oid = 'public.accept_direct_call(uuid)'::regprocedure) AS premiere_minute_au_decrochage,
    (SELECT prosecdef AND position('KAREA_G3' IN prosrc) > 0 AND position('call_final_reconcile' IN prosrc) = 0
     FROM pg_proc WHERE oid = 'public.end_direct_call(uuid, text)'::regprocedure) AS plus_de_secondes_a_la_fin,
    (SELECT prosecdef AND position('KAREA_G3' IN prosrc) > 0 AND position('_call_cleanup_stale' IN prosrc) > 0
            AND position('''cancelled''' IN prosrc) = 0 AND position('INT := 3' IN prosrc) = 0
     FROM pg_proc WHERE oid = 'public.find_random_match()'::regprocedure) AS hasard_reglages_et_nettoyage,
    (to_regclass('public.call_presence') IS NOT NULL
     AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.call_presence'::regclass)
     AND NOT has_table_privilege('authenticated', 'public.call_presence', 'SELECT')
     AND NOT has_table_privilege('anon', 'public.call_presence', 'SELECT')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname = 'public' AND tablename = 'call_presence')) AS presence_privee,
    (has_function_privilege('authenticated', 'public.get_call_token_window(text)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.get_call_token_window(text)', 'EXECUTE')) AS jeton_lu_dans_la_base,
    (SELECT bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('_call_config_number', '_call_timing_seconds', '_call_short_tokens_enabled',
                                                   '_hasard_intro_seconds', '_call_paid_seconds', '_call_close',
                                                   '_call_bill_due', '_call_cleanup_stale')) AS fonctions_internes_fermees,
    (to_regclass('public.transactions_call_unit_once') IS NOT NULL) AS minute_payee_une_fois,
    (SELECT count(*) = 4 FROM public.app_config
     WHERE (key IN ('call_absence_seconds', 'call_token_margin_seconds', 'call_token_ringing_seconds') AND jsonb_typeof(value) = 'number')
        OR (key = 'call_short_tokens_enabled' AND jsonb_typeof(value) = 'boolean')) AS reglages_presents,
    (NOT public._call_short_tokens_enabled()) AS interrupteur_coupe,
    (SELECT 'absence ' || public._call_timing_seconds('call_absence_seconds', 45)
            || ' s · marge ' || public._call_timing_seconds('call_token_margin_seconds', 30)
            || ' s · sonnerie ' || public._call_timing_seconds('call_token_ringing_seconds', 90) || ' s') AS reglages,
    (SELECT count(*) FROM public.call_sessions WHERE status = 'in_progress') AS appels_en_cours;
