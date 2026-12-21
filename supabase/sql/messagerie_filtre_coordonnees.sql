-- ==============================================================================
-- KAREA - MESSAGERIE : BLOCAGE DES COORDONNÉES DANS LES MESSAGES
-- Fichier : supabase/sql/messagerie_filtre_coordonnees.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Table « contact_filter_words » : les mots que le filtre reconnaît (modifiable sans toucher
--     au code) :
--       - chiffres écrits en lettres (français, anglais, espagnol, portugais, swahili, malgache,
--         lingala, arabe) ;
--       - noms d'applis (WhatsApp, Telegram, Instagram, Snapchat, Facebook, TikTok…) et leurs
--         variantes (watsap, wtsp, insta, snap…) ;
--       - fournisseurs d'e-mail (gmail, yahoo, hotmail…) et « arobase » ;
--       - extensions de sites (.com, .net, .cd…) et adresses courtes (wa.me, t.me, m.me).
--  2. Réglages dans app_config : filtre activé, nombre de chiffres à la suite qui fait un numéro (8),
--     nombre de messages précédents regardés (3) et depuis combien de minutes (30).
--  3. Un déclencheur vérifie chaque message AVANT qu'il soit enregistré : dans la conversation,
--     dans le chat pendant un appel, et pour toute tentative de passer à côté de l'appli.
--     Avant de chercher, le texte est « nettoyé » : minuscules, accents retirés, chiffres arabes,
--     chiffres en emoji, chiffres en lettres, lettres qui imitent des chiffres (O8l2…), lettres
--     espacées (w h a t s a p p), espaces, points et tirets entre les chiffres.
--     Est refusé : un numéro (8 chiffres ou plus à la suite ; les dates et les heures passent),
--     un e-mail, un lien, un @pseudo, un nom d'appli. Les 3 derniers messages de la même personne
--     sont aussi regardés, pour un numéro envoyé en plusieurs morceaux.
--     Refus : erreur « KAREA_CONTACT_BLOCKED » ; l'appli affiche une explication polie.
--  4. Les membres ne peuvent plus écrire eux-mêmes qu'un message texte : les cadeaux et les lignes
--     « Appel vidéo » restent écrits seulement par le serveur (sinon on pourrait passer à côté du
--     filtre en déguisant un message en cadeau).
--  5. Les membres ne peuvent plus modifier un message déjà envoyé : seule la case « lu » peut
--     changer (sinon on pourrait réécrire un message reçu avec un numéro dedans).
--
-- Aucune fonction de facturation, de prix, de cadeau, de token ou de retrait n'est modifiée.
-- Les cadeaux et les lignes d'appel, écrits par le serveur, ne passent pas par le filtre.
-- Pour couper le filtre en urgence : app_config « contact_filter_enabled » = false.
-- Script ré-exécutable.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_bad TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('messages', 'id'), ('messages', 'conversation_id'), ('messages', 'sender_id'),
        ('messages', 'receiver_id'), ('messages', 'content'), ('messages', 'message_type'),
        ('messages', 'gift_id'), ('messages', 'is_read'), ('messages', 'created_at'),
        ('messages', 'call_log_session_id'), ('messages', 'call_duration_seconds'),
        ('app_config', 'key'), ('app_config', 'value')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Les fonctions qui écrivent dans les messages (cadeaux, lignes d'appel, chat pendant l'appel,
    -- « lu »…) doivent tourner avec les droits du serveur : les nouvelles règles ne visent que
    -- les membres. Sinon on s'arrête, pour ne rien casser.
    SELECT string_agg(p.oid::regprocedure::TEXT, ', ') INTO v_bad
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND NOT p.prosecdef
      AND p.prosrc ~* '(insert\s+into|update)\s+(public\.)?messages\M';
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : ces fonctions écrivent dans les messages sans les droits du serveur : %. Rien n''a été modifié.', v_bad;
    END IF;

    SELECT string_agg(p.oid::regprocedure::TEXT, ', ') INTO v_bad
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prosrc ~* '(insert\s+into|update)\s+(public\.)?messages\M'
      AND p.proowner <> (SELECT relowner FROM pg_class WHERE oid = 'public.messages'::regclass)
      AND NOT r.rolbypassrls
      AND NOT r.rolsuper;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : ces fonctions écrivent dans les messages avec un autre propriétaire que la table : %. Rien n''a été modifié.', v_bad;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. MOTS RECONNUS PAR LE FILTRE
-- ------------------------------------------------------------------------------
-- kind : 'digit' (chiffre en lettres → digit), 'app' (nom d'appli), 'email' (fournisseur d'e-mail),
--        'tld' (extension de site), 'domain' (adresse courte complète, ex. wa.me)
-- loose : app / e-mail : aussi cherché lettres collées entre les mots (« whats app », « w.h.a.t.s ») ;
--         extension : aussi reconnue avec des espaces autour du point (« monsite . com »).
-- Les mots sont comparés en minuscules, sans accents : « Télégram » = « telegram ».
CREATE TABLE IF NOT EXISTS public.contact_filter_words (
    word TEXT PRIMARY KEY CHECK (char_length(word) BETWEEN 1 AND 40),
    kind TEXT NOT NULL CHECK (kind IN ('digit', 'app', 'email', 'tld', 'domain')),
    digit TEXT CHECK (digit ~ '^[0-9]{1,2}$'),
    loose BOOLEAN NOT NULL DEFAULT FALSE,
    lang TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT contact_filter_words_digit CHECK ((kind = 'digit') = (digit IS NOT NULL))
);

ALTER TABLE public.contact_filter_words ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_filter_words FROM anon, authenticated;

-- Chiffres en lettres
INSERT INTO public.contact_filter_words (word, kind, digit, lang) VALUES
    -- français
    ('zero', 'digit', '0', 'fr'), ('un', 'digit', '1', 'fr'), ('une', 'digit', '1', 'fr'),
    ('deux', 'digit', '2', 'fr'), ('trois', 'digit', '3', 'fr'), ('quatre', 'digit', '4', 'fr'),
    ('cinq', 'digit', '5', 'fr'), ('six', 'digit', '6', 'fr'), ('sept', 'digit', '7', 'fr'),
    ('huit', 'digit', '8', 'fr'), ('neuf', 'digit', '9', 'fr'), ('dix', 'digit', '10', 'fr'),
    ('onze', 'digit', '11', 'fr'), ('douze', 'digit', '12', 'fr'), ('treize', 'digit', '13', 'fr'),
    ('quatorze', 'digit', '14', 'fr'), ('quinze', 'digit', '15', 'fr'), ('seize', 'digit', '16', 'fr'),
    ('vingt', 'digit', '20', 'fr'), ('trente', 'digit', '30', 'fr'), ('quarante', 'digit', '40', 'fr'),
    ('cinquante', 'digit', '50', 'fr'), ('soixante', 'digit', '60', 'fr'), ('septante', 'digit', '70', 'fr'),
    ('huitante', 'digit', '80', 'fr'), ('octante', 'digit', '80', 'fr'), ('nonante', 'digit', '90', 'fr'),
    -- anglais
    ('one', 'digit', '1', 'en'), ('two', 'digit', '2', 'en'), ('three', 'digit', '3', 'en'),
    ('four', 'digit', '4', 'en'), ('five', 'digit', '5', 'en'), ('seven', 'digit', '7', 'en'),
    ('eight', 'digit', '8', 'en'), ('nine', 'digit', '9', 'en'),
    -- espagnol
    ('cero', 'digit', '0', 'es'), ('uno', 'digit', '1', 'es'), ('una', 'digit', '1', 'es'),
    ('dos', 'digit', '2', 'es'), ('tres', 'digit', '3', 'es'), ('cuatro', 'digit', '4', 'es'),
    ('cinco', 'digit', '5', 'es'), ('seis', 'digit', '6', 'es'), ('siete', 'digit', '7', 'es'),
    ('ocho', 'digit', '8', 'es'), ('nueve', 'digit', '9', 'es'),
    -- portugais
    ('um', 'digit', '1', 'pt'), ('uma', 'digit', '1', 'pt'), ('dois', 'digit', '2', 'pt'),
    ('duas', 'digit', '2', 'pt'), ('quatro', 'digit', '4', 'pt'), ('meia', 'digit', '6', 'pt'),
    ('sete', 'digit', '7', 'pt'), ('oito', 'digit', '8', 'pt'), ('nove', 'digit', '9', 'pt'),
    -- swahili
    ('sifuri', 'digit', '0', 'sw'), ('moja', 'digit', '1', 'sw'), ('mbili', 'digit', '2', 'sw'),
    ('tatu', 'digit', '3', 'sw'), ('nne', 'digit', '4', 'sw'), ('tano', 'digit', '5', 'sw'),
    ('sita', 'digit', '6', 'sw'), ('saba', 'digit', '7', 'sw'), ('nane', 'digit', '8', 'sw'),
    ('tisa', 'digit', '9', 'sw'),
    -- malgache
    ('aotra', 'digit', '0', 'mg'), ('iray', 'digit', '1', 'mg'), ('isa', 'digit', '1', 'mg'),
    ('roa', 'digit', '2', 'mg'), ('telo', 'digit', '3', 'mg'), ('efatra', 'digit', '4', 'mg'),
    ('dimy', 'digit', '5', 'mg'), ('enina', 'digit', '6', 'mg'), ('fito', 'digit', '7', 'mg'),
    ('valo', 'digit', '8', 'mg'), ('sivy', 'digit', '9', 'mg'),
    -- lingala
    ('moko', 'digit', '1', 'ln'), ('mibale', 'digit', '2', 'ln'), ('misato', 'digit', '3', 'ln'),
    ('minei', 'digit', '4', 'ln'), ('mitano', 'digit', '5', 'ln'), ('motoba', 'digit', '6', 'ln'),
    ('nsambo', 'digit', '7', 'ln'), ('mwambe', 'digit', '8', 'ln'), ('libwa', 'digit', '9', 'ln'),
    ('zomi', 'digit', '10', 'ln'),
    -- arabe
    ('صفر', 'digit', '0', 'ar'), ('واحد', 'digit', '1', 'ar'), ('اثنان', 'digit', '2', 'ar'),
    ('اثنين', 'digit', '2', 'ar'), ('ثلاثة', 'digit', '3', 'ar'), ('ثلاث', 'digit', '3', 'ar'),
    ('أربعة', 'digit', '4', 'ar'), ('أربع', 'digit', '4', 'ar'), ('خمسة', 'digit', '5', 'ar'),
    ('خمس', 'digit', '5', 'ar'), ('ستة', 'digit', '6', 'ar'), ('ست', 'digit', '6', 'ar'),
    ('سبعة', 'digit', '7', 'ar'), ('سبع', 'digit', '7', 'ar'), ('ثمانية', 'digit', '8', 'ar'),
    ('ثمان', 'digit', '8', 'ar'), ('ثماني', 'digit', '8', 'ar'), ('تسعة', 'digit', '9', 'ar'),
    ('تسع', 'digit', '9', 'ar')
ON CONFLICT (word) DO NOTHING;

-- Noms d'applis (« loose » : aussi reconnu lettres collées entre les mots)
INSERT INTO public.contact_filter_words (word, kind, loose) VALUES
    ('whatsapp', 'app', TRUE), ('whatsap', 'app', TRUE), ('watsapp', 'app', TRUE), ('watsap', 'app', TRUE),
    ('whatapp', 'app', TRUE), ('ouatsap', 'app', TRUE), ('ouatsapp', 'app', FALSE), ('wassap', 'app', FALSE),
    ('wasap', 'app', FALSE), ('wtsp', 'app', FALSE), ('wsp', 'app', FALSE), ('zap', 'app', FALSE),
    ('zapzap', 'app', FALSE),
    ('telegram', 'app', TRUE), ('telegramme', 'app', FALSE), ('telegrame', 'app', FALSE),
    ('telgram', 'app', FALSE), ('tlgrm', 'app', FALSE),
    ('instagram', 'app', TRUE), ('insta', 'app', FALSE), ('instag', 'app', FALSE), ('ig', 'app', FALSE),
    ('snapchat', 'app', TRUE), ('snap', 'app', FALSE),
    ('facebook', 'app', TRUE), ('fb', 'app', FALSE), ('messenger', 'app', TRUE),
    ('tiktok', 'app', TRUE), ('viber', 'app', FALSE), ('wechat', 'app', FALSE), ('skype', 'app', FALSE),
    ('discord', 'app', TRUE),
    ('واتساب', 'app', FALSE), ('واتس', 'app', FALSE), ('تلغرام', 'app', FALSE), ('تليجرام', 'app', FALSE),
    ('تيليجرام', 'app', FALSE), ('انستغرام', 'app', FALSE), ('انستجرام', 'app', FALSE), ('انستا', 'app', FALSE),
    ('سناب', 'app', FALSE), ('سنابشات', 'app', FALSE), ('فيسبوك', 'app', FALSE), ('تيكتوك', 'app', FALSE)
ON CONFLICT (word) DO NOTHING;

-- E-mail : fournisseurs et « arobase »
INSERT INTO public.contact_filter_words (word, kind, loose) VALUES
    ('gmail', 'email', FALSE), ('yahoo', 'email', FALSE), ('hotmail', 'email', TRUE),
    ('outlook', 'email', TRUE), ('icloud', 'email', TRUE), ('ymail', 'email', FALSE),
    ('protonmail', 'email', TRUE), ('gmx', 'email', FALSE), ('aol', 'email', FALSE), ('msn', 'email', FALSE),
    ('arobase', 'email', FALSE), ('arobas', 'email', FALSE), ('arroba', 'email', FALSE)
ON CONFLICT (word) DO NOTHING;

-- Extensions de sites (« loose » : aussi avec des espaces autour du point, ex. « monsite . com »)
INSERT INTO public.contact_filter_words (word, kind, loose) VALUES
    ('com', 'tld', TRUE), ('net', 'tld', TRUE), ('org', 'tld', TRUE),
    ('info', 'tld', FALSE), ('io', 'tld', FALSE), ('ly', 'tld', FALSE), ('app', 'tld', FALSE),
    ('xyz', 'tld', FALSE), ('site', 'tld', FALSE), ('online', 'tld', FALSE), ('link', 'tld', FALSE),
    ('shop', 'tld', FALSE), ('store', 'tld', FALSE), ('biz', 'tld', FALSE), ('tv', 'tld', FALSE),
    ('gg', 'tld', FALSE), ('ee', 'tld', FALSE), ('fr', 'tld', FALSE), ('cd', 'tld', FALSE),
    ('cg', 'tld', FALSE), ('ci', 'tld', FALSE), ('sn', 'tld', FALSE), ('cm', 'tld', FALSE),
    ('ga', 'tld', FALSE), ('mg', 'tld', FALSE), ('ng', 'tld', FALSE), ('za', 'tld', FALSE),
    ('uk', 'tld', FALSE), ('ru', 'tld', FALSE), ('page', 'tld', FALSE), ('live', 'tld', FALSE),
    ('club', 'tld', FALSE), ('vip', 'tld', FALSE)
ON CONFLICT (word) DO NOTHING;

-- Adresses courtes complètes (WhatsApp, Telegram, Messenger)
INSERT INTO public.contact_filter_words (word, kind) VALUES
    ('wa.me', 'domain'), ('t.me', 'domain'), ('m.me', 'domain')
ON CONFLICT (word) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. RÉGLAGES
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description) VALUES
    ('contact_filter_enabled', 'true'::JSONB,
     'Messagerie : refuser les numéros, e-mails, liens, pseudos et noms d''applis dans les messages'),
    ('contact_filter_min_digits', '8'::JSONB,
     'Messagerie : nombre de chiffres à la suite qui fait un numéro de téléphone (entre 6 et 15)'),
    ('contact_filter_history_messages', '3'::JSONB,
     'Messagerie : nombre de messages précédents de la même personne regardés avec le nouveau (0 = aucun)'),
    ('contact_filter_history_minutes', '30'::JSONB,
     'Messagerie : ces messages précédents comptent s''ils ont moins de ce nombre de minutes')
ON CONFLICT (key) DO NOTHING;

-- Lecture d'un réglage entier, borné (valeur par défaut si absent ou mal écrit)
CREATE OR REPLACE FUNCTION public._cf_setting_int(p_key TEXT, p_default INT, p_min INT, p_max INT)
RETURNS INT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT LEAST(p_max, GREATEST(p_min, COALESCE((
        SELECT CASE WHEN (value #>> '{}') ~ '^\s*-?[0-9]{1,6}\s*$' THEN (value #>> '{}')::INT END
        FROM public.app_config WHERE key = p_key
    ), p_default)));
$$;

-- ------------------------------------------------------------------------------
-- 3. NETTOYAGE DU TEXTE AVANT LA RECHERCHE
-- ------------------------------------------------------------------------------
-- Minuscules, sans accents ; chiffres « spéciaux » (０８, ①, 𝟖, ٨, ۸, 8️⃣) → 0-9 ;
-- lettres cyrilliques / grecques qui imitent des lettres latines → latines ;
-- variantes de lettres arabes (أ إ آ → ا, ة → ه, ى → ي).
CREATE OR REPLACE FUNCTION public._cf_fold(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT lower(translate(
        regexp_replace(
            normalize(COALESCE(p_text, ''), NFKD),
            '[̀-ͯؐ-ًؚ-ٰٟۖ-ۭ⃐-⃿︀-️​-‏⁠﻿­]',
            '', 'g'),
        '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'
            || 'аеорсхуіјѕԁӏкмтАВЕКМНОРСТХУІЈЅ'
            || 'ΑΒΕΖΗΙΚΜΝΟΡΤΥΧοαεικνρτυ'
            || 'ةى',
        '01234567890123456789'
            || 'aeopcxyijsdlkmtabekmhopctxyijs'
            || 'abezhikmnoptyxoaeikvptu'
            || 'هي'
    ));
$$;

-- ------------------------------------------------------------------------------
-- 4. RECHERCHE : renvoie 'phone', 'email', 'link', 'handle', 'app', ou NULL si rien
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._cf_find(p_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_min INT;
    v_t TEXT;
    v_d TEXT;
    v_l TEXT;
    v_squash TEXT;
    v_tokens TEXT[];
    v_digits JSONB;
    v_apps TEXT[];
    v_apps_loose TEXT[];
    v_mails TEXT[];
    v_mails_loose TEXT[];
    v_tlds TEXT;
    v_tlds_loose TEXT;
    v_domains TEXT[];
    v_word TEXT;
    i INT;
BEGIN
    IF p_text IS NULL OR btrim(p_text) = '' THEN
        RETURN NULL;
    END IF;

    v_min := public._cf_setting_int('contact_filter_min_digits', 8, 6, 15);

    -- Mots actifs, nettoyés comme le texte (seulement lettres et chiffres : sûrs dans une recherche)
    SELECT
        COALESCE(jsonb_object_agg(w.f, w.digit) FILTER (WHERE w.kind = 'digit'), '{}'::JSONB),
        COALESCE(array_agg(w.f) FILTER (WHERE w.kind = 'app'), '{}'),
        COALESCE(array_agg(w.f) FILTER (WHERE w.kind = 'app' AND w.loose AND w.f ~ '^[a-z]{5,}$'), '{}'),
        COALESCE(array_agg(w.f) FILTER (WHERE w.kind = 'email'), '{}'),
        COALESCE(array_agg(w.f) FILTER (WHERE w.kind = 'email' AND w.loose AND w.f ~ '^[a-z]{5,}$'), '{}'),
        string_agg(w.f, '|') FILTER (WHERE w.kind = 'tld' AND w.f ~ '^[a-z0-9]+$'),
        string_agg(w.f, '|') FILTER (WHERE w.kind = 'tld' AND w.loose AND w.f ~ '^[a-z0-9]+$'),
        COALESCE(array_agg(w.f) FILTER (WHERE w.kind = 'domain' AND w.f ~ '^[a-z0-9]+(\.[a-z0-9]+)+$'), '{}')
    INTO v_digits, v_apps, v_apps_loose, v_mails, v_mails_loose, v_tlds, v_tlds_loose, v_domains
    FROM (
        SELECT kind, digit, loose, public._cf_fold(word) AS f
        FROM public.contact_filter_words
        WHERE is_active
    ) w
    WHERE w.f ~ '^[a-z0-9ء-ي.]+$';

    v_t := public._cf_fold(p_text);

    -- 1. E-mail et @pseudo
    IF v_tlds IS NOT NULL AND v_t ~ ('[a-z0-9._%+-]\s*@\s*[a-z0-9-]+\s*\.\s*(' || v_tlds || ')\M') THEN
        RETURN 'email';
    END IF;
    IF v_t ~ '@[a-z0-9._]{3,}' THEN
        RETURN 'handle';
    END IF;
    IF v_tlds IS NOT NULL AND v_t ~ (
        '[a-z0-9._-]{2,}\s*[\(\[\{<]?\s*\m(at|arobase|arobas|arroba)\M\s*[\)\]\}>]?\s*[a-z0-9-]{2,}\s*'
        || '([\(\[\{<]?\s*\.\s*[\)\]\}>]?|\m(dot|point|punto|ponto)\M)\s*(' || v_tlds || ')\M'
    ) THEN
        RETURN 'email';
    END IF;

    -- 2. Liens
    IF v_t ~ '\mhttps?\M|\mwww\M|:\s*/\s*/' THEN
        RETURN 'link';
    END IF;
    IF v_tlds IS NOT NULL AND (
        v_t ~ ('[a-z0-9-]{2,}(\.|\(\.\)|\[\.\])(' || v_tlds || ')\M')
        OR v_t ~ ('[a-z0-9-]{2,}\s+(dot|point|punto|ponto)\s+(' || v_tlds || ')\M')
        OR (v_tlds_loose IS NOT NULL
            AND v_t ~ ('[a-z0-9-]{2,}\s*(\.|\(\s*\.\s*\)|\[\s*\.\s*\])\s*(' || v_tlds_loose || ')\M'))
    ) THEN
        RETURN 'link';
    END IF;
    FOREACH v_word IN ARRAY v_domains LOOP
        IF regexp_replace(v_t, '\s+', '', 'g') ~ ('(^|[^a-z0-9])' || replace(v_word, '.', '\.') || '($|[^a-z0-9])') THEN
            RETURN 'link';
        END IF;
    END LOOP;

    -- 3. Numéros : chiffres en lettres → chiffres
    SELECT string_agg(COALESCE(v_digits ->> r.m[1], r.m[1]), '' ORDER BY r.n) INTO v_d
    FROM regexp_matches(v_t, '([a-zء-ي]+|[^a-zء-ي]+)', 'g') WITH ORDINALITY AS r(m, n);
    v_d := COALESCE(v_d, '');
    -- lettres qui imitent des chiffres, collées à un chiffre : o → 0, i / l → 1
    FOR i IN 1..3 LOOP
        v_d := regexp_replace(v_d, '(?<=[0-9])o|o(?=[0-9])', '0', 'g');
        v_d := regexp_replace(v_d, '(?<=[0-9])[il]|[il](?=[0-9])', '1', 'g');
    END LOOP;
    -- heures (14:30) et dates avec l'année (21/12/1998) : pas des numéros
    v_d := regexp_replace(v_d, '(?<![0-9:])([01]?[0-9]|2[0-3])\s?:\s?([0-5][0-9])(?![0-9]|\s?:\s?[0-9])', '\1h\2', 'g');
    v_d := regexp_replace(v_d, '(?<![0-9])(?<![0-9][ ./-])[0-9]{1,2}[/.-][0-9]{1,2}[/.-](19|20)[0-9]{2}(?![ ./-]?[0-9])', ' x ', 'g');
    -- espaces, points, tirets, emojis… entre deux chiffres (au plus 3 signes) : retirés
    v_d := regexp_replace(v_d, '([0-9])[^a-zء-ي0-9]{1,3}(?=[0-9])', '\1', 'g');
    IF v_d ~ ('[0-9]{' || v_min || ',}') THEN
        RETURN 'phone';
    END IF;

    -- 4. Applis et fournisseurs d'e-mail
    -- chiffres qui imitent des lettres (wh4ts4pp, 1nsta) ; lettres espacées (w h a t s a p p) recollées
    v_l := translate(v_t, '013457@$', 'oieasta' || 's');
    v_l := regexp_replace(v_l, '(?<![a-zء-ي])([a-z])[^a-zء-ي0-9\n]{1,2}(?=[a-z](?![a-z]))', '\1', 'g');
    v_tokens := regexp_split_to_array(v_l, '[^a-zء-ي]+');
    IF v_tokens && v_apps THEN
        RETURN 'app';
    END IF;
    IF v_tokens && v_mails THEN
        RETURN 'email';
    END IF;
    v_squash := regexp_replace(v_l, '[^a-z]+', '', 'g');
    IF EXISTS (SELECT 1 FROM unnest(v_apps_loose) a WHERE position(a IN v_squash) > 0) THEN
        RETURN 'app';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_mails_loose) a WHERE position(a IN v_squash) > 0) THEN
        RETURN 'email';
    END IF;

    RETURN NULL;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. DÉCLENCHEUR : chaque message texte est vérifié avant d'être enregistré
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._messages_contact_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_kind TEXT;
    v_prev TEXT;
    v_count INT;
    v_minutes INT;
BEGIN
    -- Cadeaux et lignes d'appel : écrits par le serveur seulement (voir la règle plus bas)
    IF COALESCE(NEW.message_type, 'text') IN ('gift', 'call') THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.content IS NOT DISTINCT FROM OLD.content THEN
        RETURN NEW;
    END IF;
    IF COALESCE((SELECT value #>> '{}' FROM public.app_config WHERE key = 'contact_filter_enabled'), 'true') = 'false' THEN
        RETURN NEW;
    END IF;

    v_kind := public._cf_find(NEW.content);

    -- Numéro envoyé en plusieurs morceaux : on regarde aussi les derniers messages de la même personne
    IF v_kind IS NULL AND TG_OP = 'INSERT' THEN
        v_count := public._cf_setting_int('contact_filter_history_messages', 3, 0, 10);
        v_minutes := public._cf_setting_int('contact_filter_history_minutes', 30, 1, 1440);
        IF v_count > 0 THEN
            SELECT string_agg(m.content, E'\n' ORDER BY m.created_at) INTO v_prev
            FROM (
                SELECT content, created_at
                FROM public.messages
                WHERE conversation_id = NEW.conversation_id
                  AND sender_id = NEW.sender_id
                  AND COALESCE(message_type, 'text') = 'text'
                  AND created_at > NOW() - make_interval(mins => v_minutes)
                ORDER BY created_at DESC
                LIMIT v_count
            ) m;
            -- (si les anciens messages contenaient déjà quelque chose, on ne bloque pas le nouveau pour ça)
            IF v_prev IS NOT NULL AND public._cf_find(v_prev) IS NULL THEN
                v_kind := public._cf_find(v_prev || E'\n' || NEW.content);
            END IF;
        END IF;
    END IF;

    IF v_kind IS NOT NULL THEN
        RAISE EXCEPTION 'KAREA_CONTACT_BLOCKED' USING ERRCODE = 'P0001', HINT = v_kind;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_contact_guard ON public.messages;
CREATE TRIGGER trg_messages_contact_guard
BEFORE INSERT OR UPDATE OF content ON public.messages
FOR EACH ROW EXECUTE FUNCTION public._messages_contact_guard();

-- ------------------------------------------------------------------------------
-- 6. RÈGLES POUR LES MEMBRES
-- ------------------------------------------------------------------------------
-- Un membre n'écrit lui-même que des messages texte (cadeaux et lignes d'appel : serveur seulement)
DROP POLICY IF EXISTS "Messages : les membres écrivent seulement du texte" ON public.messages;
CREATE POLICY "Messages : les membres écrivent seulement du texte"
ON public.messages AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
    COALESCE(message_type, 'text') = 'text'
    AND gift_id IS NULL
    AND call_log_session_id IS NULL
    AND call_duration_seconds IS NULL
);

-- Un message envoyé ne peut plus être modifié par un membre : seule la case « lu » peut changer
REVOKE UPDATE ON public.messages FROM anon, authenticated;
GRANT UPDATE (is_read) ON public.messages TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. DROITS DES FONCTIONS (internes : jamais appelées par l'appli)
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._cf_setting_int(TEXT, INT, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._cf_fold(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._cf_find(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._messages_contact_guard() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 8. VÉRIFICATION (une seule ligne : les colonnes « ok_… » doivent être à true)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM public.contact_filter_words WHERE is_active) >= 150 AS ok_mots,
    (SELECT count(*) FROM public.app_config WHERE key IN ('contact_filter_enabled', 'contact_filter_min_digits',
        'contact_filter_history_messages', 'contact_filter_history_minutes')) = 4 AS ok_reglages,
    EXISTS (SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgname = 'trg_messages_contact_guard'
        AND tgrelid = 'public.messages'::regclass) AS ok_declencheur,
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages'
        AND policyname = 'Messages : les membres écrivent seulement du texte' AND permissive = 'RESTRICTIVE') AS ok_regle_texte,
    has_column_privilege('authenticated', 'public.messages', 'is_read', 'UPDATE')
        AND NOT has_column_privilege('authenticated', 'public.messages', 'content', 'UPDATE')
        AND NOT has_column_privilege('authenticated', 'public.messages', 'message_type', 'UPDATE')
        AND NOT has_function_privilege('authenticated', 'public._cf_find(text)', 'EXECUTE')
        AND NOT has_table_privilege('authenticated', 'public.contact_filter_words', 'SELECT') AS ok_droits,
    public._cf_find('appelle-moi : zéro huit un deux trois quatre cinq six sept') = 'phone'
        AND public._cf_find('je n''ai pas WhatsApp') = 'app'
        AND public._cf_find('awa arobase gmail point com') = 'email'
        AND public._cf_find('Bonjour ! J''ai 25 ans, on se voit à 14:30 ?') IS NULL AS ok_essai,
    (SELECT string_agg(p.proname, ', ' ORDER BY p.proname)
     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosrc ~* '(insert\s+into|update)\s+(public\.)?messages\M') AS fonctions_qui_ecrivent_des_messages;
