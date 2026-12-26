-- ==============================================================================
-- KAREA - DÉCONNEXION DE TOUS LES APPAREILS : NOTIFICATIONS RETIRÉES PARTOUT
-- Fichier : supabase/sql/deconnexion_tous_appareils.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script : il AJOUTE une seule fonction. Il ne réécrit aucune fonction
-- existante et ne change aucune table.
--  - delete_all_my_push_subscriptions() : appelée par l'appli quand la personne coche
--    « Se déconnecter de tous les appareils ». Elle retire TOUS les appareils (notifications)
--    de la personne connectée, et seulement les siens : ses autres téléphones ne reçoivent plus
--    ni appels ni messages de ce compte. Renvoie le nombre d'appareils retirés.
--  - La déconnexion simple (ce téléphone seulement) garde delete_push_subscription(p_endpoint),
--    qui existe déjà (notifications_push.sql).
--
-- La table push_subscriptions reste fermée aux membres (aucun droit direct) : tout passe par
-- les fonctions du serveur. Les notifications déjà dans la file (push_outbox) ne partent plus :
-- l'envoi relit les appareils au moment d'envoyer (push_claim_outbox).
-- Aucune fonction de facturation, de prix, de cadeau ou de retrait n'est touchée.
-- Script ré-exécutable.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. GARDE-FOUS : le script s'arrête (et ne change rien) si un prérequis manque
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_src TEXT;
BEGIN
    IF to_regclass('public.push_subscriptions') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : la table push_subscriptions est absente (exécuter d''abord notifications_push.sql).';
    END IF;

    SELECT string_agg(c, ', ') INTO v_missing
    FROM unnest(ARRAY['user_id', 'endpoint']) AS c
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'push_subscriptions' AND column_name = c);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes absentes dans push_subscriptions (%).', v_missing;
    END IF;

    IF to_regprocedure('public.delete_push_subscription(text)') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : la fonction delete_push_subscription est absente (exécuter d''abord notifications_push.sql).';
    END IF;

    -- La table doit rester fermée aux membres : sinon quelque chose a changé, on ne continue pas
    IF has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT')
       OR has_table_privilege('authenticated', 'public.push_subscriptions', 'DELETE')
       OR has_table_privilege('anon', 'public.push_subscriptions', 'SELECT')
       OR has_table_privilege('anon', 'public.push_subscriptions', 'DELETE') THEN
        RAISE EXCEPTION 'Arrêt : la table push_subscriptions n''est plus fermée aux membres. À regarder avant de continuer.';
    END IF;

    -- Ré-exécution : la fonction déjà en place doit être celle de ce script (repère dans son texte)
    SELECT p.prosrc INTO v_src FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.delete_all_my_push_subscriptions()');
    IF v_src IS NOT NULL AND position('karea:deconnexion_tous_appareils' IN v_src) = 0 THEN
        RAISE EXCEPTION 'Arrêt : une autre fonction delete_all_my_push_subscriptions existe déjà. À regarder avant de continuer.';
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. FONCTION : retire tous les appareils de la personne connectée
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_all_my_push_subscriptions()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- karea:deconnexion_tous_appareils
-- « Se déconnecter de tous les appareils » : plus aucune notification de ce compte, sur aucun appareil.
DECLARE
    v_uid UUID := auth.uid();
    v_count INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    DELETE FROM public.push_subscriptions WHERE user_id = v_uid;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_all_my_push_subscriptions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_all_my_push_subscriptions() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes doivent valoir true.
-- ------------------------------------------------------------------------------
SELECT
    to_regprocedure('public.delete_all_my_push_subscriptions()') IS NOT NULL
      AS fonction_installee,
    COALESCE((SELECT p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.delete_all_my_push_subscriptions()')), false)
      AS fonction_du_serveur,
    COALESCE((SELECT position('auth.uid()' IN p.prosrc) > 0
                     AND position('WHERE user_id = v_uid' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.delete_all_my_push_subscriptions()')), false)
      AS seulement_ses_propres_appareils,
    COALESCE(has_function_privilege('authenticated', to_regprocedure('public.delete_all_my_push_subscriptions()'), 'EXECUTE')
             AND NOT has_function_privilege('anon', to_regprocedure('public.delete_all_my_push_subscriptions()'), 'EXECUTE'), false)
      AS membres_connectes_seulement,
    NOT has_table_privilege('authenticated', 'public.push_subscriptions', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.push_subscriptions', 'DELETE')
      AND NOT has_table_privilege('anon', 'public.push_subscriptions', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.push_subscriptions', 'DELETE')
      AS table_des_appareils_fermee,
    to_regprocedure('public.delete_push_subscription(text)') IS NOT NULL
      AS deconnexion_simple_gardee;
