-- ==============================================================================
-- KAREA - COMPTAGE DES INSTALLATIONS DE L'APPLI (ADMIN › VUE D'ENSEMBLE)
-- Fichier : supabase/sql/installations_app.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script : il AJOUTE une table et deux fonctions. Il ne réécrit aucune
-- fonction existante et ne change aucune table existante.
--  - Table app_installs : une ligne par compte et par appareil où Karea est installé
--    (plateforme Android, iPhone ou ordinateur, et façon dont on l'a vu). Fermée aux membres :
--    personne ne la lit ni n'y écrit directement.
--  - record_app_install(p_device_id, p_platform, p_source) : appelée par l'appli, pour un
--    membre connecté seulement.
--      * 'appinstalled' : le navigateur a annoncé l'installation (Android, ordinateur) ;
--      * 'standalone'   : Karea s'est ouvert en mode installé (iPhone, et Android pour les
--        personnes qui l'avaient installé avant ce comptage).
--    Une seule fois par compte et par appareil (clé unique), 10 appareils au plus par compte.
--    Renvoie 'recorded', 'already_counted', 'device_limit', 'invalid' ou 'no_profile'.
--  - admin_app_install_stats() : chiffres pour l'admin (personnes, appareils, Android /
--    iPhone / ordinateur, hommes / femmes, 7 derniers jours). Le sexe est lu par le serveur
--    dans le profil, jamais envoyé par le téléphone.
--
-- Limites : une installation sans compte n'est pas comptée ; une désinstallation ne se voit
-- pas (le navigateur ne la signale pas) ; la plateforme est indiquée par l'appli.
-- Aucune fonction de facturation, de prix, de cadeau ou de retrait n'est touchée.
-- Script ré-exécutable : les installations déjà comptées sont gardées.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. GARDE-FOUS : le script s'arrête (et ne change rien) si un prérequis manque
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_comment TEXT;
    v_src TEXT;
    v_other TEXT;
BEGIN
    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : la table profiles est absente.';
    END IF;

    SELECT string_agg(c, ', ') INTO v_missing
    FROM unnest(ARRAY['id', 'gender']) AS c
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = c);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes absentes dans profiles (%).', v_missing;
    END IF;

    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Arrêt : la fonction is_admin est absente (exécuter d''abord admin_etape1_vue_ensemble.sql).';
    END IF;

    -- Ré-exécution : la table déjà en place doit être celle de ce script (repère dans son commentaire)
    IF to_regclass('public.app_installs') IS NOT NULL THEN
        v_comment := obj_description(to_regclass('public.app_installs'), 'pg_class');
        IF v_comment IS NULL OR position('karea:installations_app' IN v_comment) = 0 THEN
            RAISE EXCEPTION 'Arrêt : une autre table app_installs existe déjà. À regarder avant de continuer.';
        END IF;
    END IF;

    -- Ré-exécution : les fonctions déjà en place doivent être celles de ce script
    SELECT p.prosrc INTO v_src FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.record_app_install(text, text, text)');
    IF v_src IS NOT NULL AND position('karea:installations_app' IN v_src) = 0 THEN
        RAISE EXCEPTION 'Arrêt : une autre fonction record_app_install existe déjà. À regarder avant de continuer.';
    END IF;

    v_src := NULL;
    SELECT p.prosrc INTO v_src FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.admin_app_install_stats()');
    IF v_src IS NOT NULL AND position('karea:installations_app' IN v_src) = 0 THEN
        RAISE EXCEPTION 'Arrêt : une autre fonction admin_app_install_stats existe déjà. À regarder avant de continuer.';
    END IF;

    -- Aucune autre version (autres paramètres) de ces fonctions ne doit exister
    SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_other
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('record_app_install', 'admin_app_install_stats')
      AND p.oid NOT IN (COALESCE(to_regprocedure('public.record_app_install(text, text, text)'), 0),
                        COALESCE(to_regprocedure('public.admin_app_install_stats()'), 0));
    IF v_other IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : une autre version de ces fonctions existe déjà (%). À regarder avant de continuer.', v_other;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. TABLE : une ligne par compte et par appareil
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_installs (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    -- Même identifiant d'appareil que les bannissements (user_devices, cookie karea_device)
    device_id TEXT NOT NULL CHECK (device_id ~ '^[A-Za-z0-9-]{16,64}$'),
    platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'desktop')),
    source TEXT NOT NULL CHECK (source IN ('appinstalled', 'standalone')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, device_id)
);

COMMENT ON TABLE public.app_installs IS
    'karea:installations_app — Karea installé sur un appareil, une ligne par compte et par appareil. '
    'Écrite seulement par record_app_install, lue seulement par admin_app_install_stats.';

-- Fermée aux membres : tout passe par les deux fonctions ci-dessous
ALTER TABLE public.app_installs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_installs FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. FONCTION : l'appli compte une installation (membre connecté)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_app_install(p_device_id TEXT, p_platform TEXT, p_source TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- karea:installations_app
-- Une seule fois par compte et par appareil ; 10 appareils au plus par compte.
DECLARE
    v_uid UUID := auth.uid();
    v_device TEXT := btrim(COALESCE(p_device_id, ''));
    v_platform TEXT := lower(btrim(COALESCE(p_platform, '')));
    v_source TEXT := lower(btrim(COALESCE(p_source, '')));
    v_count INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    IF v_device !~ '^[A-Za-z0-9-]{16,64}$'
       OR v_platform NOT IN ('android', 'ios', 'desktop')
       OR v_source NOT IN ('appinstalled', 'standalone') THEN
        RETURN 'invalid';
    END IF;

    -- Le sexe sera lu dans le profil : pas de profil, pas de comptage (l'appli réessaiera)
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
        RETURN 'no_profile';
    END IF;

    IF EXISTS (SELECT 1 FROM public.app_installs WHERE user_id = v_uid AND device_id = v_device) THEN
        RETURN 'already_counted';
    END IF;

    SELECT count(*) INTO v_count FROM public.app_installs WHERE user_id = v_uid;
    IF v_count >= 10 THEN
        RETURN 'device_limit';
    END IF;

    INSERT INTO public.app_installs (user_id, device_id, platform, source)
    VALUES (v_uid, v_device, v_platform, v_source)
    ON CONFLICT (user_id, device_id) DO NOTHING;
    RETURN CASE WHEN FOUND THEN 'recorded' ELSE 'already_counted' END;
END;
$$;

REVOKE ALL ON FUNCTION public.record_app_install(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_app_install(TEXT, TEXT, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. FONCTION : chiffres pour Admin › Vue d'ensemble (admin seulement)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_app_install_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
-- karea:installations_app
-- « Personnes » = comptes différents ; une personne qui a installé Karea sur un Android et sur
-- un iPhone compte dans les deux plateformes, mais une seule fois dans le total.
DECLARE
    v_result JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    WITH i AS (
        SELECT a.user_id, a.platform, a.source, a.created_at, p.gender
        FROM public.app_installs a
        LEFT JOIN public.profiles p ON p.id = a.user_id
    ), firsts AS (
        SELECT user_id, min(created_at) AS first_at FROM public.app_installs GROUP BY user_id
    )
    SELECT jsonb_build_object(
        'people', count(DISTINCT user_id),
        'devices', count(*),
        'since', min(created_at),
        'people_by_platform', jsonb_build_object(
            'android', count(DISTINCT user_id) FILTER (WHERE platform = 'android'),
            'ios', count(DISTINCT user_id) FILTER (WHERE platform = 'ios'),
            'desktop', count(DISTINCT user_id) FILTER (WHERE platform = 'desktop')),
        'people_by_gender', jsonb_build_object(
            'male', count(DISTINCT user_id) FILTER (WHERE gender = 'male'),
            'female', count(DISTINCT user_id) FILTER (WHERE gender = 'female')),
        'people_by_platform_gender', jsonb_build_object(
            'android', jsonb_build_object(
                'male', count(DISTINCT user_id) FILTER (WHERE platform = 'android' AND gender = 'male'),
                'female', count(DISTINCT user_id) FILTER (WHERE platform = 'android' AND gender = 'female')),
            'ios', jsonb_build_object(
                'male', count(DISTINCT user_id) FILTER (WHERE platform = 'ios' AND gender = 'male'),
                'female', count(DISTINCT user_id) FILTER (WHERE platform = 'ios' AND gender = 'female')),
            'desktop', jsonb_build_object(
                'male', count(DISTINCT user_id) FILTER (WHERE platform = 'desktop' AND gender = 'male'),
                'female', count(DISTINCT user_id) FILTER (WHERE platform = 'desktop' AND gender = 'female'))),
        'devices_by_source', jsonb_build_object(
            'appinstalled', count(*) FILTER (WHERE source = 'appinstalled'),
            'standalone', count(*) FILTER (WHERE source = 'standalone')),
        'new_people_7_days', (SELECT count(*) FROM firsts WHERE first_at >= NOW() - INTERVAL '7 days'),
        'new_devices_7_days', count(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days'))
    INTO v_result
    FROM i;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_app_install_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_app_install_stats() TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes doivent valoir true.
-- ------------------------------------------------------------------------------
SELECT
    COALESCE((SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.app_installs')), false)
      AS table_installee,
    COALESCE(NOT has_table_privilege('authenticated', to_regclass('public.app_installs'), 'SELECT')
             AND NOT has_table_privilege('authenticated', to_regclass('public.app_installs'), 'INSERT')
             AND NOT has_table_privilege('authenticated', to_regclass('public.app_installs'), 'UPDATE')
             AND NOT has_table_privilege('authenticated', to_regclass('public.app_installs'), 'DELETE')
             AND NOT has_table_privilege('anon', to_regclass('public.app_installs'), 'SELECT')
             AND NOT has_table_privilege('anon', to_regclass('public.app_installs'), 'INSERT')
             AND NOT has_table_privilege('anon', to_regclass('public.app_installs'), 'UPDATE')
             AND NOT has_table_privilege('anon', to_regclass('public.app_installs'), 'DELETE'), false)
      AS table_fermee_aux_membres,
    EXISTS (SELECT 1 FROM pg_constraint c
            WHERE c.conrelid = to_regclass('public.app_installs') AND c.contype = 'p'
              AND pg_get_constraintdef(c.oid) = 'PRIMARY KEY (user_id, device_id)')
      AS une_fois_par_compte_et_appareil,
    COALESCE((SELECT p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND position('auth.uid()' IN p.prosrc) > 0
                     AND position('v_count >= 10' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.record_app_install(text, text, text)')), false)
      AS comptage_par_le_serveur,
    COALESCE(has_function_privilege('authenticated', to_regprocedure('public.record_app_install(text, text, text)'), 'EXECUTE')
             AND NOT has_function_privilege('anon', to_regprocedure('public.record_app_install(text, text, text)'), 'EXECUTE'), false)
      AS comptage_membres_connectes_seulement,
    COALESCE((SELECT p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND position('public.is_admin()' IN p.prosrc) > 0
              FROM pg_proc p WHERE p.oid = to_regprocedure('public.admin_app_install_stats()')), false)
      AND COALESCE(NOT has_function_privilege('anon', to_regprocedure('public.admin_app_install_stats()'), 'EXECUTE'), false)
      AS chiffres_admin_seulement;
