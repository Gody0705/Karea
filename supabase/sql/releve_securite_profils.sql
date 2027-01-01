-- ==============================================================================
-- KAREA - RELEVÉ AVANT « SÉCURITÉ DES PROFILS »  (LECTURE SEULE)
-- Fichier : supabase/sql/releve_securite_profils.sql
--
-- UNE SEULE REQUÊTE SELECT : rien n'est créé, modifié ni effacé, aucune donnée personnelle n'est
-- affichée (seulement des noms de colonnes, des droits, des textes de règles et de fonctions,
-- et des nombres d'ensemble).
--
-- But : préparer le masquage de token_balance, earned_tokens et birthdate pour les autres membres
-- (droits par colonne sur public.profiles), sans rien casser :
--   - connaître les VRAIES colonnes de profiles en production (la liste des colonnes visibles
--     doit être exacte, sinon une page qui en demande une absente tombe en erreur) ;
--   - connaître les droits actuels et le texte exact des règles de lecture (l'âge sera donné par
--     une fonction qui applique les mêmes règles) ;
--   - trouver toute fonction, règle ou vue SANS les droits de la base qui lit profiles : c'est
--     elle qui casserait quand les membres ne pourront plus lire certaines colonnes ;
--   - vérifier que le temps réel de Supabase respecte les droits par colonne (les colonnes
--     cachées doivent aussi disparaître des messages en direct) ;
--   - relever les empreintes des fonctions de facturation et d'appel : le verrou (SQL n°2)
--     vérifiera qu'elles n'ont pas changé.
--
-- Prudence : les tables facultatives (realtime.schema_migrations, realtime.subscription) et la
-- colonne attnames de pg_publication_tables ne sont lues que si elles existent et sont lisibles ;
-- sinon la ligne le dit et le reste du relevé continue.
--
-- À exécuter dans Supabase > SQL Editor. Puis envoyer TOUT le résultat (au-dessus du tableau :
-- « Export » > « Copy as JSON », ou « Download CSV »). Certaines cases sont longues (textes de
-- fonctions) : l'export les garde en entier, l'affichage du tableau les coupe.
--
-- Ce qu'il montre (colonne « partie ») :
--   A  Table profiles : sécurité des lignes (RLS), propriétaire, droits sur toute la table par rôle.
--   B  Chaque colonne de profiles : type, droits actuels des membres (lire, ajouter, modifier) et
--      des visiteurs sans compte (lire), droits déjà posés sur la colonne, et ce que prévoit le
--      plan validé (visible / CACHÉE). Puis les colonnes de la liste visible ABSENTES en production.
--   C  Règles d'accès (RLS) de profiles : texte complet et empreintes ; fonctions qu'elles appellent.
--   D  Déclencheurs de profiles : fonction, droits de la base ou non, texte si nécessaire.
--   E  Fonctions qui parlent de profiles SANS les droits de la base (texte complet si elles lisent la
--      table) ; fonctions AVEC les droits de la base, appelables par un membre, qui lisent une colonne
--      cachée (pour vérifier qu'aucune ne renvoie le solde ou la naissance d'une autre personne).
--   F  Règles d'accès des AUTRES tables (tous schémas, stockage compris) qui lisent profiles.
--   G  Vues qui dépendent de profiles.
--   H  Temps réel : publication, identité de réplique, fonctions de Supabase Realtime (droits par
--      colonne pris en compte ou non), texte de realtime.apply_rls, version, abonnements à profiles.
--   I  Noms prévus (get_my_profile, get_profile_age) : libres ou déjà pris.
--   J  Empreintes des fonctions de facturation et d'appel (référence pour le verrou).
--   K  Version de PostgreSQL.
-- ==============================================================================

WITH
-- Liste des colonnes visibles validée le 2027-01-01 (plan « sécurité des profils »)
visibles(col) AS (VALUES
    ('id'), ('gender'), ('first_name'), ('bio'), ('city'), ('country'), ('avatar_url'), ('interests'),
    ('status'), ('in_call'), ('last_seen_at'), ('price_per_minute'), ('accepts_video_calls'),
    ('is_verified'), ('is_karea_pick'), ('is_profile_completed'), ('account_status'), ('suspended_until'),
    ('created_at'), ('updated_at')
),
-- Colonnes sensibles : jamais visibles pour les autres membres
sensibles(col) AS (VALUES ('token_balance'), ('earned_tokens'), ('birthdate')),
prof AS (SELECT to_regclass('public.profiles')::OID AS oid),
-- Colonnes réelles de profiles
cols AS (
    SELECT a.attnum, a.attname::TEXT AS col, format_type(a.atttypid, a.atttypmod) AS typ, a.attnotnull,
           pg_get_expr(d.adbin, d.adrelid) AS defaut, a.attacl::TEXT AS acl,
           has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') AS m_lire,
           has_column_privilege('authenticated', a.attrelid, a.attnum, 'INSERT') AS m_ajouter,
           has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE') AS m_modifier,
           has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT') AS v_lire
    FROM pg_attribute a
    JOIN prof ON a.attrelid = prof.oid
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attnum > 0 AND NOT a.attisdropped
),
-- Fonctions des schémas de Karea (hors schémas du système et de Supabase)
fnall AS (
    SELECT p.oid, n.nspname::TEXT AS sch, p.proname::TEXT AS proname, p.oid::REGPROCEDURE::TEXT AS sig,
           p.prosecdef, p.proconfig, p.prosrc, l.lanname::TEXT AS langage,
           p.prorettype = 'trigger'::REGTYPE AS est_declencheur
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE p.prokind IN ('f', 'p')
      AND n.nspname NOT LIKE 'pg\_%'
      AND n.nspname NOT IN ('information_schema', 'auth', 'storage', 'realtime', 'extensions', 'graphql',
                            'graphql_public', 'vault', 'pgsodium', 'pgsodium_masks', 'cron', 'net',
                            'supabase_functions', 'supabase_migrations', 'pgbouncer', '_realtime',
                            '_analytics', 'tiger', 'topology')
),
-- Celles qui parlent de profiles, avec ce qu'elles en lisent
fnprof AS (
    SELECT f.*,
           f.prosrc ~* '\m(token_balance|earned_tokens|birthdate)\M' AS lit_cachee,
           f.prosrc ~* '(from|join|update|into)\s+("?public"?\.)?"?profiles"?\M' AS lit_table,
           (f.prosrc ~* 'profiles"?\s*%rowtype'
            OR f.prosrc ~* 'select\s+\*\s+(into\s+\S+\s+)?from\s+("?public"?\.)?"?profiles\M'
            OR f.prosrc ~* '\mprofiles"?\s*\.\s*\*') AS lit_tout,
           array_to_string(ARRAY(SELECT DISTINCT lower(m[1])
                                 FROM regexp_matches(f.prosrc, '\m(token_balance|earned_tokens|birthdate)\M', 'gi') AS m
                                 ORDER BY 1), '/') AS cachees_lues
    FROM fnall f
    WHERE f.prosrc ~* '\mprofiles\M'
),
-- Déclencheurs de profiles
trg AS (
    SELECT t.oid, t.tgname::TEXT AS tgname, t.tgenabled, p.oid AS fn_oid, p.oid::REGPROCEDURE::TEXT AS fn_sig,
           p.prosecdef, p.prosrc
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    JOIN prof ON t.tgrelid = prof.oid
    WHERE NOT t.tgisinternal
),
-- Fonctions appelées par les règles de profiles
fn_regles AS (
    SELECT p.oid, p.oid::REGPROCEDURE::TEXT AS sig, p.prosecdef, p.proconfig,
           md5(regexp_replace(p.prosrc, '\s+', '', 'g')) AS empreinte
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('can_view_unverified_profile', 'is_account_restricted', 'is_admin', '_is_full_admin')
),
-- Fonctions de facturation et d'appel (J)
fn_fact AS (
    SELECT p.oid, p.oid::REGPROCEDURE::TEXT AS sig, p.prosecdef, p.proconfig,
           md5(regexp_replace(p.prosrc, '\s+', '', 'g')) AS empreinte
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('start_direct_call', '_prepare_direct_call', '_call_bill_due', 'accept_direct_call',
                        'process_call_billing_tick', 'end_direct_call', '_call_close', '_call_paid_seconds',
                        'female_call_price', 'find_random_match', 'send_gift', 'enforce_call_verification',
                        '_free_call_status', 'get_call_token_window', '_call_cleanup_stale')
)
SELECT ordre, partie, objet, detail FROM (

    -- ---------------------------------------------------------------- A
    SELECT 1000 AS ordre, 'A' AS partie, 'Table public.profiles' AS objet,
           CASE WHEN c.oid IS NULL THEN 'TABLE ABSENTE'
                ELSE format('sécurité des lignes (RLS) active : %s ; forcée : %s ; propriétaire : %s ; colonnes : %s',
                            c.relrowsecurity, c.relforcerowsecurity, c.relowner::REGROLE::TEXT,
                            (SELECT count(*) FROM cols))
           END AS detail
    FROM prof LEFT JOIN pg_class c ON c.oid = prof.oid
    UNION ALL
    SELECT 1001, 'A', 'Droits sur toute la table : ' || r,
           format('lire %s ; ajouter %s ; modifier %s ; effacer %s',
                  has_table_privilege(r, prof.oid, 'SELECT'), has_table_privilege(r, prof.oid, 'INSERT'),
                  has_table_privilege(r, prof.oid, 'UPDATE'), has_table_privilege(r, prof.oid, 'DELETE'))
    FROM prof, unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r
    WHERE prof.oid IS NOT NULL
    UNION ALL
    SELECT 1100, 'A', 'Droits posés sur la table pour ' || CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::REGROLE::TEXT END,
           string_agg(x.privilege_type, ', ' ORDER BY x.privilege_type)
    FROM pg_class c
    JOIN prof ON c.oid = prof.oid
    CROSS JOIN LATERAL aclexplode(c.relacl) AS x
    GROUP BY x.grantee

    -- ---------------------------------------------------------------- B
    UNION ALL
    SELECT 2000 + cols.attnum, 'B', 'Colonne ' || cols.col,
           format('%s%s%s ; plan : %s ; membres : lire %s, ajouter %s, modifier %s ; sans compte : lire %s ; droits posés sur la colonne : %s',
                  cols.typ,
                  CASE WHEN cols.attnotnull THEN ' non vide' ELSE '' END,
                  CASE WHEN cols.defaut IS NOT NULL THEN ' = ' || cols.defaut ELSE '' END,
                  CASE WHEN s.col IS NOT NULL THEN 'CACHÉE (sensible)'
                       WHEN v.col IS NOT NULL THEN 'visible'
                       ELSE 'CACHÉE (pas dans la liste validée)' END,
                  cols.m_lire, cols.m_ajouter, cols.m_modifier, cols.v_lire,
                  COALESCE(cols.acl, 'aucun'))
    FROM cols
    LEFT JOIN visibles v ON v.col = cols.col
    LEFT JOIN sensibles s ON s.col = cols.col
    UNION ALL
    SELECT 2900, 'B', 'Colonnes de la liste visible ABSENTES en production',
           COALESCE((SELECT string_agg(v.col, ', ' ORDER BY v.col) FROM visibles v
                     WHERE NOT EXISTS (SELECT 1 FROM cols WHERE cols.col = v.col)), 'aucune')
    UNION ALL
    SELECT 2901, 'B', 'Colonnes qui seront CACHÉES aux autres membres',
           COALESCE((SELECT string_agg(cols.col, ', ' ORDER BY cols.attnum) FROM cols
                     WHERE NOT EXISTS (SELECT 1 FROM visibles v WHERE v.col = cols.col)
                        OR EXISTS (SELECT 1 FROM sensibles s WHERE s.col = cols.col)), 'aucune')

    -- ---------------------------------------------------------------- C
    UNION ALL
    SELECT 3000, 'C', 'Règle profiles : ' || pol.policyname,
           format('%s %s pour %s ; condition : %s ; vérification : %s ; empreinte condition %s ; empreinte vérification %s',
                  pol.permissive, pol.cmd, array_to_string(pol.roles, ','),
                  COALESCE(pol.qual, '-'), COALESCE(pol.with_check, '-'),
                  COALESCE(md5(pol.qual), '-'), COALESCE(md5(pol.with_check), '-'))
    FROM pg_policies pol
    WHERE pol.schemaname = 'public' AND pol.tablename = 'profiles'
    UNION ALL
    SELECT 3100, 'C', 'Fonction des règles ' || sig,
           format('empreinte %s ; security definer : %s ; réglages : %s ; membre : %s ; sans compte : %s',
                  empreinte, prosecdef, COALESCE(array_to_string(proconfig, ' '), 'aucun'),
                  has_function_privilege('authenticated', oid, 'EXECUTE'), has_function_privilege('anon', oid, 'EXECUTE'))
    FROM fn_regles
    UNION ALL
    SELECT 3150, 'C', 'Texte de ' || sig, pg_get_functiondef(oid)
    FROM fn_regles
    WHERE sig LIKE 'can_view_unverified_profile(%' OR sig LIKE 'is_account_restricted(%'

    -- ---------------------------------------------------------------- D
    UNION ALL
    SELECT 4000, 'D', 'Déclencheur profiles : ' || tgname,
           format('%s ; fonction %s ; actif : %s ; security definer : %s ; cite une colonne cachée : %s ; lit la table profiles : %s ; empreinte %s',
                  pg_get_triggerdef(oid), fn_sig, tgenabled <> 'D', prosecdef,
                  prosrc ~* '\m(token_balance|earned_tokens|birthdate)\M',
                  prosrc ~* '(from|join|update|into)\s+("?public"?\.)?"?profiles"?\M',
                  md5(regexp_replace(prosrc, '\s+', '', 'g')))
    FROM trg
    UNION ALL
    SELECT 4100, 'D', 'Texte de ' || fn_sig || ' (déclencheur de profiles SANS les droits de la base)',
           pg_get_functiondef(fn_oid)
    FROM (SELECT DISTINCT fn_oid, fn_sig FROM trg
          WHERE NOT prosecdef
            AND (prosrc ~* '\m(token_balance|earned_tokens|birthdate)\M'
                 OR prosrc ~* '(from|join|update|into)\s+("?public"?\.)?"?profiles"?\M')) x

    -- ---------------------------------------------------------------- E
    UNION ALL
    SELECT 5000, 'E', 'SANS les droits de la base : ' || sch || '.' || sig,
           format('langage %s ; déclencheur : %s ; lit la table profiles : %s ; cite une colonne cachée : %s (%s) ; lit TOUT le profil (étoile ou ROWTYPE) : %s ; membre peut l''appeler : %s',
                  langage, est_declencheur, lit_table, lit_cachee, COALESCE(NULLIF(cachees_lues, ''), '-'), lit_tout,
                  has_function_privilege('authenticated', oid, 'EXECUTE'))
    FROM fnprof
    WHERE NOT prosecdef
    UNION ALL
    SELECT 5100, 'E', 'Texte de ' || sch || '.' || sig || ' (SANS les droits de la base, lit profiles)',
           pg_get_functiondef(oid)
    FROM fnprof
    WHERE NOT prosecdef AND (lit_table OR lit_tout OR lit_cachee)
    UNION ALL
    SELECT 5500, 'E', 'Avec les droits de la base, appelable par un membre : ' || sch || '.' || sig,
           format('colonnes cachées citées : %s ; vérifie l''admin : %s ; utilise auth.uid() : %s ; renvoie : %s',
                  cachees_lues,
                  prosrc ~* '(is_admin|_is_full_admin)\s*\(',
                  position('auth.uid()' IN prosrc) > 0,
                  pg_get_function_result(oid))
    FROM fnprof
    WHERE prosecdef AND lit_cachee AND has_function_privilege('authenticated', oid, 'EXECUTE')

    -- ---------------------------------------------------------------- F
    UNION ALL
    SELECT 6000, 'F', 'Règle ' || pol.schemaname || '.' || pol.tablename || ' : ' || pol.policyname,
           format('%s %s pour %s ; cite une colonne cachée : %s ; condition : %s ; vérification : %s',
                  pol.permissive, pol.cmd, array_to_string(pol.roles, ','),
                  (COALESCE(pol.qual, '') || ' ' || COALESCE(pol.with_check, '')) ~* '\m(token_balance|earned_tokens|birthdate)\M',
                  COALESCE(pol.qual, '-'), COALESCE(pol.with_check, '-'))
    FROM pg_policies pol
    WHERE NOT (pol.schemaname = 'public' AND pol.tablename = 'profiles')
      AND (COALESCE(pol.qual, '') || ' ' || COALESCE(pol.with_check, '')) ~* '\mprofiles\M'

    -- ---------------------------------------------------------------- G
    UNION ALL
    SELECT 6500, 'G', 'Vue ' || v.oid::REGCLASS::TEXT,
           format('genre %s ; propriétaire %s ; options %s ; définition : %s',
                  CASE v.relkind WHEN 'm' THEN 'vue matérialisée' ELSE 'vue' END,
                  v.relowner::REGROLE::TEXT, COALESCE(array_to_string(v.reloptions, ' '), 'aucune'),
                  pg_get_viewdef(v.oid, true))
    FROM (SELECT DISTINCT r.ev_class
          FROM pg_depend d
          JOIN pg_rewrite r ON r.oid = d.objid
          JOIN prof ON d.refobjid = prof.oid
          WHERE d.classid = 'pg_rewrite'::REGCLASS AND r.ev_class <> prof.oid) x
    JOIN pg_class v ON v.oid = x.ev_class
    UNION ALL
    SELECT 6501, 'G', 'Nombre de vues qui dépendent de profiles',
           (SELECT count(DISTINCT r.ev_class)::TEXT
            FROM pg_depend d
            JOIN pg_rewrite r ON r.oid = d.objid
            JOIN prof ON d.refobjid = prof.oid
            WHERE d.classid = 'pg_rewrite'::REGCLASS AND r.ev_class <> prof.oid)

    -- ---------------------------------------------------------------- H
    UNION ALL
    SELECT 7000, 'H', 'Publications qui diffusent profiles en direct',
           COALESCE((SELECT string_agg(pt.pubname::TEXT, ', ' ORDER BY pt.pubname)
                     FROM pg_publication_tables pt
                     WHERE pt.schemaname = 'public' AND pt.tablename = 'profiles'), 'aucune')
    UNION ALL
    SELECT 7001, 'H', 'Colonnes diffusées par la publication (liste de colonnes)',
           CASE WHEN NOT EXISTS (SELECT 1 FROM pg_attribute a
                                 WHERE a.attrelid = 'pg_catalog.pg_publication_tables'::REGCLASS AND a.attname = 'attnames')
                THEN 'cette version de PostgreSQL ne connaît pas les listes de colonnes'
                ELSE regexp_replace(query_to_xml(
                         'SELECT pubname, attnames::text AS colonnes FROM pg_catalog.pg_publication_tables WHERE schemaname = ''public'' AND tablename = ''profiles''',
                         true, false, '')::TEXT, '\s+', ' ', 'g')
           END
    UNION ALL
    SELECT 7002, 'H', 'Identité de réplique de profiles (contenu de « old_record »)',
           CASE c.relreplident WHEN 'd' THEN 'par défaut (clé primaire seulement)' WHEN 'f' THEN 'FULL (toute l''ancienne ligne)'
                               WHEN 'n' THEN 'aucune' WHEN 'i' THEN 'index' ELSE c.relreplident::TEXT END
    FROM prof JOIN pg_class c ON c.oid = prof.oid
    UNION ALL
    SELECT 7010, 'H', 'Temps réel : ' || p.oid::REGPROCEDURE::TEXT,
           format('tient compte des droits par colonne (has_column_privilege) : %s ; demande le droit sur toute la table (has_table_privilege) : %s ; empreinte %s',
                  position('has_column_privilege' IN p.prosrc) > 0,
                  position('has_table_privilege' IN p.prosrc) > 0,
                  md5(regexp_replace(p.prosrc, '\s+', '', 'g')))
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'realtime' AND p.prokind = 'f'
    UNION ALL
    SELECT 7011, 'H', 'Temps réel : fonctions du schéma realtime',
           COALESCE((SELECT count(*)::TEXT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     WHERE n.nspname = 'realtime' AND p.prokind = 'f'), '0')
    UNION ALL
    SELECT 7020, 'H', 'Texte de ' || p.oid::REGPROCEDURE::TEXT, pg_get_functiondef(p.oid)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'realtime' AND p.proname IN ('apply_rls', 'subscription_check_filters') AND p.prokind = 'f'
    UNION ALL
    SELECT 7030, 'H', 'Version du temps réel (realtime.schema_migrations)',
           CASE WHEN to_regclass('realtime.schema_migrations') IS NULL THEN 'table absente'
                WHEN NOT has_table_privilege(to_regclass('realtime.schema_migrations'), 'SELECT') THEN 'illisible par ce compte'
                WHEN NOT EXISTS (SELECT 1 FROM pg_attribute a
                                 WHERE a.attrelid = to_regclass('realtime.schema_migrations') AND a.attname = 'version' AND NOT a.attisdropped)
                    THEN 'colonne version absente'
                ELSE regexp_replace(query_to_xml(
                         'SELECT max(version)::text AS derniere, count(*) AS nombre FROM realtime.schema_migrations',
                         true, false, '')::TEXT, '\s+', ' ', 'g')
           END
    UNION ALL
    SELECT 7031, 'H', 'Abonnements en direct à profiles en ce moment (nombre)',
           CASE WHEN to_regclass('realtime.subscription') IS NULL THEN 'table absente'
                WHEN NOT has_table_privilege(to_regclass('realtime.subscription'), 'SELECT') THEN 'illisible par ce compte'
                WHEN NOT EXISTS (SELECT 1 FROM pg_attribute a
                                 WHERE a.attrelid = to_regclass('realtime.subscription') AND a.attname = 'entity' AND NOT a.attisdropped)
                    THEN 'colonne entity absente'
                ELSE regexp_replace(query_to_xml(
                         'SELECT count(*) AS abonnements FROM realtime.subscription WHERE entity = to_regclass(''public.profiles'')',
                         true, false, '')::TEXT, '\s+', ' ', 'g')
           END

    -- ---------------------------------------------------------------- I
    UNION ALL
    SELECT 8000, 'I', 'Nom prévu public.' || x,
           COALESCE((SELECT 'DÉJÀ PRIS : ' || string_agg(p.oid::REGPROCEDURE::TEXT, ', ')
                     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                     WHERE n.nspname = 'public' AND p.proname = x), 'libre')
    FROM unnest(ARRAY['get_my_profile', 'get_profile_age']) AS x
    UNION ALL
    SELECT 8010, 'I', 'Texte de ' || p.oid::REGPROCEDURE::TEXT || ' (nom prévu déjà pris)', pg_get_functiondef(p.oid)
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('get_my_profile', 'get_profile_age') AND p.prokind = 'f'

    -- ---------------------------------------------------------------- J
    UNION ALL
    SELECT 8500, 'J', 'Facturation et appels : ' || sig,
           format('empreinte %s ; security definer : %s ; réglages : %s', empreinte, prosecdef,
                  COALESCE(array_to_string(proconfig, ' '), 'aucun'))
    FROM fn_fact

    -- ---------------------------------------------------------------- K
    UNION ALL
    SELECT 9000, 'K', 'PostgreSQL', version()
) r
ORDER BY ordre, partie, objet;
