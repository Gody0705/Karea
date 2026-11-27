-- ==============================================================================
-- KAREA - PHOTOS DE PROFIL PUBLIQUES + CHOIX DE LA PHOTO DE PROFIL
-- Migration : 20261126150000_public_profile_photos.sql
--
--  * Le bucket `profile-photos` devient lisible publiquement : URLs stables, affichage
--    immédiat après l'envoi et cache navigateur (au lieu d'URLs signées renouvelées à
--    chaque chargement). L'ÉCRITURE ne change pas : envoi uniquement sur un emplacement
--    réservé par le serveur, suppression contrôlée, limite de 15 photos.
--  * Le selfie de vérification reste dans le bucket PRIVÉ `verification-selfies`.
--  * La photo de profil est l'une des photos de la galerie : `profiles.avatar_url` contient
--    l'URL publique de sa version grand format. L'application la choisit (la première photo
--    ajoutée par défaut, puis « Définir comme photo de profil »), la base la garde cohérente :
--      - photo de profil remplacée -> avatar_url suit le nouveau fichier ;
--      - photo de profil supprimée -> la plus ancienne photo restante prend le relais (sinon NULL).
--
-- ⚠ Après cette migration, ne ré-exécutez plus 20261016120000_profile_photos_gallery.sql :
--   elle repasserait le bucket `profile-photos` en privé.
--
-- Script idempotent : peut être ré-exécuté sans risque dans le SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. BUCKETS
-- ------------------------------------------------------------------------------
UPDATE storage.buckets SET public = true WHERE id = 'profile-photos';

-- Le selfie de vérification n'est jamais public (sans effet si ce bucket n'existe pas encore)
UPDATE storage.buckets SET public = false WHERE id = 'verification-selfies';

-- ------------------------------------------------------------------------------
-- 2. FONCTIONS UTILITAIRES
-- ------------------------------------------------------------------------------
-- 2.1 L'URL de la photo de profil désigne-t-elle ce fichier du bucket `profile-photos` ?
CREATE OR REPLACE FUNCTION public._avatar_url_matches_photo(p_avatar_url TEXT, p_path TEXT)
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
    SELECT p_avatar_url IS NOT NULL
       AND COALESCE(p_path, '') <> ''
       AND right(split_part(p_avatar_url, '?', 1), length('/profile-photos/' || p_path)) = '/profile-photos/' || p_path;
$$;

-- 2.2 Même URL publique, pointant vers un autre fichier du bucket
CREATE OR REPLACE FUNCTION public._avatar_url_with_path(p_avatar_url TEXT, p_old_path TEXT, p_new_path TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
    SELECT left(split_part(p_avatar_url, '?', 1), length(split_part(p_avatar_url, '?', 1)) - length(p_old_path))
           || p_new_path;
$$;

-- ------------------------------------------------------------------------------
-- 3. COHÉRENCE DE LA PHOTO DE PROFIL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_avatar_on_profile_photo_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_next_path TEXT;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Remplacement : la photo de profil suit le nouveau fichier
        IF NEW.storage_path IS DISTINCT FROM OLD.storage_path THEN
            UPDATE public.profiles
            SET avatar_url = public._avatar_url_with_path(avatar_url, OLD.storage_path, NEW.storage_path),
                updated_at = NOW()
            WHERE id = NEW.user_id
              AND public._avatar_url_matches_photo(avatar_url, OLD.storage_path);
        END IF;
        RETURN NEW;
    END IF;

    -- Suppression de la photo de profil : la plus ancienne photo publiée restante la remplace
    SELECT pp.storage_path INTO v_next_path
    FROM public.profile_photos pp
    WHERE pp.user_id = OLD.user_id
      AND pp.status = 'ready'
      AND pp.id <> OLD.id
    ORDER BY pp.position ASC, pp.created_at ASC
    LIMIT 1;

    UPDATE public.profiles
    SET avatar_url = CASE
            WHEN v_next_path IS NULL THEN NULL
            ELSE public._avatar_url_with_path(avatar_url, OLD.storage_path, v_next_path)
        END,
        updated_at = NOW()
    WHERE id = OLD.user_id
      AND public._avatar_url_matches_photo(avatar_url, OLD.storage_path);

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_avatar_on_profile_photo_update ON public.profile_photos;
CREATE TRIGGER trg_sync_avatar_on_profile_photo_update
AFTER UPDATE OF storage_path ON public.profile_photos
FOR EACH ROW EXECUTE FUNCTION public.sync_avatar_on_profile_photo_change();

DROP TRIGGER IF EXISTS trg_sync_avatar_on_profile_photo_delete ON public.profile_photos;
CREATE TRIGGER trg_sync_avatar_on_profile_photo_delete
AFTER DELETE ON public.profile_photos
FOR EACH ROW EXECUTE FUNCTION public.sync_avatar_on_profile_photo_change();

REVOKE ALL ON FUNCTION public.sync_avatar_on_profile_photo_change() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. VÉRIFICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'profile-photos' AND public = true) THEN
        RAISE EXCEPTION 'ERREUR : le bucket profile-photos n''est pas public (appliquez d''abord 20261016120000_profile_photos_gallery.sql).';
    END IF;
    IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'verification-selfies' AND public = true) THEN
        RAISE EXCEPTION 'ERREUR : le bucket des selfies de vérification doit rester privé.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sync_avatar_on_profile_photo_delete')
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sync_avatar_on_profile_photo_update') THEN
        RAISE EXCEPTION 'ERREUR : les triggers de photo de profil sont absents.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : photos de profil publiques, selfies privés, photo de profil synchronisée.';
END $$;
