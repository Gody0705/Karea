-- ==============================================================================
-- KAREA - SÉCURITÉ DES PROFILS, SQL N°2 : LE VERROU
-- Fichier : supabase/sql/securite_profils_2_verrou.sql
--
-- À exécuter SEULEMENT quand la nouvelle appli (get_my_profile, liste des colonnes permises) est en
-- ligne depuis quelques heures : un téléphone resté sur l'ancienne appli ne pourrait plus lire son
-- propre solde dans la table (il faut recharger la page pour prendre la nouvelle version).
-- Avant : securite_profils_1_fonctions.sql (exécuté en production le 2027-01-01).
--
-- Ce que fait ce fichier, sur public.profiles seulement :
--   1. anon (visiteur sans compte) : plus aucun droit sur la table. Aujourd'hui il a tous les droits
--      posés (relevé du 2027-01-01) mais ne voit aucune ligne (aucune règle de lecture pour lui).
--   2. authenticated (membre connecté) : lecture limitée aux 20 colonnes utiles. Plus personne ne lit
--      token_balance, earned_tokens, birthdate ni is_available_for_random dans la table, pas même sur
--      sa propre ligne : son profil complet passe par get_my_profile(), l'âge par get_profile_age().
--      Ajout et modification de sa propre ligne : inchangés (mêmes droits, mêmes règles, mêmes
--      déclencheurs). Effacer, vider la table, TRIGGER, REFERENCES, MAINTAIN : retirés (l'appli ne
--      s'en sert pas ; effacer ne touchait déjà aucune ligne, faute de règle).
--   3. Les 3 règles en double (mêmes droits que leur jumelle) sont retirées ; les noms du dépôt
--      (supabase/schema.sql) restent. Ce que les règles autorisent ne change pas.
-- Rien d'autre : aucune fonction, aucune autre table. La facturation, les appels et les prix ne sont
-- pas touchés. L'Admin et toutes les fonctions du serveur (SECURITY DEFINER) lisent tout comme avant.
-- service_role (routes du serveur avec la clé service) garde tous ses droits.
--
-- Garde-fou : le script s'arrête AVANT tout changement si la table, ses 24 colonnes, ses règles,
-- les deux fonctions du SQL n°1 ou la facturation ne sont plus celles du relevé du 2027-01-01, ou si
-- une fonction sans SECURITY DEFINER lit la table (elle ne verrait plus les colonnes cachées).
-- Il peut être relancé : il remet le même état.
--
-- RETOUR EN ARRIÈRE (seulement en cas de problème) : exécuter securite_profils_2_retour_arriere.sql,
-- c'est-à-dire cette ligne :
--   REVOKE SELECT ON public.profiles FROM authenticated; GRANT ALL ON public.profiles TO anon, authenticated;
-- (les règles en double ne sont pas recréées : leurs jumelles donnent exactement les mêmes droits).
--
-- Attention pour plus tard : un script qui refait « GRANT ALL ON ALL TABLES IN SCHEMA public TO anon,
-- authenticated » (ou « GRANT ALL ON public.profiles … ») enlève ce verrou. Relancer alors ce fichier.
--
-- À exécuter dans Supabase > SQL Editor, en entier. La dernière requête (CONTRÔLE) doit afficher
-- true dans toutes les colonnes oui/non, et colonnes_de_profiles = 24.
-- ==============================================================================

DO $guard$
DECLARE
    v_cols TEXT[] := ARRAY['id', 'first_name', 'birthdate', 'gender', 'bio', 'city', 'country', 'avatar_url',
                           'is_profile_completed', 'created_at', 'updated_at', 'status', 'last_seen_at',
                           'price_per_minute', 'in_call', 'token_balance', 'earned_tokens',
                           'is_available_for_random', 'is_verified', 'interests', 'account_status',
                           'suspended_until', 'accepts_video_calls', 'is_karea_pick'];
    v_list TEXT;
    v_dup RECORD;
BEGIN
    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'Table public.profiles introuvable. Script arrêté, rien n''a changé.';
    END IF;

    -- 1. Les 24 colonnes du relevé, ni plus ni moins (une nouvelle colonne doit être classée visible ou cachée)
    SELECT string_agg(a.attname::TEXT, ', ' ORDER BY a.attnum) INTO v_list
    FROM pg_attribute a
    WHERE a.attrelid = 'public.profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attname::TEXT <> ALL (v_cols);
    IF v_list IS NOT NULL THEN
        RAISE EXCEPTION 'Colonne(s) de profiles absente(s) du relevé du 2027-01-01 : %. Script arrêté, rien n''a changé (il faut décider si elles sont visibles).', v_list;
    END IF;
    IF (SELECT count(*) FROM pg_attribute
        WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped) <> 24 THEN
        RAISE EXCEPTION 'profiles n''a plus ses 24 colonnes du relevé du 2027-01-01. Script arrêté, rien n''a changé.';
    END IF;

    -- 2. SQL n°1 en place : l'appli lit son profil complet et l'âge par ces deux fonctions
    IF (SELECT count(*) FROM pg_proc p
        WHERE p.oid IN (to_regprocedure('public.get_my_profile()'), to_regprocedure('public.get_profile_age(uuid)'))
          AND p.prosecdef AND position('KAREA-SECURITE-PROFILS-V1' IN p.prosrc) > 0) <> 2
       OR NOT has_function_privilege('authenticated', 'public.get_my_profile()', 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.get_profile_age(uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'get_my_profile / get_profile_age absentes ou modifiées : exécuter d''abord securite_profils_1_fonctions.sql. Script arrêté, rien n''a changé.';
    END IF;

    -- 3. Règles de profiles = celles du relevé : lecture « true » pour authenticated, « femmes non
    --    vérifiées masquées », ajout et modification de sa propre ligne ; aucune autre
    IF EXISTS (SELECT 1 FROM pg_policies
               WHERE schemaname = 'public' AND tablename = 'profiles'
                 AND NOT ((cmd = 'SELECT' AND permissive = 'PERMISSIVE' AND roles = ARRAY['authenticated']::NAME[]
                           AND md5(COALESCE(qual, '')) = 'b326b5062b2f0e69046810717534cb09')
                          OR (cmd = 'SELECT' AND permissive = 'RESTRICTIVE'
                              AND md5(COALESCE(qual, '')) = 'fbc8251fc3be8168221aace8906599ec')
                          OR (cmd = 'INSERT' AND permissive = 'PERMISSIVE'
                              AND md5(COALESCE(with_check, '')) = 'bc9c729a84690340789a4e4f01175335')
                          OR (cmd = 'UPDATE' AND permissive = 'PERMISSIVE'
                              AND md5(COALESCE(qual, '')) = 'bc9c729a84690340789a4e4f01175335' AND with_check IS NULL))) THEN
        RAISE EXCEPTION 'Une règle de profiles n''est plus celle du relevé du 2027-01-01. Script arrêté, rien n''a changé.';
    END IF;
    IF (SELECT count(*) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles' AND permissive = 'RESTRICTIVE') <> 1 THEN
        RAISE EXCEPTION 'La règle restrictive « femmes non vérifiées masquées » n''est plus seule. Script arrêté, rien n''a changé.';
    END IF;
    -- Les règles gardées (noms de supabase/schema.sql) existent
    IF (SELECT count(*) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles'
          AND policyname IN ('Les profils sont visibles par tous les utilisateurs connectés',
                             'Chaque utilisateur crée son propre profil',
                             'Chaque utilisateur met à jour son propre profil')) <> 3 THEN
        RAISE EXCEPTION 'Une des 3 règles de base de profiles (noms de supabase/schema.sql) est absente. Script arrêté, rien n''a changé.';
    END IF;
    -- Chaque règle en double présente est identique à sa jumelle
    FOR v_dup IN
        SELECT d.policyname AS doublon, x.gardee,
               EXISTS (SELECT 1 FROM pg_policies g
                       WHERE g.schemaname = 'public' AND g.tablename = 'profiles' AND g.policyname = x.gardee
                         AND g.permissive = d.permissive AND g.cmd = d.cmd AND g.roles = d.roles
                         AND g.qual IS NOT DISTINCT FROM d.qual AND g.with_check IS NOT DISTINCT FROM d.with_check) AS identique
        FROM (VALUES ('Les profils sont visibles par les utilisateurs connectés', 'Les profils sont visibles par tous les utilisateurs connectés'),
                     ('Un utilisateur insère son propre profil', 'Chaque utilisateur crée son propre profil'),
                     ('Un utilisateur met à jour son propre profil', 'Chaque utilisateur met à jour son propre profil')) AS x(doublon, gardee)
        JOIN pg_policies d ON d.schemaname = 'public' AND d.tablename = 'profiles' AND d.policyname = x.doublon
    LOOP
        IF NOT v_dup.identique THEN
            RAISE EXCEPTION 'La règle « % » n''est pas identique à « % ». Script arrêté, rien n''a changé.', v_dup.doublon, v_dup.gardee;
        END IF;
    END LOOP;

    -- 4. Aucune fonction SANS les droits de la base ne lit la table (relevé : aucune). Les déclencheurs
    --    de profiles qui ne lisent que NEW / OLD ne sont pas concernés.
    SELECT string_agg(p.oid::REGPROCEDURE::TEXT, ', ') INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.prokind IN ('f', 'p') AND NOT p.prosecdef
      AND n.nspname NOT LIKE 'pg\_%'
      AND n.nspname NOT IN ('information_schema', 'auth', 'storage', 'realtime', 'extensions', 'graphql',
                            'graphql_public', 'vault', 'pgsodium', 'pgsodium_masks', 'cron', 'net',
                            'supabase_functions', 'supabase_migrations', 'pgbouncer', '_realtime',
                            '_analytics', 'tiger', 'topology')
      AND (p.prosrc ~* '(from|join|update|into)\s+("?public"?\.)?"?profiles"?\M'
           OR p.prosrc ~* 'profiles"?\s*%rowtype');
    IF v_list IS NOT NULL THEN
        RAISE EXCEPTION 'Fonction(s) sans SECURITY DEFINER qui lisent profiles : %. Script arrêté, rien n''a changé.', v_list;
    END IF;

    -- 5. Règles des AUTRES tables qui lisent profiles : seulement pour les membres connectés et sans
    --    colonne cachée (relevé : messages « Envoi asymétrique », storage « Selfies … titulaire »)
    IF EXISTS (SELECT 1 FROM pg_policies pol
               WHERE NOT (pol.schemaname = 'public' AND pol.tablename = 'profiles')
                 AND (COALESCE(pol.qual, '') || ' ' || COALESCE(pol.with_check, '')) ~* '\mprofiles\M'
                 AND ((COALESCE(pol.qual, '') || ' ' || COALESCE(pol.with_check, '')) ~* '\m(token_balance|earned_tokens|birthdate|is_available_for_random)\M'
                      OR pol.roles && ARRAY['anon', 'public']::NAME[])) THEN
        RAISE EXCEPTION 'Une règle d''une autre table lit une colonne cachée de profiles, ou vaut pour les visiteurs sans compte. Script arrêté, rien n''a changé.';
    END IF;

    -- 6. Aucune vue ne dépend de profiles (relevé : aucune)
    IF EXISTS (SELECT 1 FROM pg_depend d
               JOIN pg_rewrite r ON r.oid = d.objid
               WHERE d.classid = 'pg_rewrite'::regclass AND d.refobjid = 'public.profiles'::regclass
                 AND r.ev_class <> 'public.profiles'::regclass) THEN
        RAISE EXCEPTION 'Une vue dépend de profiles. Script arrêté, rien n''a changé.';
    END IF;

    -- 7. Facturation et appels : textes du relevé du 2027-01-01
    IF (SELECT count(*) FROM (VALUES
            ('public._call_bill_due(uuid)', '03fed0a32444652ac486e1bea8fbf908'),
            ('public._call_cleanup_stale()', '90b52f4a762d14898bfd47fd5b7371af'),
            ('public._call_close(uuid,text,integer)', 'dd9c457a2063e6a1ef981191e38336c0'),
            ('public._call_paid_seconds(uuid,text)', 'e4733f5416ec6f9a86618c860e879c4a'),
            ('public._free_call_status(uuid,uuid)', '33f8bb1acd8cc1fa45e1d50d54d0e089'),
            ('public._prepare_direct_call()', '1e4c42f09aae4ef6ccf2549325c46932'),
            ('public.accept_direct_call(uuid)', '3ce473f8812cf1e5f0f7af7009122ef6'),
            ('public.end_direct_call(uuid,text)', '0910d07ad53b69be8784ae9912eeb652'),
            ('public.enforce_call_verification()', '695e9731f802038c6b722c5e010c5e40'),
            ('public.female_call_price(uuid)', '1f6a2ce538435eb777868a4235356a2b'),
            ('public.find_random_match()', 'bd3eee39249cd2b71bdc6b431caddc61'),
            ('public.get_call_token_window(text)', '057051ba4c85b4eb22b9f24a623798d8'),
            ('public.process_call_billing_tick(uuid,integer)', '4179f8230939f92194dbf5f5e7d385fd'),
            ('public.send_gift(uuid,uuid)', '45151ba48ea5500fe04b782f359c0490'),
            ('public.start_direct_call(uuid)', '409965b9c6c51da400ad43227a7c3647')) AS x(sig, fp)
        JOIN pg_proc p ON p.oid = to_regprocedure(x.sig)
        WHERE md5(regexp_replace(p.prosrc, '\s+', '', 'g')) = x.fp AND p.prosecdef) <> 15 THEN
        RAISE EXCEPTION 'Une fonction de facturation ou d''appel a changé depuis le relevé du 2027-01-01. Script arrêté, rien n''a changé.';
    END IF;
END
$guard$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. VISITEURS SANS COMPTE (anon) : plus aucun droit sur profiles
--    (REVOKE sur la table retire aussi les droits posés colonne par colonne)
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.profiles FROM PUBLIC;
REVOKE ALL ON public.profiles FROM anon;

-- ------------------------------------------------------------------------------
-- 2. MEMBRES CONNECTÉS (authenticated) : lecture des 20 colonnes utiles seulement
-- ------------------------------------------------------------------------------
REVOKE SELECT, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM authenticated;
DO $maintain$
BEGIN
    -- Droit MAINTAIN : PostgreSQL 17 et plus (présent en production, relevé du 2027-01-01)
    IF current_setting('server_version_num')::INTEGER >= 170000 THEN
        EXECUTE 'REVOKE MAINTAIN ON public.profiles FROM authenticated';
    END IF;
END
$maintain$;

GRANT SELECT (id, gender, first_name, bio, city, country, avatar_url, interests,
              status, in_call, last_seen_at, price_per_minute, accepts_video_calls,
              is_verified, is_karea_pick, is_profile_completed, account_status, suspended_until,
              created_at, updated_at)
    ON public.profiles TO authenticated;

-- Ajout et modification de sa propre ligne : droits gardés (règles et déclencheurs inchangés)
GRANT INSERT, UPDATE ON public.profiles TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. RÈGLES EN DOUBLE : retirées (leur jumelle, du même contenu, reste)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Les profils sont visibles par les utilisateurs connectés" ON public.profiles;
DROP POLICY IF EXISTS "Un utilisateur insère son propre profil" ON public.profiles;
DROP POLICY IF EXISTS "Un utilisateur met à jour son propre profil" ON public.profiles;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes oui/non doivent valoir true
-- ------------------------------------------------------------------------------
SELECT
    -- Sans compte : rien (ni la table, ni aucune colonne)
    (NOT has_table_privilege('anon', 'public.profiles', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
     AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                     WHERE a.attrelid = 'public.profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped
                       AND has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT, INSERT, UPDATE, REFERENCES'))) AS rien_sans_compte,
    -- Membres : les 4 colonnes sensibles ne se lisent plus
    (NOT has_table_privilege('authenticated', 'public.profiles', 'SELECT')
     AND NOT has_column_privilege('authenticated', 'public.profiles', 'token_balance', 'SELECT')
     AND NOT has_column_privilege('authenticated', 'public.profiles', 'earned_tokens', 'SELECT')
     AND NOT has_column_privilege('authenticated', 'public.profiles', 'birthdate', 'SELECT')
     AND NOT has_column_privilege('authenticated', 'public.profiles', 'is_available_for_random', 'SELECT')) AS solde_gains_naissance_caches,
    -- Membres : exactement les 20 colonnes de la liste se lisent
    ((SELECT count(*) FROM pg_attribute a
      WHERE a.attrelid = 'public.profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped
        AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')) = 20
     AND (SELECT count(*) FROM pg_attribute a
          WHERE a.attrelid = 'public.profiles'::regclass AND a.attnum > 0 AND NOT a.attisdropped
            AND has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')
            AND a.attname IN ('id', 'gender', 'first_name', 'bio', 'city', 'country', 'avatar_url', 'interests',
                              'status', 'in_call', 'last_seen_at', 'price_per_minute', 'accepts_video_calls',
                              'is_verified', 'is_karea_pick', 'is_profile_completed', 'account_status',
                              'suspended_until', 'created_at', 'updated_at')) = 20) AS vingt_colonnes_visibles,
    -- Membres : ajout et modification de sa ligne gardés, effacer et vider retirés
    (has_table_privilege('authenticated', 'public.profiles', 'INSERT')
     AND has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
     AND NOT has_table_privilege('authenticated', 'public.profiles', 'DELETE, TRUNCATE, REFERENCES, TRIGGER')) AS ecriture_de_son_profil_gardee,
    -- Son profil complet et l'âge : par les fonctions du SQL n°1
    (has_function_privilege('authenticated', 'public.get_my_profile()', 'EXECUTE')
     AND has_function_privilege('authenticated', 'public.get_profile_age(uuid)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.get_my_profile()', 'EXECUTE')) AS fonctions_de_lecture_en_place,
    -- Serveur (clé service) : tous ses droits
    has_table_privilege('service_role', 'public.profiles', 'SELECT, INSERT, UPDATE, DELETE') AS serveur_inchange,
    -- Règles : une de chaque, mêmes contenus qu'avant, plus de double
    ((SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles') = 4
     AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'
                 AND policyname = 'Les profils sont visibles par tous les utilisateurs connectés'
                 AND cmd = 'SELECT' AND permissive = 'PERMISSIVE' AND md5(COALESCE(qual, '')) = 'b326b5062b2f0e69046810717534cb09')
     AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'
                 AND cmd = 'SELECT' AND permissive = 'RESTRICTIVE' AND md5(COALESCE(qual, '')) = 'fbc8251fc3be8168221aace8906599ec')
     AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'
                 AND policyname = 'Chaque utilisateur crée son propre profil'
                 AND cmd = 'INSERT' AND md5(COALESCE(with_check, '')) = 'bc9c729a84690340789a4e4f01175335')
     AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'
                 AND policyname = 'Chaque utilisateur met à jour son propre profil'
                 AND cmd = 'UPDATE' AND md5(COALESCE(qual, '')) = 'bc9c729a84690340789a4e4f01175335')) AS regles_sans_double,
    (SELECT count(*) = 15 AND bool_and(md5(regexp_replace(p.prosrc, '\s+', '', 'g')) = x.fp)
     FROM (VALUES
         ('public._call_bill_due(uuid)', '03fed0a32444652ac486e1bea8fbf908'),
         ('public._call_cleanup_stale()', '90b52f4a762d14898bfd47fd5b7371af'),
         ('public._call_close(uuid,text,integer)', 'dd9c457a2063e6a1ef981191e38336c0'),
         ('public._call_paid_seconds(uuid,text)', 'e4733f5416ec6f9a86618c860e879c4a'),
         ('public._free_call_status(uuid,uuid)', '33f8bb1acd8cc1fa45e1d50d54d0e089'),
         ('public._prepare_direct_call()', '1e4c42f09aae4ef6ccf2549325c46932'),
         ('public.accept_direct_call(uuid)', '3ce473f8812cf1e5f0f7af7009122ef6'),
         ('public.end_direct_call(uuid,text)', '0910d07ad53b69be8784ae9912eeb652'),
         ('public.enforce_call_verification()', '695e9731f802038c6b722c5e010c5e40'),
         ('public.female_call_price(uuid)', '1f6a2ce538435eb777868a4235356a2b'),
         ('public.find_random_match()', 'bd3eee39249cd2b71bdc6b431caddc61'),
         ('public.get_call_token_window(text)', '057051ba4c85b4eb22b9f24a623798d8'),
         ('public.process_call_billing_tick(uuid,integer)', '4179f8230939f92194dbf5f5e7d385fd'),
         ('public.send_gift(uuid,uuid)', '45151ba48ea5500fe04b782f359c0490'),
         ('public.start_direct_call(uuid)', '409965b9c6c51da400ad43227a7c3647')) AS x(sig, fp)
     JOIN pg_proc p ON p.oid = to_regprocedure(x.sig)) AS facturation_et_appels_inchanges,
    (SELECT count(*) FROM pg_attribute
     WHERE attrelid = 'public.profiles'::regclass AND attnum > 0 AND NOT attisdropped) AS colonnes_de_profiles;
