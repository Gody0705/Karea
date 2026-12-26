-- ==============================================================================
-- KAREA : sécurité, suite de l'audit (contrôles en production du 2026-12-26)
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- Aucune facturation, aucun token, aucun cadeau, aucun prix n'est touché.
--
-- 1. MESSAGES : retire l'ancienne règle « Messages : les membres écrivent seulement du texte ».
--    Elle était revenue (messagerie_filtre_coordonnees.sql relancé après messagerie_photos_videos.sql)
--    et refusait toutes les photos et vidéos. La règle « …du texte, une photo ou une vidéo » reste.
-- 2. FEMMES NON VÉRIFIÉES : remet la fonction can_view_unverified_profile et la règle restrictive
--    « Profils : femmes non vérifiées masquées », comme verification_femmes_obligatoire.sql.
--    Une femme non vérifiée n'est visible que par elle-même, l'équipe admin et les hommes avec qui
--    elle a une conversation. Le déclencheur des cadeaux n'est pas remis : le verrou des gains
--    (trg_block_unverified_female_earnings) refuse déjà tout gain et annule le cadeau.
--    Le verrou des appels (enforce_call_verification) lit le profil des deux personnes : il repasse
--    en SECURITY DEFINER avec search_path = public, comme le faisait verification_femmes_obligatoire.sql
--    (il avait perdu ce réglage). Son contenu ne change pas : le script vérifie d'abord que c'est bien
--    le texte du dépôt (migration 20261126120000), sinon il s'arrête.
--    Pour lire son texte en production (lecture seule) :
--      SELECT pg_get_functiondef('public.enforce_call_verification()'::regprocedure);
-- 3. get_or_create_conversation : la fonction de production (relue le 2026-12-26), avec en plus :
--    connexion obligatoire, pas avec soi-même, un homme et une femme seulement, et une NOUVELLE
--    discussion ouverte par un homme seulement avec une femme vérifiée. Une discussion qui existe
--    déjà est rendue comme avant. search_path fixé. Plus appelable sans compte.
-- 4. unlock_conversation : ajoute seulement search_path = public (contenu inchangé).
--
-- Le script s'arrête sans rien changer si la production ne ressemble pas à ce qui est attendu.
--
-- Pour annuler le point 2 si quelque chose ne marche plus :
--   DROP POLICY "Profils : femmes non vérifiées masquées" ON public.profiles;
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. VÉRIFICATIONS AVANT TOUT CHANGEMENT
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_src TEXT;
    v_definer BOOLEAN;
    v_list TEXT;
    v_owner_ok BOOLEAN;
BEGIN
    IF to_regclass('public.profiles') IS NULL OR to_regclass('public.conversations') IS NULL
       OR to_regclass('public.messages') IS NULL THEN
        RAISE EXCEPTION 'Table profiles, conversations ou messages introuvable : script arrêté, rien n''a changé.';
    END IF;

    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Fonction is_admin() introuvable : script arrêté, rien n''a changé.';
    END IF;

    IF (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles'
          AND column_name IN ('gender', 'is_verified')) <> 2 THEN
        RAISE EXCEPTION 'Colonnes profiles.gender ou profiles.is_verified introuvables : script arrêté, rien n''a changé.';
    END IF;

    -- 1. La règle « texte, photo ou vidéo » doit exister avant de retirer l'ancienne
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'messages'
          AND policyname = 'Messages : les membres écrivent du texte, une photo ou une vidéo'
          AND permissive = 'RESTRICTIVE' AND cmd = 'INSERT'
    ) THEN
        RAISE EXCEPTION 'Règle « Messages : les membres écrivent du texte, une photo ou une vidéo » absente : script arrêté, rien n''a changé.';
    END IF;

    -- 2. Les fonctions du serveur doivent continuer à voir tous les profils
    IF (SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.profiles'::regclass) THEN
        RAISE EXCEPTION 'profiles est en FORCE ROW LEVEL SECURITY : script arrêté, rien n''a changé.';
    END IF;

    -- 2. Le verrou des appels : texte du dépôt (ou déjà corrigé par ce script), et son propriétaire voit tous les profils
    SELECT p.prosrc, p.prosecdef,
           (p.proowner = (SELECT c.relowner FROM pg_class c WHERE c.oid = 'public.profiles'::regclass))
           OR COALESCE((SELECT r.rolsuper OR r.rolbypassrls FROM pg_roles r WHERE r.oid = p.proowner), false)
    INTO v_src, v_definer, v_owner_ok
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.enforce_call_verification()');
    IF v_src IS NULL THEN
        RAISE EXCEPTION 'Fonction enforce_call_verification() introuvable : script arrêté, rien n''a changé.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                   WHERE tgname = 'trg_enforce_call_verification'
                     AND tgrelid = 'public.call_sessions'::regclass AND tgenabled <> 'D') THEN
        RAISE EXCEPTION 'Déclencheur trg_enforce_call_verification absent ou désactivé : script arrêté, rien n''a changé.';
    END IF;
    IF NOT v_definer AND md5(regexp_replace(v_src, '\s+', '', 'g')) <> '695e9731f802038c6b722c5e010c5e40' THEN
        RAISE EXCEPTION 'enforce_call_verification n''a pas le texte du dépôt : script arrêté, rien n''a changé. Envoie le résultat de : SELECT pg_get_functiondef(''public.enforce_call_verification()''::regprocedure);';
    END IF;
    IF NOT v_owner_ok THEN
        RAISE EXCEPTION 'Le propriétaire de enforce_call_verification ne voit pas tous les profils : script arrêté, rien n''a changé.';
    END IF;

    -- 2. Une autre fonction sans les droits du serveur qui lit les profils ne verrait plus les femmes non vérifiées
    SELECT string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', ', ' ORDER BY p.proname)
    INTO v_list
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f' AND NOT p.prosecdef
      AND p.oid <> 'public.enforce_call_verification()'::regprocedure
      AND p.prosrc ~* '\mprofiles\M';
    IF v_list IS NOT NULL THEN
        RAISE EXCEPTION 'Ces fonctions lisent les profils sans les droits du serveur, le masquage leur cacherait les femmes non vérifiées : %. Script arrêté, rien n''a changé.', v_list;
    END IF;

    -- 3. get_or_create_conversation doit être la version relue le 2026-12-26 (ou déjà corrigée par ce script)
    SELECT p.prosrc, p.prosecdef INTO v_src, v_definer
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_or_create_conversation(uuid)');
    IF v_src IS NULL THEN
        RAISE EXCEPTION 'Fonction get_or_create_conversation(uuid) introuvable : script arrêté, rien n''a changé.';
    END IF;
    IF NOT v_definer THEN
        RAISE EXCEPTION 'get_or_create_conversation n''est pas SECURITY DEFINER : script arrêté, rien n''a changé.';
    END IF;
    IF v_src NOT LIKE '%KAREA_CONVERSATION_INVALID%'
       AND md5(regexp_replace(v_src, '\s+', '', 'g')) <> '92c41821338944d024125a59019501bf' THEN
        RAISE EXCEPTION 'get_or_create_conversation a changé depuis le contrôle du 2026-12-26 : script arrêté, rien n''a changé.';
    END IF;

    -- 4. unlock_conversation doit exister
    IF to_regprocedure('public.unlock_conversation(uuid)') IS NULL THEN
        RAISE EXCEPTION 'Fonction unlock_conversation(uuid) introuvable : script arrêté, rien n''a changé.';
    END IF;
END $$;

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. MESSAGES : les photos et les vidéos sont de nouveau acceptées
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Messages : les membres écrivent seulement du texte" ON public.messages;

-- ------------------------------------------------------------------------------
-- 2. FEMMES NON VÉRIFIÉES : de nouveau masquées par la base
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

-- Le verrou des appels lit le profil des deux personnes : il le fait avec les droits de la base,
-- sinon la règle ci-dessus pourrait lui cacher une femme non vérifiée. ALTER FUNCTION ne change
-- QUE ces réglages : le contenu de la fonction en production est conservé tel quel.
-- Un déclencheur n'a pas besoin du droit EXECUTE pour se déclencher : personne ne l'appelle à la main.
ALTER FUNCTION public.enforce_call_verification() SECURITY DEFINER;
ALTER FUNCTION public.enforce_call_verification() SET search_path = public;
REVOKE ALL ON FUNCTION public.enforce_call_verification() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. OUVRIR UNE DISCUSSION : un homme et une femme seulement
--    Texte de production du 2026-12-26 ; les ajouts sont marqués « Ajout sécurité ».
--    Erreurs : KAREA_AUTH_REQUIRED, KAREA_CONVERSATION_INVALID, KAREA_PARTNER_NOT_VERIFIED
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_or_create_conversation(p_other_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    current_user_gender TEXT;
    v_other_gender TEXT;
    v_other_verified BOOLEAN;
    v_man_id UUID;
    v_woman_id UUID;
    v_conversation_id UUID;
BEGIN
    -- Ajout sécurité : une personne connectée, et jamais avec soi-même
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED' USING ERRCODE = '28000';
    END IF;
    IF p_other_user_id IS NULL OR p_other_user_id = auth.uid() THEN
        RAISE EXCEPTION 'KAREA_CONVERSATION_INVALID' USING ERRCODE = 'P0001';
    END IF;

    SELECT gender INTO current_user_gender FROM public.profiles WHERE id = auth.uid();
    SELECT gender, is_verified INTO v_other_gender, v_other_verified
    FROM public.profiles WHERE id = p_other_user_id;

    -- Ajout sécurité : un homme et une femme, jamais deux personnes du même sexe
    IF current_user_gender IS NULL OR v_other_gender IS NULL
       OR current_user_gender NOT IN ('male', 'female')
       OR v_other_gender NOT IN ('male', 'female')
       OR current_user_gender = v_other_gender THEN
        RAISE EXCEPTION 'KAREA_CONVERSATION_INVALID' USING ERRCODE = 'P0001';
    END IF;

    IF current_user_gender = 'male' THEN
        v_man_id := auth.uid();
        v_woman_id := p_other_user_id;
    ELSE
        v_woman_id := auth.uid();
        v_man_id := p_other_user_id;
    END IF;

    SELECT id INTO v_conversation_id
    FROM public.conversations
    WHERE man_id = v_man_id AND woman_id = v_woman_id;

    IF v_conversation_id IS NULL THEN
        -- Ajout sécurité : un homme n'ouvre une nouvelle discussion qu'avec une femme vérifiée
        IF current_user_gender = 'male' AND v_other_verified IS NOT TRUE THEN
            RAISE EXCEPTION 'KAREA_PARTNER_NOT_VERIFIED' USING ERRCODE = 'P0001';
        END IF;

        INSERT INTO public.conversations (man_id, woman_id, is_unlocked_by_man)
        VALUES (v_man_id, v_woman_id, FALSE)
        RETURNING id INTO v_conversation_id;
    END IF;

    RETURN v_conversation_id;
END;
$function$;

-- Membres connectés seulement (avant : appelable sans compte)
GRANT EXECUTE ON FUNCTION public.get_or_create_conversation(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_or_create_conversation(uuid) FROM PUBLIC, anon;

-- ------------------------------------------------------------------------------
-- 4. DÉBLOCAGE : seulement le search_path, le contenu de la fonction ne change pas
-- ------------------------------------------------------------------------------
ALTER FUNCTION public.unlock_conversation(uuid) SET search_path = public;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : les cinq premières colonnes doivent valoir true.
-- La dernière est une information : discussions déjà ouvertes entre deux personnes du même
-- sexe (ou avec un profil sans sexe). 0 attendu ; sinon, ce sont des discussions à regarder.
-- ------------------------------------------------------------------------------
SELECT
    NOT EXISTS (SELECT 1 FROM pg_policies
                WHERE schemaname = 'public' AND tablename = 'messages'
                  AND policyname = 'Messages : les membres écrivent seulement du texte')
      AND EXISTS (SELECT 1 FROM pg_policies
                  WHERE schemaname = 'public' AND tablename = 'messages'
                    AND policyname = 'Messages : les membres écrivent du texte, une photo ou une vidéo'
                    AND permissive = 'RESTRICTIVE') AS photos_videos_acceptees,
    EXISTS (SELECT 1 FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'profiles'
              AND policyname = 'Profils : femmes non vérifiées masquées'
              AND permissive = 'RESTRICTIVE')
      AND COALESCE((SELECT p.prosecdef FROM pg_proc p
                    WHERE p.oid = to_regprocedure('public.can_view_unverified_profile(uuid)')), false)
      AS femmes_non_verifiees_masquees,
    COALESCE((SELECT p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND md5(regexp_replace(p.prosrc, '\s+', '', 'g')) = '695e9731f802038c6b722c5e010c5e40'
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.enforce_call_verification()')), false)
      AND EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'trg_enforce_call_verification'
                    AND tgrelid = 'public.call_sessions'::regclass AND tgenabled <> 'D')
      AS verrou_des_appels_garde,
    COALESCE((SELECT p.prosrc LIKE '%KAREA_CONVERSATION_INVALID%'
                     AND p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_or_create_conversation(uuid)')), false)
      AS conversation_protegee,
    COALESCE((SELECT 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.unlock_conversation(uuid)')), false)
      AS deblocage_avec_search_path,
    (SELECT count(*) FROM public.conversations c
     LEFT JOIN public.profiles m ON m.id = c.man_id
     LEFT JOIN public.profiles w ON w.id = c.woman_id
     WHERE m.gender IS DISTINCT FROM 'male' OR w.gender IS DISTINCT FROM 'female')
      AS discussions_meme_sexe_a_regarder;
