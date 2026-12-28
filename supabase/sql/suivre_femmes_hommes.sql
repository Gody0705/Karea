-- ==============================================================================
-- KAREA - SUIVRE : UNE FEMME PEUT AUSSI SUIVRE UN HOMME
-- Fichier : supabase/sql/suivre_femmes_hommes.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : supabase/sql/suivre_hommes_femmes_verifiees.sql (exécuté en production le 2026-12-19).
--
-- Aujourd'hui (règle du 2026-12-19), la base n'accepte un nouvel abonnement que si un HOMME suit une
-- FEMME VÉRIFIÉE : une femme ne peut suivre personne, c'est pourquoi l'appli lui cache l'onglet « Suivis ».
-- Après ce script, la base accepte aussi : une FEMME qui suit un HOMME.
--
-- Ce qui ne change pas :
--   - un homme ne peut toujours suivre qu'une femme vérifiée (même texte qu'avant pour ce cas) ;
--   - jamais un homme qui suit un homme, ni une femme qui suit une femme ;
--   - c'est toujours la personne connectée qui suit (règle « Un utilisateur peut suivre quelqu'un ») ;
--   - voir ses abonnements et se désabonner : règles de la table inchangées ;
--   - aucune table, aucun abonnement existant, aucun prix, aucun token, aucun paiement.
--
-- Modifié par ce script : seulement la fonction de contrôle public.can_follow_profile, utilisée par la règle
-- RLS « restrictive » « Suivre : un homme suit une femme vérifiée » (la règle elle-même n'est pas modifiée ;
-- un commentaire lui est ajouté, car son nom ne dit plus tout).
-- Garde-fou : le script s'arrête sans rien modifier si la fonction en production n'est pas exactement celle
-- du 2026-12-19 (empreinte md5) ni déjà celle de ce script.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_fn REGPROCEDURE := to_regprocedure('public.can_follow_profile(uuid)');
    v_md5 TEXT;
BEGIN
    IF to_regclass('public.follows') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table public.follows n''existe pas.';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.follows'::regclass) THEN
        RAISE EXCEPTION 'La sécurité RLS est désactivée sur public.follows : rien n''a été modifié.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies
                   WHERE schemaname = 'public' AND tablename = 'follows'
                     AND policyname = 'Suivre : un homme suit une femme vérifiée'
                     AND permissive = 'RESTRICTIVE' AND cmd = 'INSERT'
                     AND with_check LIKE '%can_follow_profile(following_id)%') THEN
        RAISE EXCEPTION 'Prérequis manquant : la règle « Suivre : un homme suit une femme vérifiée » (suivre_hommes_femmes_verifiees.sql) est absente ou a changé : rien n''a été modifié.';
    END IF;
    IF v_fn IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la fonction public.can_follow_profile(uuid) n''existe pas : rien n''a été modifié.';
    END IF;

    SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = v_fn;
    -- 0b6780ca… : texte du 2026-12-19 (KAREA-SUIVRE-V1). Déjà la version de ce script : ré-exécution sans risque.
    IF v_md5 <> '0b6780ca1d7c893ede1ea9a4cceb06a9'
       AND pg_get_functiondef(v_fn) NOT LIKE '%KAREA-SUIVRE-V2%' THEN
        RAISE EXCEPTION 'La fonction public.can_follow_profile a changé depuis le 2026-12-19 (empreinte %) : rien n''a été modifié.', v_md5;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. FONCTION DE CONTRÔLE
--    Vrai si la personne connectée est un homme et la personne visée une femme vérifiée (comme avant),
--    ou si la personne connectée est une femme et la personne visée un homme (nouveau).
--    SECURITY DEFINER : lit les profils avec les droits de la base (sinon les règles de la table profiles
--    cacheraient certaines personnes).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_follow_profile(p_target UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    -- KAREA-SUIVRE-V2 : un homme suit une femme vérifiée ; une femme suit un homme.
    SELECT (
               EXISTS (SELECT 1 FROM public.profiles me
                       WHERE me.id = auth.uid() AND me.gender = 'male')
           AND EXISTS (SELECT 1 FROM public.profiles her
                       WHERE her.id = p_target AND her.gender = 'female' AND her.is_verified IS TRUE)
           )
        OR (
               EXISTS (SELECT 1 FROM public.profiles me
                       WHERE me.id = auth.uid() AND me.gender = 'female')
           AND EXISTS (SELECT 1 FROM public.profiles him
                       WHERE him.id = p_target AND him.gender = 'male')
           );
$$;

REVOKE ALL ON FUNCTION public.can_follow_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_follow_profile(UUID) TO authenticated;

COMMENT ON POLICY "Suivre : un homme suit une femme vérifiée" ON public.follows IS
    'Depuis suivre_femmes_hommes.sql : un homme suit une femme vérifiée, ou une femme suit un homme (public.can_follow_profile).';

COMMIT;

-- ------------------------------------------------------------------------------
-- 2. CONTRÔLE (lecture seule) : les 6 premières colonnes doivent être à true.
--    Les deux dernières sont seulement des chiffres (aucun abonnement n'est ajouté ni effacé par ce script).
-- ------------------------------------------------------------------------------
SELECT
    pg_get_functiondef('public.can_follow_profile(uuid)'::regprocedure) LIKE '%KAREA-SUIVRE-V2%'      AS fonction_nouvelle,
    (SELECT prosecdef FROM pg_proc WHERE oid = 'public.can_follow_profile(uuid)'::regprocedure)      AS fonction_security_definer,
    (SELECT proconfig::text LIKE '%search_path=public%' FROM pg_proc
      WHERE oid = 'public.can_follow_profile(uuid)'::regprocedure)                                  AS fonction_search_path,
    NOT has_function_privilege('anon', 'public.can_follow_profile(uuid)', 'EXECUTE')                AS anon_sans_droit,
    has_function_privilege('authenticated', 'public.can_follow_profile(uuid)', 'EXECUTE')           AS membres_avec_droit,
    EXISTS (SELECT 1 FROM pg_policies
             WHERE schemaname = 'public' AND tablename = 'follows'
               AND policyname = 'Suivre : un homme suit une femme vérifiée'
               AND permissive = 'RESTRICTIVE' AND cmd = 'INSERT')                                    AS regle_restrictive_gardee,
    (SELECT count(*) FROM public.follows)                                                            AS abonnements_total,
    (SELECT count(*) FROM public.follows f JOIN public.profiles a ON a.id = f.follower_id
      WHERE a.gender = 'female')                                                                     AS abonnements_de_femmes;
