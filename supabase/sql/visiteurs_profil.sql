-- ==============================================================================
-- KAREA - VISITEURS : QUI A VU MON PROFIL
-- Fichier : supabase/sql/visiteurs_profil.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis (déjà en production) : la table public.profiles, la fonction public.is_admin()
-- (Admin étape 1) et la fonction public.is_account_restricted(uuid) (comptes bannis ou suspendus).
-- S'il en manque un, le script s'arrête au début avec un message clair, sans rien modifier.
--
-- Ce que fait ce script :
--   1. une nouvelle table public.profile_visits : une ligne par couple « visiteur → profil vu »,
--      avec la date de la dernière visite (revenir sur un profil met seulement la date à jour) ;
--   2. la fonction record_profile_visit : l'appli l'appelle quand un membre ouvre le profil
--      d'un autre. La visite n'est enregistrée que si :
--        - la personne est connectée et ne regarde pas son propre profil ;
--        - un homme regarde une femme, ou une femme regarde un homme ;
--        - le profil vu est visible dans l'appli (homme, ou femme vérifiée) ;
--        - la personne n'est ni administrateur, ni bannie, ni suspendue ;
--   3. la fonction get_my_profile_visitors : la liste de MES visiteurs (les plus récents d'abord,
--      100 au maximum). On n'y voit jamais une femme non vérifiée ni un compte banni ou suspendu.
--
-- Personne ne peut lire ni modifier la table directement : tout passe par ces deux fonctions.
--
-- Ce qui ne change pas : aucune autre table, aucun prix, aucun token, aucun paiement.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
--    Le script s'arrête (sans rien modifier) si quelque chose manque en production.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_col TEXT;
BEGIN
    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table public.profiles n''existe pas.';
    END IF;

    FOREACH v_col IN ARRAY ARRAY['gender', 'is_verified', 'first_name', 'avatar_url', 'country'] LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = v_col) THEN
            RAISE EXCEPTION 'Prérequis manquant : colonne profiles.% introuvable.', v_col;
        END IF;
    END LOOP;

    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la fonction public.is_admin() n''existe pas.';
    END IF;

    IF to_regprocedure('public.is_account_restricted(uuid)') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la fonction public.is_account_restricted(uuid) n''existe pas.';
    END IF;

    -- Ne jamais toucher à une table ou une fonction du même nom qui ne viendrait pas de ce script.
    IF to_regclass('public.profile_visits') IS NOT NULL THEN
        IF COALESCE(obj_description('public.profile_visits'::regclass, 'pg_class'), '') NOT LIKE '%KAREA-VISITEURS-V1%' THEN
            RAISE EXCEPTION 'Une table public.profile_visits existe déjà et ne vient pas de ce script : rien n''a été modifié.';
        END IF;
    END IF;

    IF to_regprocedure('public.record_profile_visit(uuid)') IS NOT NULL THEN
        IF pg_get_functiondef(to_regprocedure('public.record_profile_visit(uuid)')) NOT LIKE '%KAREA-VISITEURS-V1%' THEN
            RAISE EXCEPTION 'Une fonction public.record_profile_visit existe déjà et ne vient pas de ce script : rien n''a été modifié.';
        END IF;
    END IF;

    IF to_regprocedure('public.get_my_profile_visitors(integer)') IS NOT NULL THEN
        IF pg_get_functiondef(to_regprocedure('public.get_my_profile_visitors(integer)')) NOT LIKE '%KAREA-VISITEURS-V1%' THEN
            RAISE EXCEPTION 'Une fonction public.get_my_profile_visitors existe déjà et ne vient pas de ce script : rien n''a été modifié.';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. TABLE DES VISITES
--    Si un des deux comptes est supprimé, ses visites disparaissent avec lui.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_visits (
    visitor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    visited_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT profile_visits_pkey PRIMARY KEY (visitor_id, visited_id),
    CONSTRAINT profile_visits_not_self CHECK (visitor_id <> visited_id)
);

COMMENT ON TABLE public.profile_visits IS
    'KAREA-VISITEURS-V1 : qui a vu quel profil (dernière visite). Lecture et écriture uniquement via record_profile_visit et get_my_profile_visitors.';

CREATE INDEX IF NOT EXISTS idx_profile_visits_visited ON public.profile_visits(visited_id, visited_at DESC);

-- Sécurité : RLS activée et AUCUNE règle, donc aucun accès direct depuis l'appli.
ALTER TABLE public.profile_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_visits FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. ENREGISTRER UNE VISITE
--    Ne renvoie rien et ne signale aucune erreur : si les conditions ne sont pas remplies,
--    la visite est simplement ignorée.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_profile_visit(p_visited UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_me UUID := auth.uid();
BEGIN
    -- KAREA-VISITEURS-V1 : enregistre « je viens de voir ce profil ».
    IF v_me IS NULL OR p_visited IS NULL OR p_visited = v_me THEN
        RETURN;
    END IF;

    IF public.is_admin() OR public.is_account_restricted(v_me) THEN
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM public.profiles me
          JOIN public.profiles other ON other.id = p_visited
         WHERE me.id = v_me
           AND me.gender IN ('male', 'female')
           AND other.gender IN ('male', 'female')
           AND me.gender <> other.gender
           AND (other.gender <> 'female' OR other.is_verified IS TRUE)
    ) THEN
        RETURN;
    END IF;

    INSERT INTO public.profile_visits (visitor_id, visited_id, visited_at)
    VALUES (v_me, p_visited, NOW())
    ON CONFLICT (visitor_id, visited_id) DO UPDATE SET visited_at = EXCLUDED.visited_at;
END;
$$;

REVOKE ALL ON FUNCTION public.record_profile_visit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_profile_visit(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. LIRE MES VISITEURS
--    total_count = nombre total de mes visiteurs (même au-delà de la limite affichée).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_profile_visitors(p_limit INTEGER DEFAULT 50)
RETURNS TABLE (
    visitor_id UUID,
    first_name TEXT,
    avatar_url TEXT,
    country TEXT,
    gender TEXT,
    is_verified BOOLEAN,
    visited_at TIMESTAMPTZ,
    total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    -- KAREA-VISITEURS-V1 : les personnes qui ont vu MON profil, les plus récentes d'abord.
    SELECT v.visitor_id,
           p.first_name::TEXT,
           p.avatar_url::TEXT,
           p.country::TEXT,
           p.gender::TEXT,
           p.is_verified,
           v.visited_at,
           COUNT(*) OVER ()
      FROM public.profile_visits v
      JOIN public.profiles p ON p.id = v.visitor_id
     WHERE v.visited_id = auth.uid()
       AND (p.gender IS DISTINCT FROM 'female' OR p.is_verified IS TRUE)
       AND NOT public.is_account_restricted(p.id)
     ORDER BY v.visited_at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.get_my_profile_visitors(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile_visitors(INTEGER) TO authenticated;

COMMIT;

-- ------------------------------------------------------------------------------
-- 4. VÉRIFICATION (lecture seule) : à regarder après l'exécution.
--    Attendu : table_creee = true, rls_active = true, regles_directes = 0,
--    les deux fonctions = true, visites = 0 la première fois.
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.profile_visits') IS NOT NULL                            AS table_creee,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.profile_visits'::regclass) AS rls_active,
    (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'profile_visits')             AS regles_directes,
    to_regprocedure('public.record_profile_visit(uuid)') IS NOT NULL            AS fonction_enregistrer,
    to_regprocedure('public.get_my_profile_visitors(integer)') IS NOT NULL      AS fonction_lire,
    (SELECT count(*) FROM public.profile_visits)                                AS visites;
