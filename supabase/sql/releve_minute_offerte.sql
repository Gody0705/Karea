-- ==============================================================================
-- KAREA - RELEVÉ AVANT « MINUTE OFFERTE » ET « MESSAGES D'ACCUEIL »  (LECTURE SEULE)
-- Fichier : supabase/sql/releve_minute_offerte.sql
--
-- UNE SEULE REQUÊTE SELECT : rien n'est créé, modifié ni effacé, aucune donnée personnelle n'est
-- affichée (seulement des textes de fonctions, des réglages et des nombres d'ensemble).
--
-- Cette version ne suppose aucune colonne :
--   - elle lit surtout les tables de description de la base (pg_proc, pg_attribute,
--     information_schema...), qui existent toujours ;
--   - les droits sur les colonnes sont vérifiés par leur numéro dans la table, jamais par leur nom
--     (la 1re version testait des colonnes d'une autre table « messages », realtime.messages :
--     erreur 42703 sur « topic ») ;
--   - chaque comptage (parties H et J) n'est lancé que si TOUTES ses colonnes existent ; sinon la
--     ligne dit lesquelles manquent, et le reste du relevé continue ;
--   - les tâches pg_cron ne sont lues que si la table cron.job existe, a les colonnes attendues et
--     peut être lue par ce compte.
--
-- À exécuter dans Supabase > SQL Editor. Puis envoyer TOUT le résultat (au-dessus du tableau :
-- « Export » > « Copy as JSON », ou « Download CSV »). Certaines cases sont longues (textes de
-- fonctions) : l'export les garde en entier, l'affichage du tableau les coupe.
--
-- Ce qu'il montre (colonne « partie ») :
--   A  Fonctions d'appel et de facturation : empreinte md5 du texte de production, identique ou non
--      à la copie du dépôt, SECURITY DEFINER, search_path, qui peut l'appeler.
--   B  Texte complet de start_direct_call (le dépôt n'en a qu'une vieille copie) et de toute
--      fonction de la partie A qui n'est plus identique au dépôt.
--   C  Déclencheurs de call_sessions, transactions, messages et conversations ; texte de ceux de
--      call_sessions qui lisent le solde (en dehors de _prepare_direct_call).
--   D  Autres fonctions liées : contrôle du solde, appels de start_direct_call et de _call_bill_due,
--      écritures dans transactions, messages et conversations, lectures des minutes d'appel.
--   E  Contraintes et index : transactions, messages, conversations, push_outbox.
--   F  Règles d'accès (RLS) et droits des membres sur messages et conversations ; temps réel.
--   G  Colonnes des tables utilisées (telles qu'elles sont en production).
--   H  Noms prévus encore libres ; réglages actuels utilisés pour le coût et les messages.
--   I  pg_cron et pg_net (tâche quotidienne du rappel de profil).
--   J  Nombres d'ensemble : nouveaux hommes, appareils, femmes vérifiées sans bio.
--   K  Colonnes dont les prochains scripts auront besoin : présente ou ABSENTE (et celle à créer : libre).
-- ==============================================================================

WITH
-- Fonctions relevées (A)
fns(ordre, sig) AS (VALUES
    (100, 'public.start_direct_call(uuid)'),
    (101, 'public._prepare_direct_call()'),
    (102, 'public._call_bill_due(uuid)'),
    (103, 'public.accept_direct_call(uuid)'),
    (104, 'public.process_call_billing_tick(uuid, integer)'),
    (105, 'public.end_direct_call(uuid, text)'),
    (106, 'public._call_close(uuid, text, integer)'),
    (107, 'public._call_paid_seconds(uuid, text)'),
    (108, 'public.female_call_price(uuid)'),
    (109, 'public.enforce_call_verification()'),
    (110, 'public.find_random_match()'),
    (111, 'public._cf_find(text)'),
    (112, 'public._messages_contact_guard()'),
    (113, 'public._push_on_message()'),
    (114, 'public.get_or_create_conversation(uuid)'),
    (115, 'public.register_device(text, text)'),
    (116, 'public.is_admin()')
),
-- Empreintes des copies du dépôt : md5(regexp_replace(prosrc, '\s+', '', 'g')), même calcul que G3
copies(sig, empreinte, copie) AS (VALUES
    ('public.start_direct_call(uuid)', '6c1eb2db19edade5b20df62a190bc89e', 'migration 20261009120000 / schema.sql'),
    ('public.start_direct_call(uuid)', '41ebfc630608718e6828bd49428e2bbb', 'migration 20261009160000'),
    ('public._prepare_direct_call()', '4855edb05aed6181d958ee5bcfc485e3', 'niveaux_femmes.sql'),
    ('public._call_bill_due(uuid)', 'fbc9a225cb61b4e9390c423212c25ac5', 'g3_facturation_serveur.sql'),
    ('public.accept_direct_call(uuid)', '3ce473f8812cf1e5f0f7af7009122ef6', 'g3_facturation_serveur.sql'),
    ('public.process_call_billing_tick(uuid, integer)', '4179f8230939f92194dbf5f5e7d385fd', 'g3_facturation_serveur.sql'),
    ('public.end_direct_call(uuid, text)', '0910d07ad53b69be8784ae9912eeb652', 'g3_facturation_serveur.sql'),
    ('public._call_close(uuid, text, integer)', 'dd9c457a2063e6a1ef981191e38336c0', 'g3_facturation_serveur.sql'),
    ('public._call_paid_seconds(uuid, text)', 'e4733f5416ec6f9a86618c860e879c4a', 'g3_facturation_serveur.sql'),
    ('public.female_call_price(uuid)', '1f6a2ce538435eb777868a4235356a2b', 'niveaux_femmes.sql'),
    ('public.enforce_call_verification()', '695e9731f802038c6b722c5e010c5e40', 'migration 20261126120000')
),
fn AS (
    SELECT f.ordre, f.sig, p.oid, p.prosecdef, p.proconfig,
           md5(regexp_replace(p.prosrc, '\s+', '', 'g')) AS empreinte
    FROM fns f
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(f.sig)
),
fn2 AS (
    SELECT fn.*,
           EXISTS (SELECT 1 FROM copies c WHERE c.sig = fn.sig) AS a_une_copie,
           (SELECT string_agg(c.copie, ' + ') FROM copies c WHERE c.sig = fn.sig AND c.empreinte = fn.empreinte) AS copie_identique
    FROM fn
),
-- Fonctions du schéma public (D)
pub AS (
    SELECT p.oid, p.proname::TEXT AS proname, p.prosrc
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
),
-- Déclencheurs (C)
trg AS (
    SELECT t.oid, t.tgrelid AS relid, t.tgrelid::regclass::TEXT AS tbl, t.tgname::TEXT AS tgname, t.tgenabled,
           p.oid AS fn_oid, p.proname::TEXT AS fn_name, p.prosrc
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal
      AND t.tgrelid IN (to_regclass('public.call_sessions'), to_regclass('public.transactions'),
                        to_regclass('public.messages'), to_regclass('public.conversations'))
),
-- Tables des parties F et G (schéma public seulement)
tabs_f(t) AS (VALUES ('messages'), ('conversations')),
tabs_g(t) AS (VALUES ('profiles'), ('messages'), ('conversations'), ('call_sessions'), ('transactions'),
                     ('user_devices'), ('push_outbox'), ('push_subscriptions'), ('notification_preferences'),
                     ('app_config'), ('admin_logs'), ('token_purchases')),
-- Colonnes dont les prochains scripts auront besoin (K). « à créer » : elle doit être encore libre.
attendues(tbl, col, nature) AS (VALUES
    ('profiles', 'id', 'utilisée'), ('profiles', 'gender', 'utilisée'), ('profiles', 'created_at', 'utilisée'),
    ('profiles', 'first_name', 'utilisée'), ('profiles', 'is_verified', 'utilisée'), ('profiles', 'status', 'utilisée'),
    ('profiles', 'last_seen_at', 'utilisée'), ('profiles', 'in_call', 'utilisée'), ('profiles', 'accepts_video_calls', 'utilisée'),
    ('profiles', 'account_status', 'utilisée'), ('profiles', 'suspended_until', 'utilisée'), ('profiles', 'bio', 'utilisée'),
    ('profiles', 'token_balance', 'utilisée'), ('profiles', 'earned_tokens', 'utilisée'), ('profiles', 'price_per_minute', 'utilisée'),
    ('messages', 'id', 'utilisée'), ('messages', 'conversation_id', 'utilisée'), ('messages', 'sender_id', 'utilisée'),
    ('messages', 'receiver_id', 'utilisée'), ('messages', 'content', 'utilisée'), ('messages', 'message_type', 'utilisée'),
    ('messages', 'is_read', 'utilisée'), ('messages', 'created_at', 'utilisée'), ('messages', 'media_path', 'utilisée'),
    ('messages', 'gift_id', 'utilisée'), ('messages', 'call_log_session_id', 'utilisée'),
    ('messages', 'call_duration_seconds', 'utilisée'), ('messages', 'is_welcome', 'à créer'),
    ('conversations', 'id', 'utilisée'), ('conversations', 'man_id', 'utilisée'), ('conversations', 'woman_id', 'utilisée'),
    ('conversations', 'is_unlocked_by_man', 'utilisée'), ('conversations', 'created_at', 'utilisée'),
    ('conversations', 'updated_at', 'utilisée'),
    ('call_sessions', 'id', 'utilisée'), ('call_sessions', 'caller_id', 'utilisée'), ('call_sessions', 'receiver_id', 'utilisée'),
    ('call_sessions', 'call_type', 'utilisée'), ('call_sessions', 'status', 'utilisée'), ('call_sessions', 'price_per_minute', 'utilisée'),
    ('call_sessions', 'started_at', 'utilisée'), ('call_sessions', 'ended_at', 'utilisée'), ('call_sessions', 'created_at', 'utilisée'),
    ('transactions', 'id', 'utilisée'), ('transactions', 'session_id', 'utilisée'), ('transactions', 'payer_id', 'utilisée'),
    ('transactions', 'payee_id', 'utilisée'), ('transactions', 'amount', 'utilisée'), ('transactions', 'payee_earnings', 'utilisée'),
    ('transactions', 'platform_fee', 'utilisée'), ('transactions', 'type', 'utilisée'), ('transactions', 'minute_number', 'utilisée'),
    ('transactions', 'description', 'utilisée'), ('transactions', 'created_at', 'utilisée'),
    ('user_devices', 'user_id', 'utilisée'), ('user_devices', 'device_id', 'utilisée'),
    ('push_subscriptions', 'user_id', 'utilisée'),
    ('push_outbox', 'user_id', 'utilisée'), ('push_outbox', 'kind', 'utilisée'), ('push_outbox', 'data', 'utilisée'),
    ('push_outbox', 'tag', 'utilisée'), ('push_outbox', 'ref_id', 'utilisée'), ('push_outbox', 'status', 'utilisée'),
    ('push_outbox', 'expires_at', 'utilisée'),
    ('app_config', 'key', 'utilisée'), ('app_config', 'value', 'utilisée'), ('app_config', 'description', 'utilisée')
),
-- Comptages (H, J) : texte de la requête, lancée seulement si toutes ses colonnes existent
dyn(ordre, partie, objet, besoin, q) AS (VALUES
    (7200, 'H', 'Réglages app_config déjà présents avec un nom prévu',
     ARRAY['app_config.key'],
     $q$SELECT COALESCE(string_agg(key, ', ' ORDER BY key), 'aucun') AS v FROM public.app_config
        WHERE key LIKE 'new_man%' OR key LIKE 'free_call%' OR key LIKE 'welcome_msg%'
           OR key LIKE 'welcome_message%' OR key LIKE 'profile_reminder%'$q$),
    (7300, 'H', 'Réglages actuels (coût de la minute, messages, appels)',
     ARRAY['app_config.key', 'app_config.value'],
     $q$SELECT COALESCE(string_agg(key || ' = ' || value::TEXT, ' ; ' ORDER BY key), 'aucun') AS v FROM public.app_config
        WHERE key IN ('female_share_percentage', 'withdrawal_rate_usd', 'message_retention_days', 'contact_filter_enabled',
                      'call_absence_seconds', 'call_token_ringing_seconds', 'call_short_tokens_enabled')$q$),
    (9000, 'J', 'Hommes inscrits : 7 derniers jours / 30 derniers jours / total',
     ARRAY['profiles.gender', 'profiles.created_at'],
     $q$SELECT format('%s / %s / %s',
                      count(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days'),
                      count(*) FILTER (WHERE created_at > NOW() - INTERVAL '30 days'),
                      count(*)) AS v
        FROM public.profiles WHERE gender::TEXT = 'male'$q$),
    (9001, 'J', 'Hommes : avec au moins un appareil connu / sans appareil',
     ARRAY['profiles.id', 'profiles.gender', 'user_devices.user_id'],
     $q$SELECT format('%s / %s',
                      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.user_devices d WHERE d.user_id = p.id)),
                      count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM public.user_devices d WHERE d.user_id = p.id))) AS v
        FROM public.profiles p WHERE p.gender::TEXT = 'male'$q$),
    (9002, 'J', 'Appareils utilisés par plusieurs comptes hommes',
     ARRAY['profiles.id', 'profiles.gender', 'user_devices.user_id', 'user_devices.device_id'],
     $q$SELECT count(*)::TEXT AS v FROM (
            SELECT d.device_id FROM public.user_devices d
            JOIN public.profiles p ON p.id = d.user_id AND p.gender::TEXT = 'male'
            GROUP BY d.device_id HAVING count(DISTINCT d.user_id) > 1) x$q$),
    (9003, 'J', 'Femmes vérifiées : total / sans bio / en ligne maintenant / appels vidéo coupés',
     ARRAY['profiles.gender', 'profiles.is_verified', 'profiles.bio', 'profiles.status', 'profiles.last_seen_at',
           'profiles.accepts_video_calls'],
     $q$SELECT format('%s / %s / %s / %s',
                      count(*),
                      count(*) FILTER (WHERE bio IS NULL OR btrim(bio::TEXT) = ''),
                      count(*) FILTER (WHERE status::TEXT IS DISTINCT FROM 'offline' AND last_seen_at > NOW() - INTERVAL '60 seconds'),
                      count(*) FILTER (WHERE accepts_video_calls IS FALSE)) AS v
        FROM public.profiles WHERE gender::TEXT = 'female' AND is_verified IS TRUE$q$),
    (9004, 'J', 'Femmes vérifiées avec un appareil abonné aux notifications',
     ARRAY['push_subscriptions.user_id', 'profiles.id', 'profiles.gender', 'profiles.is_verified'],
     $q$SELECT count(DISTINCT s.user_id)::TEXT AS v FROM public.push_subscriptions s
        JOIN public.profiles p ON p.id = s.user_id AND p.gender::TEXT = 'female' AND p.is_verified IS TRUE$q$),
    (9005, 'J', 'Appels directs décrochés : 7 derniers jours / 30 derniers jours',
     ARRAY['call_sessions.call_type', 'call_sessions.started_at'],
     $q$SELECT format('%s / %s',
                      count(*) FILTER (WHERE started_at > NOW() - INTERVAL '7 days'),
                      count(*) FILTER (WHERE started_at > NOW() - INTERVAL '30 days')) AS v
        FROM public.call_sessions WHERE call_type::TEXT = 'direct' AND started_at IS NOT NULL$q$)
),
dyn2 AS (
    SELECT d.*,
           (SELECT string_agg(b, ', ' ORDER BY b)
            FROM unnest(d.besoin) AS b
            WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c
                              WHERE c.table_schema = 'public'
                                AND c.table_name::TEXT = split_part(b, '.', 1)
                                AND c.column_name::TEXT = split_part(b, '.', 2))) AS manque
    FROM dyn d
)
SELECT ordre, partie, objet, detail FROM (

    -- ---------------------------------------------------------------- A
    SELECT ordre, 'A' AS partie, sig AS objet,
           CASE WHEN oid IS NULL THEN 'INTROUVABLE'
                ELSE format('empreinte %s ; identique au dépôt : %s ; security definer : %s ; réglages : %s ; membre : %s ; sans compte : %s',
                            empreinte,
                            CASE WHEN NOT a_une_copie THEN '(pas de copie à comparer)'
                                 WHEN copie_identique IS NULL THEN 'NON'
                                 ELSE 'oui (' || copie_identique || ')' END,
                            prosecdef,
                            COALESCE(array_to_string(proconfig, ' '), 'aucun'),
                            has_function_privilege('authenticated', oid, 'EXECUTE'),
                            has_function_privilege('anon', oid, 'EXECUTE'))
           END AS detail
    FROM fn2

    -- ---------------------------------------------------------------- B
    UNION ALL
    SELECT ordre + 1000, 'B', sig, pg_get_functiondef(oid)
    FROM fn2
    WHERE oid IS NOT NULL
      AND (sig = 'public.start_direct_call(uuid)' OR (a_une_copie AND copie_identique IS NULL))

    -- ---------------------------------------------------------------- C
    UNION ALL
    SELECT 2000, 'C', tbl || ' : ' || tgname,
           format('%s ; fonction %s ; actif : %s ; lit le solde (token_balance) : %s ; empreinte %s',
                  pg_get_triggerdef(oid), fn_name, tgenabled <> 'D', prosrc LIKE '%token_balance%',
                  md5(regexp_replace(prosrc, '\s+', '', 'g')))
    FROM trg
    UNION ALL
    SELECT 2500, 'C', 'Texte de ' || fn_name || ' (déclencheur de call_sessions qui lit le solde)',
           pg_get_functiondef(fn_oid)
    FROM (SELECT DISTINCT fn_oid, fn_name FROM trg
          WHERE relid = to_regclass('public.call_sessions')
            AND prosrc LIKE '%token_balance%' AND fn_name <> '_prepare_direct_call') x

    -- ---------------------------------------------------------------- D
    UNION ALL
    SELECT 3000, 'D', 'Fonctions qui refusent pour solde insuffisant',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE prosrc ILIKE '%solde insuffisant%' OR prosrc ILIKE '%insufficient%'
    UNION ALL
    SELECT 3001, 'D', 'Fonctions qui appellent start_direct_call',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE position('start_direct_call' IN prosrc) > 0 AND proname <> 'start_direct_call'
    UNION ALL
    SELECT 3002, 'D', 'Fonctions qui appellent _call_bill_due',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE position('_call_bill_due' IN prosrc) > 0 AND proname <> '_call_bill_due'
    UNION ALL
    SELECT 3003, 'D', 'Fonctions qui écrivent dans transactions',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE prosrc ~* 'insert\s+into\s+(public\.)?transactions\M'
    UNION ALL
    SELECT 3004, 'D', 'Fonctions qui écrivent dans messages',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE prosrc ~* 'insert\s+into\s+(public\.)?messages\M'
    UNION ALL
    SELECT 3005, 'D', 'Fonctions qui écrivent dans conversations',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE prosrc ~* 'insert\s+into\s+(public\.)?conversations\M'
    UNION ALL
    SELECT 3006, 'D', 'Fonctions qui lisent les minutes d''appel (call_minute)',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE position('call_minute' IN prosrc) > 0
    UNION ALL
    SELECT 3007, 'D', 'Fonctions qui lisent user_devices',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub WHERE position('user_devices' IN prosrc) > 0

    -- ---------------------------------------------------------------- E
    UNION ALL
    SELECT 4000, 'E', 'Contrainte ' || c.conrelid::regclass::TEXT || '.' || c.conname, pg_get_constraintdef(c.oid)
    FROM pg_constraint c
    WHERE c.conrelid IN (to_regclass('public.transactions'), to_regclass('public.messages'),
                         to_regclass('public.conversations'), to_regclass('public.push_outbox'))
      AND c.contype IN ('c', 'u', 'x')
    UNION ALL
    SELECT 4500, 'E', 'Index ' || tablename || '.' || indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public' AND tablename IN ('transactions', 'messages', 'conversations', 'push_outbox')

    -- ---------------------------------------------------------------- F
    UNION ALL
    SELECT 5000, 'F', 'Règle ' || tablename || ' : ' || policyname,
           format('%s %s pour %s ; condition : %s ; vérification : %s',
                  permissive, cmd, array_to_string(roles, ','), COALESCE(qual, '-'), COALESCE(with_check, '-'))
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('messages', 'conversations')
    UNION ALL
    -- Droits vérifiés par l'identifiant de la table et le NUMÉRO de chaque colonne : jamais par un nom
    SELECT 5500, 'F', 'Droits des membres (authenticated) sur ' || f.t,
           CASE WHEN r.oid IS NULL THEN 'table absente'
                ELSE format('lire %s ; ajouter %s ; modifier %s ; effacer %s ; colonnes modifiables : %s',
                            has_table_privilege('authenticated', r.oid, 'SELECT'),
                            has_table_privilege('authenticated', r.oid, 'INSERT'),
                            has_table_privilege('authenticated', r.oid, 'UPDATE'),
                            has_table_privilege('authenticated', r.oid, 'DELETE'),
                            COALESCE((SELECT string_agg(a.attname::TEXT, ', ' ORDER BY a.attnum)
                                      FROM pg_attribute a
                                      WHERE a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
                                        AND CASE WHEN a.attrelid = r.oid
                                                 THEN has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
                                                 ELSE FALSE END), 'aucune'))
           END
    FROM tabs_f f
    LEFT JOIN pg_class r ON r.oid = to_regclass('public.' || f.t)
    UNION ALL
    SELECT 5600, 'F', 'Tables diffusées en temps réel (supabase_realtime)',
           COALESCE(string_agg(tablename::TEXT, ', ' ORDER BY tablename), 'aucune')
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
      AND tablename IN ('messages', 'conversations', 'profiles', 'call_sessions')

    -- ---------------------------------------------------------------- G
    UNION ALL
    SELECT 6000, 'G', 'Colonnes de ' || g.t,
           COALESCE((SELECT string_agg(c.column_name::TEXT || ' ' || c.data_type::TEXT
                                       || CASE WHEN c.is_nullable = 'NO' THEN ' non vide' ELSE '' END
                                       || CASE WHEN c.column_default IS NOT NULL THEN ' = ' || c.column_default::TEXT ELSE '' END,
                                       ', ' ORDER BY c.ordinal_position)
                     FROM information_schema.columns c
                     WHERE c.table_schema = 'public' AND c.table_name::TEXT = g.t), 'TABLE ABSENTE')
    FROM tabs_g g

    -- ---------------------------------------------------------------- H
    UNION ALL
    SELECT 7000, 'H', 'Table prévue ' || x,
           CASE WHEN to_regclass('public.' || x) IS NULL THEN 'libre' ELSE 'DÉJÀ PRISE' END
    FROM unnest(ARRAY['free_call_minutes', 'female_welcome_messages', 'welcome_message_deliveries', 'profile_reminders']) AS x
    UNION ALL
    SELECT 7100, 'H', 'Fonctions déjà présentes avec un nom prévu',
           COALESCE(string_agg(proname, ', ' ORDER BY proname), 'aucune')
    FROM pub
    WHERE position('free_call' IN proname) > 0 OR position('welcome_message' IN proname) > 0
       OR position('welcome_msg' IN proname) > 0 OR position('profile_reminder' IN proname) > 0
       OR position('new_man' IN proname) > 0 OR position('new_men' IN proname) > 0

    -- ---------------------------------------------------------------- H et J : comptages protégés
    UNION ALL
    SELECT ordre, partie, objet,
           CASE WHEN manque IS NOT NULL THEN 'non compté : colonnes absentes (' || manque || ')'
                ELSE COALESCE(replace(replace(replace(
                         substring(query_to_xml(q, false, true, '')::TEXT FROM '<v>(.*)</v>'),
                         '&lt;', '<'), '&gt;', '>'), '&amp;', '&'), '(vide)')
           END
    FROM dyn2

    -- ---------------------------------------------------------------- I
    UNION ALL
    SELECT 8000, 'I', 'Extension ' || x,
           COALESCE((SELECT 'installée, version ' || extversion FROM pg_extension WHERE extname = x), 'ABSENTE')
    FROM unnest(ARRAY['pg_cron', 'pg_net']) AS x
    UNION ALL
    SELECT 8001, 'I', 'Tâches pg_cron',
           CASE WHEN to_regclass('cron.job') IS NULL THEN 'pg_cron absent'
                WHEN NOT has_table_privilege(to_regclass('cron.job'), 'SELECT') THEN 'cron.job présente mais illisible par ce compte'
                WHEN (SELECT count(*) FROM pg_attribute a
                      WHERE a.attrelid = to_regclass('cron.job') AND NOT a.attisdropped
                        AND a.attname IN ('jobid', 'jobname', 'schedule', 'active')) < 4
                    THEN 'cron.job sans les colonnes attendues (jobid, jobname, schedule, active)'
                ELSE regexp_replace(query_to_xml('SELECT jobname, schedule, active FROM cron.job ORDER BY jobid', true, false, '')::TEXT,
                                    '\s+', ' ', 'g')
           END
    UNION ALL
    SELECT 8002, 'I', 'Fuseau horaire',
           'base : ' || current_setting('TimeZone') || ' ; pg_cron : ' || COALESCE(current_setting('cron.timezone', true), '(non défini : UTC)')
    UNION ALL
    SELECT 8003, 'I', 'PostgreSQL', version()

    -- ---------------------------------------------------------------- K
    UNION ALL
    SELECT 10000, 'K', a.tbl || '.' || a.col,
           CASE WHEN a.nature = 'à créer'
                THEN CASE WHEN c.column_name IS NULL THEN 'à créer : libre' ELSE 'à créer : DÉJÀ PRÉSENTE (' || c.data_type::TEXT || ')' END
                ELSE CASE WHEN c.column_name IS NULL THEN 'ABSENTE' ELSE 'présente (' || c.data_type::TEXT || ')' END
           END
    FROM attendues a
    LEFT JOIN information_schema.columns c
           ON c.table_schema = 'public' AND c.table_name::TEXT = a.tbl AND c.column_name::TEXT = a.col
) r
ORDER BY ordre, partie, objet;
