-- ==============================================================================
-- KAREA - VÉRIFICATION PAR SELFIE OBLIGATOIRE ET VERROUILLÉE POUR LES FEMMES
-- Fichier : supabase/sql/verification_femmes_obligatoire.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : migration 20261126120000_female_profile_verification.sql (appliquée le 2026-11-27).
--
-- Les hommes ne sont JAMAIS concernés : toutes les règles ci-dessous ne visent que
-- les profils gender = 'female' dont is_verified = false.
--
-- Déjà en place depuis la migration 20261126120000 (ce script VÉRIFIE qu'ils existent, sans les modifier) :
--   - trg_enforce_call_verification : aucun appel (direct ou Hasard) ne peut être créé ni accepté
--     avec une femme non vérifiée, quel que soit le chemin (fonction, requête directe) ;
--   - trg_block_unverified_female_earnings : ses gains (earned_tokens) ne peuvent pas augmenter ;
--   - trg_protect_profile_verification_flag : personne ne peut se déclarer « vérifiée » soi-même ;
--   - find_random_match() : le Hasard l'exclut et refuse qu'elle le lance.
--
-- Ajouté par ce script :
--   1. GALERIE : une femme non vérifiée n'est plus lisible dans la table profiles, sauf par
--      elle-même, par les administrateurs et par les hommes avec qui elle a une conversation
--      (la messagerie continue donc de fonctionner). Règle RLS « restrictive » : elle s'ajoute
--      aux règles existantes sans les remplacer.
--   2. CADEAUX : un second verrou, directement sur les transactions de cadeaux.
--      Aucun montant, aucun pourcentage et aucune fonction de facturation n'est modifié.
--   3. Le verrou des appels (enforce_call_verification) lit désormais les profils avec les droits
--      de la base, sans quoi la règle n°1 lui cacherait la femme non vérifiée. Seul ce réglage
--      change (ALTER FUNCTION) : le contenu de la fonction en production n'est pas touché.
--
-- Comptes existants : toute femme dont is_verified = false (y compris les comptes de test) est
-- verrouillée dès l'exécution. Elle est déverrouillée quand un admin valide son selfie
-- (Admin › Vérifications).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS ET CONTRÔLE DES VERROUS DÉJÀ EN PLACE
--    Le script s'arrête (sans rien modifier) si l'un d'eux manque en production.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF to_regclass('public.profile_verifications') IS NULL
       OR to_regprocedure('public.is_admin()') IS NULL
       OR to_regclass('public.conversations') IS NULL
       OR to_regclass('public.transactions') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : appliquez d''abord la migration 20261126120000_female_profile_verification.sql.';
    END IF;

    IF to_regprocedure('public.enforce_call_verification()') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_trigger
                      WHERE tgname = 'trg_enforce_call_verification'
                        AND tgrelid = 'public.call_sessions'::regclass AND tgenabled <> 'D') THEN
        v_missing := array_append(v_missing, 'appels (trg_enforce_call_verification)');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                   WHERE tgname = 'trg_block_unverified_female_earnings'
                     AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D') THEN
        v_missing := array_append(v_missing, 'gains (trg_block_unverified_female_earnings)');
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                   WHERE tgname = 'trg_protect_profile_verification_flag'
                     AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D') THEN
        v_missing := array_append(v_missing, 'badge vérifié (trg_protect_profile_verification_flag)');
    END IF;

    IF to_regprocedure('public.find_random_match()') IS NULL
       OR pg_get_functiondef('public.find_random_match()'::regprocedure) NOT LIKE '%is_verified%' THEN
        v_missing := array_append(v_missing, 'Hasard (find_random_match sans filtre is_verified)');
    END IF;

    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Verrou(s) absent(s) en production : %. Rien n''a été modifié.', array_to_string(v_missing, ', ');
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. GALERIE : femmes non vérifiées masquées
-- ------------------------------------------------------------------------------
-- Qui peut voir le profil d'une femme NON vérifiée :
--   elle-même, un administrateur, ou un homme avec qui elle a une conversation.
CREATE OR REPLACE FUNCTION public.can_view_unverified_profile(p_profile_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT auth.uid() IS NOT NULL
       AND (
           p_profile_id = auth.uid()
           OR public.is_admin()
           OR EXISTS (
               SELECT 1 FROM public.conversations c
               WHERE c.woman_id = p_profile_id AND c.man_id = auth.uid()
           )
       );
$$;

REVOKE ALL ON FUNCTION public.can_view_unverified_profile(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_unverified_profile(UUID) TO anon, authenticated;

-- Règle RESTRICTIVE : elle s'applique EN PLUS des règles de lecture existantes.
-- Hommes et femmes vérifiées : aucun changement.
DROP POLICY IF EXISTS "Profils : femmes non vérifiées masquées" ON public.profiles;
CREATE POLICY "Profils : femmes non vérifiées masquées"
ON public.profiles
AS RESTRICTIVE
FOR SELECT
TO anon, authenticated
USING (
    gender IS DISTINCT FROM 'female'
    OR is_verified
    OR public.can_view_unverified_profile(id)
);

-- Le verrou des appels lit le profil des deux participants. Il doit le faire avec les droits de
-- la base (comme les autres verrous) : sinon la règle ci-dessus lui cacherait la femme non vérifiée
-- et il laisserait passer l'appel. ALTER FUNCTION ne change QUE ce réglage : le contenu de la
-- fonction en production est conservé tel quel.
ALTER FUNCTION public.enforce_call_verification() SECURITY DEFINER;
ALTER FUNCTION public.enforce_call_verification() SET search_path = public;

-- ------------------------------------------------------------------------------
-- 2. CADEAUX : aucune transaction de cadeau avec une femme non vérifiée
--    (en plus du verrou sur les gains). L'erreur annule tout l'envoi :
--    l'expéditeur n'est pas débité.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.block_gifts_to_unverified_female()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id IN (NEW.payee_id, NEW.payer_id)
          AND p.gender = 'female'
          AND NOT p.is_verified
    ) THEN
        RAISE EXCEPTION 'KAREA_PARTNER_NOT_VERIFIED';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_gifts_to_unverified_female() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_block_gifts_to_unverified_female ON public.transactions;
CREATE TRIGGER trg_block_gifts_to_unverified_female
BEFORE INSERT ON public.transactions
FOR EACH ROW
WHEN (NEW.type LIKE 'gift%')
EXECUTE FUNCTION public.block_gifts_to_unverified_female();

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- VÉRIFICATION
-- ------------------------------------------------------------------------------
-- a) Les 6 verrous : chaque colonne doit valoir true
SELECT
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_enforce_call_verification')
        AND (SELECT prosecdef FROM pg_proc WHERE oid = 'public.enforce_call_verification()'::regprocedure) AS appels,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_unverified_female_earnings') AS gains,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profile_verification_flag') AS badge,
    pg_get_functiondef('public.find_random_match()'::regprocedure) LIKE '%is_verified%' AS hasard,
    EXISTS (SELECT 1 FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'profiles'
              AND policyname = 'Profils : femmes non vérifiées masquées'
              AND permissive = 'RESTRICTIVE') AS galerie,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_gifts_to_unverified_female') AS cadeaux;

-- b) Comptes femmes : vérifiées (accès complet) et verrouillées, par statut
SELECT
    count(*) FILTER (WHERE p.is_verified) AS verifiees,
    count(*) FILTER (WHERE NOT p.is_verified) AS verrouillees,
    count(*) FILTER (WHERE NOT p.is_verified AND v.status = 'pending') AS dont_en_attente,
    count(*) FILTER (WHERE NOT p.is_verified AND v.status = 'rejected') AS dont_refusees,
    count(*) FILTER (WHERE NOT p.is_verified AND (v.user_id IS NULL OR v.status = 'verified')) AS dont_sans_selfie
FROM public.profiles p
LEFT JOIN public.profile_verifications v ON v.user_id = p.id
WHERE p.gender = 'female';

-- c) Doit afficher « aucune ». Sinon, envoyez-moi la liste : ce sont des fonctions de production qui
--    lisent les profils avec les droits de l'utilisateur, à vérifier une par une.
SELECT coalesce(string_agg(p.proname, ', ' ORDER BY p.proname), 'aucune') AS autres_fonctions_a_signaler
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND NOT p.prosecdef
  AND p.prosrc ILIKE '%profiles%';
