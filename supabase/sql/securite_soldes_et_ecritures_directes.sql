-- ==============================================================================
-- KAREA - SÉCURITÉ : SOLDES À 0 À LA CRÉATION DU PROFIL + PLUS D'ÉCRITURE DIRECTE
--         DANS LES APPELS ET LES CONVERSATIONS
-- Fichier : supabase/sql/securite_soldes_et_ecritures_directes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Les problèmes (audit de sécurité du 2026-12-24) :
--  G1. Le profil est créé depuis le navigateur (inscription guidée). Rien n'empêchait d'y écrire
--      soi-même un solde : la protection des colonnes token_balance et earned_tokens ne jouait que
--      sur une modification (UPDATE), pas sur la création (INSERT).
--  G2. Un membre pouvait écrire directement dans call_sessions (créer un appel « en cours » vers
--      n'importe qui, changer le prix de la minute) et dans conversations (remplacer l'autre
--      personne, se marquer « débloqué »).
--
-- Ce que fait ce script :
--  1. Déclencheur « trg_zz_profile_balances_zero_on_insert » (BEFORE INSERT sur profiles) :
--     à la création de CHAQUE profil, token_balance = 0 et earned_tokens = 0, quoi que la demande
--     contienne. Les deux colonnes valent déjà 0 par défaut et l'appli n'en envoie jamais : rien ne
--     change pour une inscription normale. Le préfixe « zz » le fait passer après les autres
--     déclencheurs d'insertion du profil.
--  2. call_sessions et conversations : les membres (anon, authenticated) gardent seulement la
--     lecture. Les règles d'écriture sont retirées et les droits INSERT, UPDATE, DELETE et TRUNCATE
--     sont repris. Tout passe par les fonctions du serveur (SECURITY DEFINER), qui ne sont pas
--     touchées : start_direct_call, accept_direct_call, end_direct_call, find_random_match,
--     get_or_create_conversation, unlock_conversation, send_gift, log_call_in_conversation, etc.
--     L'appli ne fait que LIRE ces deux tables (vérifié dans le code), le temps réel aussi.
--
-- AUCUNE fonction n'est créée ni modifiée à part le petit déclencheur du point 1 (nouveau) :
-- aucune fonction de facturation, aucun prix, aucun taux, aucun solde existant n'est touché.
--
-- Sécurité du script : la partie 0 vérifie, AVANT tout changement, qu'aucune fonction de la base
-- n'écrit dans call_sessions ou conversations avec les droits du membre (SECURITY INVOKER). Si une
-- telle fonction existe (par exemple une fonction faite à la main en production), le script s'arrête
-- sans rien changer et donne son nom.
-- Script idempotent : peut être ré-exécuté sans risque.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si l'un d'eux échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_list TEXT;
    v_default TEXT;
BEGIN
    IF to_regclass('public.profiles') IS NULL
       OR to_regclass('public.call_sessions') IS NULL
       OR to_regclass('public.conversations') IS NULL THEN
        RAISE EXCEPTION 'Tables profiles, call_sessions ou conversations introuvables : script arrêté, rien n''a changé.';
    END IF;

    -- Les soldes valent bien 0 par défaut (sinon ce script changerait un réglage voulu)
    FOREACH v_list IN ARRAY ARRAY['token_balance', 'earned_tokens'] LOOP
        SELECT column_default INTO v_default
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = v_list;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Colonne profiles.% introuvable : script arrêté, rien n''a changé.', v_list;
        END IF;
        IF v_default IS NULL OR v_default !~ '^\(?0(\.0+)?\)?(::[a-z ]+)?$' THEN
            RAISE EXCEPTION 'La valeur par défaut de profiles.% est « % » et non 0 : script arrêté, rien n''a changé.',
                v_list, COALESCE(v_default, 'aucune');
        END IF;
    END LOOP;

    -- Pas de « FORCE ROW LEVEL SECURITY » : sinon les fonctions du serveur seraient bloquées elles aussi
    IF EXISTS (SELECT 1 FROM pg_class
               WHERE oid IN ('public.call_sessions'::regclass, 'public.conversations'::regclass)
                 AND relforcerowsecurity) THEN
        RAISE EXCEPTION 'FORCE ROW LEVEL SECURITY est activé sur call_sessions ou conversations : script arrêté, rien n''a changé.';
    END IF;

    -- Aucune fonction n'écrit dans ces tables avec les droits du membre
    SELECT string_agg(p.oid::regprocedure::TEXT, ', ' ORDER BY p.proname) INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND NOT p.prosecdef
      AND pg_get_functiondef(p.oid) ~* '(insert\s+into|update|delete\s+from)\s+(public\.)?"?(call_sessions|conversations)\M';
    IF v_list IS NOT NULL THEN
        RAISE EXCEPTION 'Ces fonctions écrivent dans call_sessions ou conversations avec les droits du membre : %. Script arrêté, rien n''a changé.', v_list;
    END IF;

    -- Les fonctions du serveur qui y écrivent n'appartiennent pas à un rôle de membre
    SELECT string_agg(p.oid::regprocedure::TEXT, ', ' ORDER BY p.proname) INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.prosecdef
      AND pg_get_userbyid(p.proowner) IN ('anon', 'authenticated')
      AND pg_get_functiondef(p.oid) ~* '(insert\s+into|update|delete\s+from)\s+(public\.)?"?(call_sessions|conversations)\M';
    IF v_list IS NOT NULL THEN
        RAISE EXCEPTION 'Ces fonctions appartiennent à un rôle de membre et perdraient leurs droits : %. Script arrêté, rien n''a changé.', v_list;
    END IF;
END $$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. G1 : SOLDES À 0 À LA CRÉATION DE CHAQUE PROFIL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._profile_balances_zero_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    -- KAREA securite_soldes : un profil commence toujours à 0 token et 0 crédit gagné
    NEW.token_balance := 0;
    NEW.earned_tokens := 0;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public._profile_balances_zero_on_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_zz_profile_balances_zero_on_insert ON public.profiles;
CREATE TRIGGER trg_zz_profile_balances_zero_on_insert
BEFORE INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public._profile_balances_zero_on_insert();

-- ------------------------------------------------------------------------------
-- 2. G2 : PLUS D'ÉCRITURE DIRECTE DANS LES APPELS NI DANS LES CONVERSATIONS
--    (la lecture reste : règles SELECT inchangées)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Seuls les hommes/appelants peuvent créer une session d'appel" ON public.call_sessions;
DROP POLICY IF EXISTS "Les deux participants peuvent mettre à jour l'appel" ON public.call_sessions;

DROP POLICY IF EXISTS "Les participants peuvent initialiser une conversation" ON public.conversations;
DROP POLICY IF EXISTS "Les participants peuvent mettre à jour une conversation" ON public.conversations;
DROP POLICY IF EXISTS "Les participants peuvent modifier leur conversation" ON public.conversations;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.call_sessions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.conversations FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 3. CONTRÔLE : tout doit être « true » ; la dernière colonne doit dire « aucune »
-- ------------------------------------------------------------------------------
SELECT
    EXISTS (SELECT 1 FROM pg_trigger
            WHERE tgname = 'trg_zz_profile_balances_zero_on_insert'
              AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D') AS soldes_a_zero_a_la_creation,
    NOT (has_table_privilege('authenticated', 'public.call_sessions', 'INSERT')
         OR has_table_privilege('authenticated', 'public.call_sessions', 'UPDATE')
         OR has_table_privilege('authenticated', 'public.call_sessions', 'DELETE')
         OR has_table_privilege('anon', 'public.call_sessions', 'INSERT')
         OR has_table_privilege('anon', 'public.call_sessions', 'UPDATE')
         OR has_table_privilege('anon', 'public.call_sessions', 'DELETE')) AS appels_sans_ecriture_directe,
    NOT (has_table_privilege('authenticated', 'public.conversations', 'INSERT')
         OR has_table_privilege('authenticated', 'public.conversations', 'UPDATE')
         OR has_table_privilege('authenticated', 'public.conversations', 'DELETE')
         OR has_table_privilege('anon', 'public.conversations', 'INSERT')
         OR has_table_privilege('anon', 'public.conversations', 'UPDATE')
         OR has_table_privilege('anon', 'public.conversations', 'DELETE')) AS conversations_sans_ecriture_directe,
    has_table_privilege('authenticated', 'public.call_sessions', 'SELECT')
        AND has_table_privilege('authenticated', 'public.conversations', 'SELECT') AS lecture_gardee,
    has_function_privilege('authenticated', 'public.start_direct_call(uuid)', 'EXECUTE')
        AND has_function_privilege('authenticated', 'public.get_or_create_conversation(uuid)', 'EXECUTE') AS fonctions_du_serveur_gardees,
    COALESCE((
        SELECT string_agg(tablename || ' / ' || policyname || ' (' || cmd || ')', ' | ' ORDER BY tablename, policyname)
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('call_sessions', 'conversations')
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    ), 'aucune') AS regles_d_ecriture_restantes;
