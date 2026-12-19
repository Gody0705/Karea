-- ==============================================================================
-- KAREA - ADMIN › PHOTOS : LES PHOTOS LES PLUS RÉCENTES DE TOUS LES MEMBRES
-- Fichier : supabase/sql/admin_photos_recentes.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis (déjà en production) : la fonction public.is_admin() (Admin étape 1) et la table
-- public.profile_photos (galerie). S'il en manque un, le script s'arrête au début, sans rien modifier.
--
-- Ce que fait ce script : UNE fonction de LECTURE, admin_list_recent_photos, réservée aux
-- administrateurs. Elle renvoie, des plus récentes aux plus anciennes :
--   - les photos de galerie publiées ;
--   - les photos de profil importées (dossier « avatars »).
-- La page Admin › Photos s'en sert pour afficher les nouvelles photos avec un bouton
-- « Refuser la photo ». Le refus lui-même utilise les fonctions admin qui existent déjà
-- (admin_remove_photo et admin_set_profile_photo) : elles ne sont pas modifiées.
--
-- Ce qui ne change pas : aucune table, aucune photo, aucun prix, aucun token, aucun paiement.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_col TEXT;
BEGIN
    IF to_regprocedure('public.is_admin()') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la fonction public.is_admin() n''existe pas.';
    END IF;

    IF to_regclass('public.profile_photos') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table public.profile_photos n''existe pas.';
    END IF;

    FOREACH v_col IN ARRAY ARRAY['user_id', 'storage_path', 'thumb_path', 'status', 'created_at'] LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'profile_photos' AND column_name = v_col) THEN
            RAISE EXCEPTION 'Prérequis manquant : colonne profile_photos.% introuvable.', v_col;
        END IF;
    END LOOP;

    FOREACH v_col IN ARRAY ARRAY['first_name', 'gender', 'is_verified', 'avatar_url', 'updated_at', 'created_at'] LOOP
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = v_col) THEN
            RAISE EXCEPTION 'Prérequis manquant : colonne profiles.% introuvable.', v_col;
        END IF;
    END LOOP;

    IF to_regclass('storage.objects') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table storage.objects n''existe pas.';
    END IF;

    -- Ne jamais écraser une fonction du même nom qui ne viendrait pas de ce script.
    IF to_regprocedure('public.admin_list_recent_photos(integer, timestamp with time zone)') IS NOT NULL THEN
        IF pg_get_functiondef(to_regprocedure('public.admin_list_recent_photos(integer, timestamp with time zone)'))
           NOT LIKE '%KAREA-PHOTOS-ADMIN-V1%' THEN
            RAISE EXCEPTION 'Une fonction public.admin_list_recent_photos existe déjà et ne vient pas de ce script : rien n''a été modifié.';
        END IF;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. LISTE DES PHOTOS RÉCENTES (administrateurs seulement)
--    p_limit  : nombre de photos (60 par défaut, 200 au maximum) ;
--    p_before : pour « Voir plus » : seulement les photos plus anciennes que cette date.
--    source   : 'gallery' (photo de galerie) ou 'avatar' (photo de profil importée).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_recent_photos(
    p_limit INTEGER DEFAULT 60,
    p_before TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
    source TEXT,
    photo_id UUID,
    user_id UUID,
    first_name TEXT,
    gender TEXT,
    is_verified BOOLEAN,
    avatar_url TEXT,
    storage_path TEXT,
    thumb_path TEXT,
    uploaded_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
    -- KAREA-PHOTOS-ADMIN-V1 : lecture seule, réservée aux administrateurs.
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    WITH all_photos AS (
        -- Photos de galerie publiées
        SELECT 'gallery'::TEXT  AS src,
               ph.id            AS pid,
               ph.user_id       AS uid,
               ph.storage_path  AS spath,
               ph.thumb_path    AS tpath,
               ph.created_at    AS at
          FROM public.profile_photos ph
         WHERE ph.status = 'ready'
        UNION ALL
        -- Photos de profil importées : date d'envoi du fichier (à défaut, dernière mise à jour du profil)
        SELECT 'avatar'::TEXT,
               NULL::UUID,
               p.id,
               x.path,
               NULL::TEXT,
               COALESCE(o.created_at, p.updated_at, p.created_at)
          FROM public.profiles p
          CROSS JOIN LATERAL (
              SELECT substring(split_part(p.avatar_url, '?', 1) FROM '/storage/v1/object/public/avatars/(.+)$') AS path
          ) x
          LEFT JOIN storage.objects o ON o.bucket_id = 'avatars' AND o.name = x.path
         WHERE x.path IS NOT NULL
    )
    SELECT a.src,
           a.pid,
           a.uid,
           p.first_name::TEXT,
           p.gender::TEXT,
           p.is_verified,
           p.avatar_url::TEXT,
           a.spath,
           a.tpath,
           a.at
      FROM all_photos a
      JOIN public.profiles p ON p.id = a.uid
     WHERE p_before IS NULL OR a.at < p_before
     ORDER BY a.at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 60), 1), 200);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_recent_photos(INTEGER, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_recent_photos(INTEGER, TIMESTAMPTZ) TO authenticated;

COMMIT;

-- ------------------------------------------------------------------------------
-- 2. VÉRIFICATION (lecture seule) : à regarder après l'exécution.
--    Attendu : fonction_creee = true. Les deux nombres disent combien de photos
--    la page Admin › Photos pourra montrer (ils peuvent valoir 0).
-- ------------------------------------------------------------------------------
SELECT
    to_regprocedure('public.admin_list_recent_photos(integer, timestamp with time zone)') IS NOT NULL AS fonction_creee,
    (SELECT count(*) FROM public.profile_photos WHERE status = 'ready')                               AS photos_galerie,
    (SELECT count(*) FROM public.profiles
      WHERE avatar_url LIKE '%/storage/v1/object/public/avatars/%')                                    AS photos_profil_importees;
