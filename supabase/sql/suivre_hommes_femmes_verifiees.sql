-- ==============================================================================
-- KAREA - SUIVRE : SEUL UN HOMME PEUT SUIVRE UNE FEMME VÉRIFIÉE
-- Fichier : supabase/sql/suivre_hommes_femmes_verifiees.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : la table public.follows (migration 20261009140000_follows.sql), déjà en production.
--
-- Aujourd'hui, n'importe quel membre peut en suivre un autre (homme → homme, femme → homme…).
-- Après ce script, la base n'accepte un nouvel abonnement que si :
--   - c'est bien la personne connectée qui suit (comme avant) ;
--   - cette personne est un homme ;
--   - la personne suivie est une femme vérifiée.
--
-- Ce qui ne change pas :
--   - les règles existantes de la table (voir ses abonnements, se désabonner) : rien n'est supprimé ;
--   - aucun abonnement existant n'est effacé. La dernière requête les compte seulement ;
--   - aucun prix, aucun token, aucun paiement, aucune autre table.
--
-- Ajouté par ce script :
--   1. une petite fonction de contrôle, can_follow_profile, qui lit les profils avec les droits
--      de la base (sinon les règles de la table profiles lui cacheraient certaines femmes) ;
--   2. une règle RLS « restrictive » sur l'ajout d'un abonnement : elle s'ajoute aux règles
--      existantes sans les remplacer.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
--    Le script s'arrête (sans rien modifier) si quelque chose manque en production.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.follows') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table public.follows n''existe pas.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'gender')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_verified') THEN
        RAISE EXCEPTION 'Prérequis manquant : colonnes profiles.gender ou profiles.is_verified introuvables.';
    END IF;

    -- Sans RLS sur follows, aucune règle ne s'appliquerait : on préfère s'arrêter.
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.follows'::regclass) THEN
        RAISE EXCEPTION 'La sécurité RLS est désactivée sur public.follows : rien n''a été modifié.';
    END IF;

    -- Ne jamais écraser une fonction du même nom qui ne viendrait pas de ce script.
    IF to_regprocedure('public.can_follow_profile(uuid)') IS NOT NULL THEN
        IF pg_get_functiondef(to_regprocedure('public.can_follow_profile(uuid)')) NOT LIKE '%KAREA-SUIVRE-V1%' THEN
            RAISE EXCEPTION 'Une fonction public.can_follow_profile existe déjà et ne vient pas de ce script : rien n''a été modifié.';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. FONCTION DE CONTRÔLE
--    Vrai seulement si la personne connectée est un homme et la personne visée une femme vérifiée.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_follow_profile(p_target UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    -- KAREA-SUIVRE-V1 : un homme ne peut suivre qu'une femme vérifiée.
    SELECT EXISTS (
               SELECT 1 FROM public.profiles me
               WHERE me.id = auth.uid()
                 AND me.gender = 'male'
           )
       AND EXISTS (
               SELECT 1 FROM public.profiles her
               WHERE her.id = p_target
                 AND her.gender = 'female'
                 AND her.is_verified IS TRUE
           );
$$;

REVOKE ALL ON FUNCTION public.can_follow_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_follow_profile(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. RÈGLE RLS « RESTRICTIVE » SUR L'AJOUT D'UN ABONNEMENT
--    Elle s'applique EN PLUS de la règle existante « Un utilisateur peut suivre quelqu'un ».
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Suivre : un homme suit une femme vérifiée" ON public.follows;
CREATE POLICY "Suivre : un homme suit une femme vérifiée"
ON public.follows
AS RESTRICTIVE
FOR INSERT
TO authenticated
WITH CHECK (
    follower_id = auth.uid()
    AND public.can_follow_profile(following_id)
);

COMMIT;

-- ------------------------------------------------------------------------------
-- 3. VÉRIFICATION (lecture seule) : à regarder après l'exécution.
--    - regles : toutes les règles de la table follows (la nouvelle doit apparaître en « RESTRICTIVE ») ;
--    - les trois derniers chiffres comptent les anciens abonnements qui ne respectent pas la
--      nouvelle règle. Ils ne sont PAS effacés et ne s'affichent pas dans la galerie des hommes.
-- ------------------------------------------------------------------------------
SELECT
    (SELECT string_agg(policyname || ' (' || permissive || ', ' || cmd || ')', ' | ' ORDER BY policyname)
       FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'follows')            AS regles,
    to_regprocedure('public.can_follow_profile(uuid)') IS NOT NULL      AS fonction_creee,
    (SELECT count(*) FROM public.follows)                               AS abonnements_total,
    (SELECT count(*) FROM public.follows f
       JOIN public.profiles a ON a.id = f.follower_id
      WHERE a.gender = 'female')                                         AS anciens_femme_qui_suit,
    (SELECT count(*) FROM public.follows f
       JOIN public.profiles a ON a.id = f.follower_id
       JOIN public.profiles b ON b.id = f.following_id
      WHERE a.gender = 'male' AND b.gender = 'male')                     AS anciens_homme_suit_homme,
    (SELECT count(*) FROM public.follows f
       JOIN public.profiles a ON a.id = f.follower_id
       JOIN public.profiles b ON b.id = f.following_id
      WHERE a.gender = 'male' AND b.gender = 'female' AND b.is_verified IS NOT TRUE) AS anciens_femme_non_verifiee;
