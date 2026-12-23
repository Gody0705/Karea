-- ==============================================================================
-- KAREA - CHARTE DES CRÉATRICES (sans blocage des appels)
-- Fichier : supabase/sql/charte_createurs.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois. Script ré-exécutable sans risque.
--
-- La Charte des créatrices fait partie des Conditions d'utilisation (première partie). Elle est acceptée
-- à l'inscription, avec la case « J'accepte les Conditions d'utilisation et la Charte des créatrices ».
-- AUCUN APPEL N'EST BLOQUÉ : ni les appels directs, ni le Hasard.
--
-- Ce que fait ce script :
--  1. Si l'ancienne version de ce script (qui bloquait les appels) a été exécutée, il la retire :
--     déclencheur trg_enforce_creator_charter, fonctions enforce_creator_charter, accept_creator_charter et
--     _has_accepted_creator_charter, et remet le Hasard (find_random_match) exactement comme avant.
--     Sinon, rien à retirer : le Hasard n'est pas touché.
--  2. Table « creator_charter_acceptances » : une ligne par femme et par version de la Charte
--     (date, version, et comment : 'signup' = case cochée à l'inscription ; 'existing' = déjà inscrite,
--     elle avait accepté les conditions avant que la Charte en fasse partie).
--  3. Version en vigueur : _creator_charter_version() = '2026-12-23'
--     (doit être identique à CREATOR_CHARTER_VERSION dans src/content/legal/constants.ts).
--  4. Nouvelle inscrite : déclencheur trg_creator_charter_on_profile à la création du profil d'une femme
--     (lit la case cochée dans les métadonnées du compte : creator_charter_version). Ne bloque jamais l'inscription.
--  5. Femmes déjà inscrites : toutes marquées comme ayant accepté (source 'existing'). Elles reçoivent
--     les appels normalement ; l'appli leur montre une seule fois « Nos règles évoluent ».
--  6. La femme connectée : get_my_creator_charter() et mark_my_creator_charter_notice_seen() (« J'ai compris »).
--  7. Admin : admin_get_creator_charter(user_id) pour la fiche d'une femme (acceptée, quand, comment).
--
-- Aucun prix, aucun pourcentage, aucune fonction de facturation, aucun cadeau et aucun solde ne sont modifiés.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (le script s'arrête sans rien modifier si l'un d'eux manque)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.sch || '.' || t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('public', 'profiles', 'id'), ('public', 'profiles', 'gender'),
        ('public', 'call_sessions', 'id'),
        ('auth', 'users', 'id'), ('auth', 'users', 'raw_user_meta_data')
    ) AS t(sch, tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = t.sch AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    IF to_regprocedure('public.is_admin()') IS NULL OR to_regprocedure('public.find_random_match()') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : fonction is_admin() ou find_random_match() introuvable. Rien n''a été modifié.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RETRAIT DE L'ANCIENNE VERSION (seulement si elle a été exécutée) : plus aucun blocage des appels
-- ------------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_enforce_creator_charter ON public.call_sessions;
DROP FUNCTION IF EXISTS public.enforce_creator_charter();
DROP FUNCTION IF EXISTS public.accept_creator_charter(TEXT);

-- Hasard : l'ancienne version avait modifié 3 lignes de find_random_match() (marqueur « KAREA charte_createurs »).
-- On remet exactement le texte d'avant. Sans le marqueur, la fonction n'est pas touchée.
DO $$
DECLARE
    v_def TEXT;
    c_filter CONSTANT TEXT := 'AND (p.gender <> ''female'' OR p.is_verified)';
    c_filter_new CONSTANT TEXT := 'AND (p.gender <> ''female'' OR (p.is_verified AND public._has_accepted_creator_charter(p.id)))';
    c_caller CONSTANT TEXT := 'IF v_caller.gender = ''female'' AND NOT v_caller.is_verified THEN';
    c_check CONSTANT TEXT :=
        'IF v_caller.gender = ''female'' AND v_caller.is_verified AND NOT public._has_accepted_creator_charter(v_caller.id) THEN'
        || E'\n        -- KAREA charte_createurs : une femme vérifiée doit avoir accepté la Charte des créatrices'
        || E'\n        RETURN jsonb_build_object(''success'', false, ''reason'', ''charter_required'');'
        || E'\n    END IF;\n\n    ';
BEGIN
    v_def := pg_get_functiondef('public.find_random_match()'::regprocedure);
    IF position('KAREA charte_createurs' IN v_def) = 0 THEN
        RETURN; -- jamais modifiée par l'ancienne version
    END IF;

    IF (length(v_def) - length(replace(v_def, c_filter_new, ''))) / length(c_filter_new) <> 2
       OR (length(v_def) - length(replace(v_def, c_check || c_caller, ''))) / length(c_check || c_caller) <> 1 THEN
        RAISE EXCEPTION 'Arrêt : la fonction du Hasard (find_random_match) a changé depuis l''ancienne version de ce script. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;

    v_def := replace(v_def, c_check || c_caller, c_caller);
    v_def := replace(v_def, c_filter_new, c_filter);
    IF position('_has_accepted_creator_charter' IN v_def) > 0 OR position('KAREA charte_createurs' IN v_def) > 0 THEN
        RAISE EXCEPTION 'Arrêt : la fonction du Hasard (find_random_match) n''a pas pu être remise comme avant. Rien n''a été modifié : envoie-moi son code actuel.';
    END IF;
    EXECUTE v_def;
END $$;

DROP FUNCTION IF EXISTS public._has_accepted_creator_charter(UUID);

-- ------------------------------------------------------------------------------
-- 2. TABLE DES ACCEPTATIONS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creator_charter_acceptances (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    -- Version acceptée (date de la Charte, AAAA-MM-JJ)
    version TEXT NOT NULL CHECK (version ~ '^\d{4}-\d{2}-\d{2}$'),
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, version)
);

-- 'signup' : case cochée à l'inscription ; 'existing' : déjà inscrite (conditions acceptées avant la Charte)
ALTER TABLE public.creator_charter_acceptances ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'existing';
-- Fenêtre « Nos règles évoluent » fermée (« J'ai compris ») : seulement pour les femmes déjà inscrites
ALTER TABLE public.creator_charter_acceptances ADD COLUMN IF NOT EXISTS notice_seen_at TIMESTAMPTZ;
ALTER TABLE public.creator_charter_acceptances DROP CONSTRAINT IF EXISTS creator_charter_acceptances_source_check;
ALTER TABLE public.creator_charter_acceptances
    ADD CONSTRAINT creator_charter_acceptances_source_check CHECK (source IN ('signup', 'existing'));

CREATE INDEX IF NOT EXISTS creator_charter_acceptances_user_idx
    ON public.creator_charter_acceptances (user_id, accepted_at DESC);

ALTER TABLE public.creator_charter_acceptances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Charte : chacune lit ses acceptations" ON public.creator_charter_acceptances;
CREATE POLICY "Charte : chacune lit ses acceptations"
ON public.creator_charter_acceptances FOR SELECT TO authenticated
USING (user_id = auth.uid());
-- Aucune écriture directe depuis le navigateur
REVOKE ALL ON public.creator_charter_acceptances FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.creator_charter_acceptances FROM authenticated;
GRANT SELECT ON public.creator_charter_acceptances TO authenticated;
REVOKE ALL ON SEQUENCE public.creator_charter_acceptances_id_seq FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. VERSION EN VIGUEUR
-- ------------------------------------------------------------------------------
-- À changer seulement avec une nouvelle version de la Charte (et CREATOR_CHARTER_VERSION dans l'appli),
-- puis ré-exécuter ce script : les femmes sont marquées pour la nouvelle version et voient la fenêtre d'information.
CREATE OR REPLACE FUNCTION public._creator_charter_version()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT '2026-12-23'::TEXT;
$$;

-- ------------------------------------------------------------------------------
-- 4. NOUVELLE INSCRITE : acceptation enregistrée à la création de son profil
--    La case de l'inscription écrit creator_charter_version dans les métadonnées du compte.
--    Sans elle (case cochée avant ce changement) : 'existing', comme les femmes déjà inscrites.
--    Ce déclencheur ne bloque jamais la création du profil.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._creator_charter_on_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_version TEXT;
BEGIN
    BEGIN
        SELECT u.raw_user_meta_data->>'creator_charter_version' INTO v_version
        FROM auth.users u WHERE u.id = NEW.id;

        INSERT INTO public.creator_charter_acceptances (user_id, version, source)
        VALUES (
            NEW.id,
            public._creator_charter_version(),
            CASE WHEN v_version IS NOT DISTINCT FROM public._creator_charter_version() THEN 'signup' ELSE 'existing' END
        )
        ON CONFLICT (user_id, version) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA charte : acceptation non enregistrée pour % (%)', NEW.id, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public._creator_charter_on_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_creator_charter_on_profile ON public.profiles;
CREATE TRIGGER trg_creator_charter_on_profile
AFTER INSERT OR UPDATE OF gender ON public.profiles
FOR EACH ROW
WHEN (NEW.gender = 'female')
EXECUTE FUNCTION public._creator_charter_on_profile();

-- ------------------------------------------------------------------------------
-- 5. FEMMES DÉJÀ INSCRITES : marquées comme ayant accepté la Charte (avec les conditions)
--    Avant le 21 décembre 2026, l'inscription disait déjà « En créant un compte, vous confirmez avoir au moins
--    18 ans et acceptez nos conditions d'utilisation » ; depuis, la case est obligatoire.
-- ------------------------------------------------------------------------------
INSERT INTO public.creator_charter_acceptances (user_id, version, source)
SELECT
    p.id,
    public._creator_charter_version(),
    CASE WHEN u.raw_user_meta_data->>'creator_charter_version' IS NOT DISTINCT FROM public._creator_charter_version()
         THEN 'signup' ELSE 'existing' END
FROM public.profiles p
LEFT JOIN auth.users u ON u.id = p.id
WHERE p.gender = 'female'
ON CONFLICT (user_id, version) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 6. LA FEMME CONNECTÉE
-- ------------------------------------------------------------------------------
-- applies : c'est une femme ; accepted : la version en vigueur est acceptée ;
-- notice : déjà inscrite, et la fenêtre « Nos règles évoluent » n'a pas encore été fermée.
CREATE OR REPLACE FUNCTION public.get_my_creator_charter()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_gender TEXT;
    v_row public.creator_charter_acceptances%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    SELECT gender INTO v_gender FROM public.profiles WHERE id = v_uid;

    SELECT * INTO v_row
    FROM public.creator_charter_acceptances
    WHERE user_id = v_uid AND version = public._creator_charter_version();

    RETURN jsonb_build_object(
        'applies', v_gender IS NOT DISTINCT FROM 'female',
        'version', public._creator_charter_version(),
        'accepted', v_row.id IS NOT NULL,
        'accepted_at', v_row.accepted_at,
        'source', v_row.source,
        'notice', v_gender IS NOT DISTINCT FROM 'female' AND v_row.id IS NOT NULL
                  AND v_row.source = 'existing' AND v_row.notice_seen_at IS NULL
    );
END;
$$;

-- « J'ai compris » : la fenêtre d'information ne revient plus (une seule fois par compte)
CREATE OR REPLACE FUNCTION public.mark_my_creator_charter_notice_seen()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    UPDATE public.creator_charter_acceptances
    SET notice_seen_at = NOW()
    WHERE user_id = v_uid
      AND version = public._creator_charter_version()
      AND notice_seen_at IS NULL;

    RETURN public.get_my_creator_charter();
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. ADMIN : fiche d'une femme (acceptée ou non, quand, comment, versions acceptées)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_creator_charter(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_gender TEXT;
    v_row public.creator_charter_acceptances%ROWTYPE;
    v_history JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT gender INTO v_gender FROM public.profiles WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;

    SELECT * INTO v_row
    FROM public.creator_charter_acceptances
    WHERE user_id = p_user_id AND version = public._creator_charter_version();

    SELECT COALESCE(jsonb_agg(jsonb_build_object('version', a.version, 'accepted_at', a.accepted_at, 'source', a.source)
                              ORDER BY a.accepted_at DESC), '[]'::JSONB)
    INTO v_history
    FROM public.creator_charter_acceptances a
    WHERE a.user_id = p_user_id;

    RETURN jsonb_build_object(
        'applies', v_gender IS NOT DISTINCT FROM 'female',
        'version', public._creator_charter_version(),
        'accepted', v_row.id IS NOT NULL,
        'accepted_at', v_row.accepted_at,
        'source', v_row.source,
        'notice_seen_at', v_row.notice_seen_at,
        'history', v_history
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. DROITS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_my_creator_charter() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_creator_charter() TO authenticated;
REVOKE ALL ON FUNCTION public.mark_my_creator_charter_notice_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_my_creator_charter_notice_seen() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_get_creator_charter(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_creator_charter(UUID) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- 9. CONTRÔLE : tout doit être « true », et femmes_sans_charte doit être 0
-- ------------------------------------------------------------------------------
SELECT
    to_regclass('public.creator_charter_acceptances') IS NOT NULL AS table_acceptations,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.creator_charter_acceptances'::regclass) AS acceptations_protegees,
    public._creator_charter_version() AS version_en_vigueur,
    (NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_enforce_creator_charter')
        AND to_regprocedure('public.enforce_creator_charter()') IS NULL) AS aucun_blocage_des_appels,
    position('_has_accepted_creator_charter' IN pg_get_functiondef('public.find_random_match()'::regprocedure)) = 0 AS hasard_sans_charte,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_creator_charter_on_profile'
            AND tgrelid = 'public.profiles'::regclass AND tgenabled <> 'D') AS enregistrement_a_l_inscription,
    NOT has_table_privilege('authenticated', 'public.creator_charter_acceptances', 'INSERT') AS ecriture_interdite_au_navigateur,
    (SELECT count(*) FROM public.profiles WHERE gender = 'female') AS femmes_inscrites,
    (SELECT count(*) FROM public.creator_charter_acceptances
        WHERE version = public._creator_charter_version() AND source = 'existing') AS deja_inscrites_marquees,
    (SELECT count(*) FROM public.profiles p WHERE p.gender = 'female' AND NOT EXISTS (
        SELECT 1 FROM public.creator_charter_acceptances a
        WHERE a.user_id = p.id AND a.version = public._creator_charter_version())) AS femmes_sans_charte;
