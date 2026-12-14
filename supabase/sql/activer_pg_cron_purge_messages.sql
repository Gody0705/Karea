-- ==============================================================================
-- KAREA - ACTIVATION DE pg_cron : EFFACEMENT AUTOMATIQUE DES ANCIENS MESSAGES
-- Fichier : supabase/sql/activer_pg_cron_purge_messages.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : admin_etape3_signalements_finances_reglages.sql (déjà appliqué le 2026-12-14).
--
-- Ce que fait ce script :
--   1. Active l'extension pg_cron (planificateur de tâches de PostgreSQL).
--   2. Planifie UNE seule tâche, « karea_purge_messages », chaque nuit à 03:17 UTC
--      (04:17 à Paris en hiver, 05:17 en été). Elle appelle public.purge_expired_messages(), qui :
--        - efface les messages plus vieux que message_retention_days (app_config, 7 jours,
--          modifiable dans Admin › Réglages) ;
--        - garde les messages des conversations liées à un signalement encore ouvert ;
--        - ne touche ni aux conversations, ni aux transactions, ni aux soldes, ni aux appels ;
--        - note dans le Journal admin le nombre de messages effacés (s'il y en a).
--
-- Fin des suspensions : AUCUNE tâche nécessaire. La date de fin (suspended_until) est
-- vérifiée à chaque requête par l'app et par les fonctions SQL : une suspension s'arrête
-- toute seule à l'heure prévue.
--
-- Rien n'est effacé pendant l'exécution de ce script : le premier effacement aura lieu
-- à la prochaine 03:17 UTC.
-- ==============================================================================

BEGIN;

-- 0. Prérequis
DO $$
BEGIN
    IF to_regprocedure('public.purge_expired_messages()') IS NULL
       OR to_regprocedure('public._message_retention_days()') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : appliquez d''abord admin_etape3_signalements_finances_reglages.sql.';
    END IF;
END $$;

-- 1. Activer pg_cron (schéma recommandé par Supabase)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- 2. Planifier la tâche (l'ancienne tâche du même nom, s'il y en a une, est remplacée)
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'karea_purge_messages';
SELECT cron.schedule('karea_purge_messages', '17 3 * * *', 'SELECT public.purge_expired_messages()');

COMMIT;

-- ------------------------------------------------------------------------------
-- VÉRIFICATION
-- ------------------------------------------------------------------------------
-- a) Une seule ligne : karea_purge_messages, '17 3 * * *', active = true
SELECT jobid, jobname, schedule, command, active
FROM cron.job
ORDER BY jobid;

-- b) Ce que la page Admin › Réglages affichera, et ce que la première nuit effacera
SELECT public._message_purge_scheduled() AS suppression_auto_planifiee,
       public._message_retention_days() AS conservation_jours,
       (SELECT count(*) FROM public.messages m
         WHERE m.created_at < NOW() - make_interval(days => public._message_retention_days())
           AND NOT EXISTS (SELECT 1 FROM public.reports r
                           WHERE r.conversation_id = m.conversation_id AND r.status = 'open')
       ) AS messages_effaces_la_premiere_nuit;
