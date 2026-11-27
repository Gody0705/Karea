-- ==============================================================================
-- KAREA - PHOTO DE PROFIL (bucket `avatars`) + CENTRES D'INTÉRÊT
-- Migration : 20261127120000_profile_avatar_and_interests.sql
-- À appliquer APRÈS 20261126120000 et 20261126150000.
--
--  * Une seule photo de profil par compte : `profiles.avatar_url` contient l'URL publique
--      - soit d'une photo importée et recadrée, rangée dans `avatars/<id du compte>/…` ;
--      - soit d'une photo publiée de SA galerie (`profile-photos/<chemin>`).
--    Toute autre valeur envoyée par l'application (URL externe, photo d'un autre compte…)
--    est refusée par un trigger. Les fonctions serveur (triggers, RPC) ne sont pas bridées.
--  * Bucket `avatars` : lecture publique par URL (affichage partout sans session), mais
--    plus de listing global ; chacun n'écrit, ne modifie et ne supprime que son dossier.
--  * Nouvelle colonne `profiles.interests` : 8 centres d'intérêt maximum, parmi une liste fixe
--    (les libellés sont traduits dans l'application).
--
-- Script idempotent : peut être ré-exécuté sans risque dans le SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. BUCKET `avatars`
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Anciennes politiques (schema.sql) : la lecture ouverte à tous permettait de lister
-- tous les fichiers du bucket. L'URL publique n'a pas besoin de politique de lecture.
DROP POLICY IF EXISTS "Photos de profil publiques en lecture" ON storage.objects;
DROP POLICY IF EXISTS "Chaque utilisateur peut uploader sa propre photo" ON storage.objects;
DROP POLICY IF EXISTS "Chaque utilisateur peut modifier sa propre photo" ON storage.objects;
DROP POLICY IF EXISTS "Chaque utilisateur peut supprimer sa propre photo" ON storage.objects;

-- Lecture via l'API : uniquement son propre dossier (nécessaire pour remplacer / supprimer)
DROP POLICY IF EXISTS "Avatars : lecture de son dossier" ON storage.objects;
CREATE POLICY "Avatars : lecture de son dossier"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
);

-- Envoi : un fichier image directement dans `avatars/<id du compte>/`
DROP POLICY IF EXISTS "Avatars : envoi dans son dossier" ON storage.objects;
CREATE POLICY "Avatars : envoi dans son dossier"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(name) ~ '\.(jpe?g|png|webp)$'
);

DROP POLICY IF EXISTS "Avatars : modification de son dossier" ON storage.objects;
CREATE POLICY "Avatars : modification de son dossier"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
)
WITH CHECK (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND lower(name) ~ '\.(jpe?g|png|webp)$'
);

DROP POLICY IF EXISTS "Avatars : suppression dans son dossier" ON storage.objects;
CREATE POLICY "Avatars : suppression dans son dossier"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
);

-- ------------------------------------------------------------------------------
-- 2. PHOTO DE PROFIL : UNIQUEMENT UNE PHOTO DU COMPTE LUI-MÊME
-- ------------------------------------------------------------------------------
-- SECURITY INVOKER (par défaut) : `current_user` vaut `authenticated` pour une requête
-- de l'application, et le propriétaire de la fonction pour les triggers / RPC du serveur.
CREATE OR REPLACE FUNCTION public.validate_profile_avatar_url()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_url  TEXT;
    v_path TEXT;
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN
        RETURN NEW;
    END IF;
    IF NEW.avatar_url IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.avatar_url IS NOT DISTINCT FROM OLD.avatar_url THEN
        RETURN NEW;
    END IF;

    v_url := split_part(NEW.avatar_url, '?', 1);

    -- Stockage Supabase du projet (ou instance locale de développement)
    IF v_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/'
       AND v_url !~ '^http://(127\.0\.0\.1|localhost)(:[0-9]+)?/storage/v1/object/public/' THEN
        RAISE EXCEPTION 'INVALID_AVATAR_URL' USING ERRCODE = '22023';
    END IF;

    v_path := regexp_replace(v_url, '^.*/storage/v1/object/public/', '');

    -- Photo importée : directement dans son propre dossier du bucket `avatars`
    IF v_path ~ ('^avatars/' || NEW.id::TEXT || '/[^/]+\.(jpe?g|png|webp)$') THEN
        RETURN NEW;
    END IF;

    -- Photo de sa galerie, publiée
    IF v_path LIKE 'profile-photos/%' AND EXISTS (
        SELECT 1 FROM public.profile_photos pp
        WHERE pp.user_id = NEW.id
          AND pp.status = 'ready'
          AND pp.storage_path = substr(v_path, length('profile-photos/') + 1)
    ) THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'INVALID_AVATAR_URL' USING ERRCODE = '22023';
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_profile_avatar_url ON public.profiles;
CREATE TRIGGER trg_validate_profile_avatar_url
BEFORE INSERT OR UPDATE OF avatar_url ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.validate_profile_avatar_url();

REVOKE ALL ON FUNCTION public.validate_profile_avatar_url() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. CENTRES D'INTÉRÊT
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_interests_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_interests_check CHECK (
    cardinality(interests) <= 8
    AND interests <@ ARRAY[
        'music', 'dance', 'travel', 'cooking', 'sport', 'football', 'fitness', 'movies',
        'series', 'reading', 'fashion', 'beauty', 'art', 'photography', 'nature', 'gaming',
        'tech', 'business', 'spirituality', 'family'
    ]::TEXT[]
);

-- ------------------------------------------------------------------------------
-- 4. VÉRIFICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'avatars' AND public = true) THEN
        RAISE EXCEPTION 'ERREUR : le bucket avatars doit être public en lecture.';
    END IF;
    IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'verification-selfies' AND public = true) THEN
        RAISE EXCEPTION 'ERREUR : le bucket des selfies de vérification doit rester privé.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_validate_profile_avatar_url') THEN
        RAISE EXCEPTION 'ERREUR : le trigger de contrôle de la photo de profil est absent.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'interests'
    ) THEN
        RAISE EXCEPTION 'ERREUR : la colonne profiles.interests est absente.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : photo de profil contrôlée, bucket avatars sécurisé, centres d''intérêt ajoutés.';
END $$;
