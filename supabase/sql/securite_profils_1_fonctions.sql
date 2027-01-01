-- ==============================================================================
-- KAREA - SÉCURITÉ DES PROFILS, SQL N°1 : DEUX FONCTIONS DE LECTURE (AJOUT SEULEMENT)
-- Fichier : supabase/sql/securite_profils_1_fonctions.sql
--
-- Tâche « sécurité des profils » (plan validé le 2027-01-01, relevé releve_securite_profils.sql
-- exécuté en production le même jour). Ordre :
--   1. CE FICHIER : deux fonctions, rien d'autre. Aucune table, aucun droit, aucune règle, aucune
--      fonction existante n'est modifiée ; la facturation, les appels et les prix ne sont pas touchés.
--      Rien ne peut casser : l'appli actuelle ne les appelle pas.
--   2. La nouvelle appli (poussée avec l'accord du propriétaire) lit son propre profil par
--      get_my_profile() et l'âge d'une autre personne par get_profile_age().
--   3. Quelques heures après sa mise en ligne, le verrou (securite_profils_2_verrou.sql) retire aux
--      membres le droit de lire token_balance, earned_tokens, birthdate et is_available_for_random.
--
-- Fonctions ajoutées :
--   get_my_profile()           mon profil complet (solde, gains et date de naissance compris), pour
--                              la personne connectée seulement. Sans compte : aucune ligne.
--   get_profile_age(uuid)      l'âge d'une personne en années révolues, à la date de Kinshasa (jamais sa
--                              date de naissance). Mêmes règles que la lecture de public.profiles
--                              relevées le 2027-01-01 : membre connecté ; une femme non vérifiée
--                              seulement pour elle-même, l'équipe ou un homme qui a déjà une discussion
--                              avec elle (can_view_unverified_profile). Sinon, ou sans date : NULL.
--
-- Garde-fou : le script s'arrête AVANT toute création si les règles de lecture de profiles ou
-- can_view_unverified_profile ne sont plus celles du relevé (get_profile_age copie ces règles).
-- Il peut être relancé : il remplace seulement ses deux fonctions (repère KAREA-SECURITE-PROFILS-V1).
--
-- À exécuter dans Supabase > SQL Editor, en entier. La dernière requête (CONTRÔLE) doit afficher
-- true dans toutes les colonnes oui/non.
-- ==============================================================================

DO $guard$
DECLARE
    v_md5 TEXT;
    v_fn TEXT;
BEGIN
    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'Table public.profiles introuvable. Script arrêté, rien n''a changé.';
    END IF;
    IF (SELECT count(*) FROM pg_attribute
        WHERE attrelid = 'public.profiles'::regclass AND NOT attisdropped
          AND attname IN ('id', 'gender', 'is_verified', 'birthdate')) <> 4 THEN
        RAISE EXCEPTION 'Colonne id, gender, is_verified ou birthdate absente de profiles. Script arrêté, rien n''a changé.';
    END IF;

    -- Règles de LECTURE de profiles = celles du relevé du 2027-01-01 :
    --   permissives : USING (true) pour authenticated (deux règles identiques, en double) ;
    --   restrictive : « femmes non vérifiées masquées », empreinte fbc8251f...
    IF EXISTS (SELECT 1 FROM pg_policies
               WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd IN ('SELECT', 'ALL')
                 AND permissive = 'PERMISSIVE'
                 AND (md5(COALESCE(qual, '')) <> 'b326b5062b2f0e69046810717534cb09' OR roles <> ARRAY['authenticated']::NAME[])) THEN
        RAISE EXCEPTION 'Une règle de lecture de profiles n''est plus « USING (true) pour authenticated ». Script arrêté, rien n''a changé. Envoie le résultat du relevé releve_securite_profils.sql.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies
                   WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd = 'SELECT'
                     AND permissive = 'PERMISSIVE') THEN
        RAISE EXCEPTION 'Aucune règle de lecture permissive sur profiles. Script arrêté, rien n''a changé.';
    END IF;
    IF (SELECT count(*) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd IN ('SELECT', 'ALL')
          AND permissive = 'RESTRICTIVE') <> 1
       OR NOT EXISTS (SELECT 1 FROM pg_policies
                      WHERE schemaname = 'public' AND tablename = 'profiles' AND cmd = 'SELECT'
                        AND permissive = 'RESTRICTIVE' AND md5(COALESCE(qual, '')) = 'fbc8251fc3be8168221aace8906599ec'
                        AND 'authenticated' = ANY (roles)) THEN
        RAISE EXCEPTION 'La règle restrictive « Profils : femmes non vérifiées masquées » a changé. Script arrêté, rien n''a changé. Envoie le résultat du relevé releve_securite_profils.sql.';
    END IF;

    -- can_view_unverified_profile : texte relevé le 2027-01-01, avec les droits de la base
    IF to_regprocedure('public.can_view_unverified_profile(uuid)') IS NULL THEN
        RAISE EXCEPTION 'public.can_view_unverified_profile(uuid) introuvable. Script arrêté, rien n''a changé.';
    END IF;
    SELECT md5(regexp_replace(prosrc, '\s+', '', 'g')) INTO v_md5
    FROM pg_proc WHERE oid = 'public.can_view_unverified_profile(uuid)'::regprocedure AND prosecdef;
    IF v_md5 IS DISTINCT FROM 'ab77bec4ab6544763f2757534b7f3e72' THEN
        RAISE EXCEPTION 'public.can_view_unverified_profile(uuid) a changé depuis le relevé du 2027-01-01. Script arrêté, rien n''a changé.';
    END IF;

    -- Noms prévus : libres, ou déjà les fonctions de ce script (nouvelle exécution)
    FOREACH v_fn IN ARRAY ARRAY['get_my_profile', 'get_profile_age'] LOOP
        IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                   WHERE n.nspname = 'public' AND p.proname = v_fn
                     AND position('KAREA-SECURITE-PROFILS-V1' IN p.prosrc) = 0) THEN
            RAISE EXCEPTION 'Une fonction public.% existe déjà (pas celle de ce script). Script arrêté, rien n''a changé.', v_fn;
        END IF;
    END LOOP;
END
$guard$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. MON PROFIL COMPLET
--    Après le verrou, un membre ne pourra plus lire token_balance, earned_tokens, birthdate ni
--    is_available_for_random dans la table, pas même sur sa propre ligne (les droits par colonne
--    valent pour tous les membres). Son profil complet passe par cette fonction.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    -- KAREA-SECURITE-PROFILS-V1 : le profil complet de la personne connectée, et seulement le sien.
    SELECT p.*
    FROM public.profiles p
    WHERE auth.uid() IS NOT NULL
      AND p.id = auth.uid();
$$;

COMMENT ON FUNCTION public.get_my_profile() IS
    'KAREA : profil complet de la personne connectée (solde, gains et date de naissance compris). Sans compte : aucune ligne.';

-- ------------------------------------------------------------------------------
-- 2. L'ÂGE D'UNE PERSONNE (jamais sa date de naissance)
--    Années révolues à la date de Kinshasa. Mêmes règles que la lecture de public.profiles
--    (relevé du 2027-01-01) : « USING (true) pour authenticated » et « femmes non vérifiées masquées ».
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_profile_age(p_profile_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    -- KAREA-SECURITE-PROFILS-V1 : âge seulement si la personne connectée a le droit de lire ce profil.
    SELECT EXTRACT(YEAR FROM age((NOW() AT TIME ZONE 'Africa/Kinshasa')::DATE, p.birthdate))::INTEGER
    FROM public.profiles p
    WHERE auth.uid() IS NOT NULL
      AND p.id = p_profile_id
      AND p.birthdate IS NOT NULL
      AND (p.gender IS DISTINCT FROM 'female' OR p.is_verified OR public.can_view_unverified_profile(p.id));
$$;

COMMENT ON FUNCTION public.get_profile_age(UUID) IS
    'KAREA : âge (années révolues, date de Kinshasa) d''une personne que la personne connectée a le droit de voir ; NULL sinon. Jamais la date de naissance.';

-- Membres connectés seulement
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;
REVOKE ALL ON FUNCTION public.get_profile_age(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profile_age(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes oui/non doivent valoir true
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) = 2 AND bool_and(p.prosecdef AND 'search_path=public' = ANY (p.proconfig)
                                      AND position('KAREA-SECURITE-PROFILS-V1' IN p.prosrc) > 0)
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.get_my_profile()'), to_regprocedure('public.get_profile_age(uuid)'))) AS deux_fonctions_creees,
    (has_function_privilege('authenticated', 'public.get_my_profile()', 'EXECUTE')
     AND has_function_privilege('authenticated', 'public.get_profile_age(uuid)', 'EXECUTE')) AS appelables_par_les_membres,
    (NOT has_function_privilege('anon', 'public.get_my_profile()', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.get_profile_age(uuid)', 'EXECUTE')) AS fermees_sans_compte,
    -- L'éditeur SQL n'a pas de compte connecté : les deux fonctions ne doivent rien donner
    (NOT EXISTS (SELECT 1 FROM public.get_my_profile())
     AND public.get_profile_age((SELECT id FROM public.profiles ORDER BY created_at LIMIT 1)) IS NULL) AS rien_sans_compte,
    -- Rien d'autre n'a changé : droits de la table (avant le verrou), règles, facturation
    (has_table_privilege('authenticated', 'public.profiles', 'SELECT')
     AND has_table_privilege('anon', 'public.profiles', 'SELECT')) AS droits_de_la_table_inchanges,
    -- Règles de profiles : lecture « true » pour authenticated, « femmes non vérifiées masquées »,
    -- ajout et modification de sa propre ligne (auth.uid() = id) ; aucune autre
    (NOT EXISTS (SELECT 1 FROM pg_policies
                 WHERE schemaname = 'public' AND tablename = 'profiles'
                   AND NOT ((cmd = 'SELECT' AND permissive = 'PERMISSIVE' AND md5(COALESCE(qual, '')) = 'b326b5062b2f0e69046810717534cb09')
                            OR (cmd = 'SELECT' AND permissive = 'RESTRICTIVE' AND md5(COALESCE(qual, '')) = 'fbc8251fc3be8168221aace8906599ec')
                            OR (cmd = 'INSERT' AND permissive = 'PERMISSIVE' AND md5(COALESCE(with_check, '')) = 'bc9c729a84690340789a4e4f01175335')
                            OR (cmd = 'UPDATE' AND permissive = 'PERMISSIVE' AND md5(COALESCE(qual, '')) = 'bc9c729a84690340789a4e4f01175335'
                                AND with_check IS NULL)))
     AND (SELECT count(*) FROM pg_policies
          WHERE schemaname = 'public' AND tablename = 'profiles' AND permissive = 'RESTRICTIVE') = 1) AS regles_inchangees,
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
