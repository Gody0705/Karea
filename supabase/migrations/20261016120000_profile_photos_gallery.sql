-- ==============================================================================
-- KAREA - GALERIE DE PHOTOS DE PROFIL (HOMMES & FEMMES)
-- Migration : 20261016120000_profile_photos_gallery.sql
--
--  * 1 photo principale  -> profiles.avatar_url + bucket existant `avatars` (inchangé)
--  * 15 photos de galerie -> table public.profile_photos + bucket privé `profile-photos`
--
-- Principes de sécurité :
--  - Bucket PRIVÉ : seuls les utilisateurs connectés peuvent lire (URLs signées).
--  - Toute écriture passe par des RPC SECURITY DEFINER qui vérifient auth.uid().
--  - Un fichier ne peut être envoyé dans Storage QUE sur un chemin réservé
--    au préalable par le serveur (create_profile_photo_slot / begin_replace...).
--  - La limite de 15 photos est contrôlée en base par un trigger sérialisé
--    (verrou consultatif par utilisateur) => insensible aux envois simultanés.
--  - Limite de débit anti-abus (40 envois / heure / utilisateur).
--  - Les fichiers « vivants » ne peuvent pas être supprimés directement ;
--    les fichiers obsolètes passent par une file de nettoyage auto-réparatrice.
--
-- Script idempotent : peut être ré-exécuté sans risque dans le SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. BUCKETS STORAGE
-- ------------------------------------------------------------------------------
-- 1.1 Nouveau bucket privé pour la galerie (5 Mo max, images uniquement, aucune vidéo)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'profile-photos',
    'profile-photos',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 1.2 Bucket existant `avatars` (photo principale) : on conserve son caractère public
--     et ses politiques, on ajoute seulement les garde-fous taille / type.
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'avatars';

-- ------------------------------------------------------------------------------
-- 2. TABLE DES PHOTOS DE GALERIE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_photos (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    storage_path         TEXT NOT NULL UNIQUE,   -- image grand format (≤ 1600 px)
    thumb_path           TEXT NOT NULL UNIQUE,   -- miniature optimisée pour la grille
    width                INTEGER CHECK (width IS NULL OR width BETWEEN 1 AND 10000),
    height               INTEGER CHECK (height IS NULL OR height BETWEEN 1 AND 10000),
    position             INTEGER NOT NULL DEFAULT 0, -- ordre d'affichage (DESC = plus récent d'abord)
    status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready')),
    pending_storage_path TEXT,                   -- remplacement en cours
    pending_thumb_path   TEXT,
    pending_since        TIMESTAMPTZ,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_photos_user_order
    ON public.profile_photos (user_id, status, position DESC, created_at DESC);

ALTER TABLE public.profile_photos ENABLE ROW LEVEL SECURITY;

-- Lecture : tout utilisateur connecté voit les photos publiées ; le propriétaire voit aussi
-- ses envois en cours. AUCUNE politique INSERT/UPDATE/DELETE : écriture via RPC uniquement.
DROP POLICY IF EXISTS "Photos de galerie visibles par les utilisateurs connectés" ON public.profile_photos;
CREATE POLICY "Photos de galerie visibles par les utilisateurs connectés"
ON public.profile_photos FOR SELECT TO authenticated
USING (status = 'ready' OR user_id = auth.uid());

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profile_photos FROM anon, authenticated;
REVOKE ALL ON public.profile_photos FROM anon;
GRANT SELECT ON public.profile_photos TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. FILE DE NETTOYAGE STORAGE (ANTI-FICHIERS ORPHELINS)
-- ------------------------------------------------------------------------------
-- Supabase interdit la suppression SQL directe dans storage.objects : les fichiers
-- obsolètes sont donc mis en file ici, puis supprimés via l'API Storage par le
-- propriétaire (automatiquement par l'application, avec reprise en cas d'échec).
CREATE TABLE IF NOT EXISTS public.profile_photo_storage_cleanup (
    id          BIGSERIAL PRIMARY KEY,
    user_id     UUID NOT NULL,
    object_path TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_cleanup_path UNIQUE (object_path)
);
CREATE INDEX IF NOT EXISTS idx_photo_cleanup_user ON public.profile_photo_storage_cleanup (user_id);
ALTER TABLE public.profile_photo_storage_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_photo_storage_cleanup FROM anon, authenticated;

-- Journal d'envois pour la limite de débit anti-abus
CREATE TABLE IF NOT EXISTS public.profile_photo_upload_events (
    id         BIGSERIAL PRIMARY KEY,
    user_id    UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_photo_upload_events_user ON public.profile_photo_upload_events (user_id, created_at DESC);
ALTER TABLE public.profile_photo_upload_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_photo_upload_events FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. FONCTIONS INTERNES
-- ------------------------------------------------------------------------------
-- 4.1 Mise en file d'un chemin à supprimer
CREATE OR REPLACE FUNCTION public._enqueue_profile_photo_cleanup(p_user_id UUID, p_path TEXT)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF p_path IS NULL OR p_path = '' THEN
        RETURN;
    END IF;
    INSERT INTO public.profile_photo_storage_cleanup (user_id, object_path)
    VALUES (p_user_id, p_path)
    ON CONFLICT (object_path) DO NOTHING;
END;
$$;

-- 4.2 Vérifie qu'un objet a bien été envoyé et respecte les contraintes (type + taille)
CREATE OR REPLACE FUNCTION public._profile_photo_object_ok(p_path TEXT)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, storage
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM storage.objects o
        WHERE o.bucket_id = 'profile-photos'
          AND o.name = p_path
          AND COALESCE(o.metadata->>'mimetype', '') IN ('image/jpeg', 'image/png', 'image/webp')
          AND COALESCE((o.metadata->>'size')::BIGINT, 0) BETWEEN 1 AND 5242880
    );
$$;

-- 4.3 Limite de débit : 40 réservations d'envoi par heure et par utilisateur
CREATE OR REPLACE FUNCTION public._check_profile_photo_rate_limit(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_recent INTEGER;
BEGIN
    DELETE FROM public.profile_photo_upload_events
    WHERE user_id = p_user_id AND created_at < NOW() - INTERVAL '1 day';

    SELECT COUNT(*) INTO v_recent
    FROM public.profile_photo_upload_events
    WHERE user_id = p_user_id AND created_at > NOW() - INTERVAL '1 hour';

    IF v_recent >= 40 THEN
        RAISE EXCEPTION 'PHOTO_RATE_LIMIT' USING ERRCODE = 'P0001',
            HINT = 'Trop d''envois de photos en peu de temps. Réessayez plus tard.';
    END IF;

    INSERT INTO public.profile_photo_upload_events (user_id) VALUES (p_user_id);
END;
$$;

-- 4.4 Nettoyage des envois abandonnés (réservations > 30 min jamais finalisées)
CREATE OR REPLACE FUNCTION public._cleanup_stale_profile_photo_uploads(p_user_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    r RECORD;
BEGIN
    -- Nouvelles photos jamais finalisées : suppression de la ligne (le trigger met les fichiers en file)
    DELETE FROM public.profile_photos
    WHERE user_id = p_user_id
      AND status = 'pending'
      AND created_at < NOW() - INTERVAL '30 minutes';

    -- Remplacements abandonnés : on garde la photo actuelle, on jette les fichiers en attente
    FOR r IN
        SELECT id, pending_storage_path, pending_thumb_path
        FROM public.profile_photos
        WHERE user_id = p_user_id
          AND pending_since IS NOT NULL
          AND pending_since < NOW() - INTERVAL '30 minutes'
    LOOP
        PERFORM public._enqueue_profile_photo_cleanup(p_user_id, r.pending_storage_path);
        PERFORM public._enqueue_profile_photo_cleanup(p_user_id, r.pending_thumb_path);
        UPDATE public.profile_photos
        SET pending_storage_path = NULL, pending_thumb_path = NULL, pending_since = NULL
        WHERE id = r.id;
    END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public._enqueue_profile_photo_cleanup(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._profile_photo_object_ok(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._check_profile_photo_rate_limit(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._cleanup_stale_profile_photo_uploads(UUID) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. TRIGGERS
-- ------------------------------------------------------------------------------
-- 5.1 Limite stricte de 15 photos de galerie (la photo principale n'est PAS comptée).
--     Le verrou consultatif transactionnel sérialise les insertions d'un même utilisateur :
--     deux envois simultanés ne peuvent pas dépasser la limite.
CREATE OR REPLACE FUNCTION public.enforce_profile_photo_limit()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('profile_photos:' || NEW.user_id::TEXT, 0));

    SELECT COUNT(*) INTO v_count
    FROM public.profile_photos
    WHERE user_id = NEW.user_id;

    IF v_count >= 15 THEN
        RAISE EXCEPTION 'PHOTO_LIMIT_REACHED' USING ERRCODE = 'P0001',
            HINT = 'Limite de 15 photos atteinte. Supprimez une photo pour en ajouter une nouvelle.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_photo_limit ON public.profile_photos;
CREATE TRIGGER trg_enforce_profile_photo_limit
BEFORE INSERT ON public.profile_photos
FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_photo_limit();

-- 5.2 Toute suppression de ligne (manuelle, abandon, suppression de compte) met les fichiers en file
CREATE OR REPLACE FUNCTION public.enqueue_deleted_profile_photo_files()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    PERFORM public._enqueue_profile_photo_cleanup(OLD.user_id, OLD.storage_path);
    PERFORM public._enqueue_profile_photo_cleanup(OLD.user_id, OLD.thumb_path);
    PERFORM public._enqueue_profile_photo_cleanup(OLD.user_id, OLD.pending_storage_path);
    PERFORM public._enqueue_profile_photo_cleanup(OLD.user_id, OLD.pending_thumb_path);
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_enqueue_deleted_profile_photo_files ON public.profile_photos;
CREATE TRIGGER trg_enqueue_deleted_profile_photo_files
AFTER DELETE ON public.profile_photos
FOR EACH ROW EXECUTE FUNCTION public.enqueue_deleted_profile_photo_files();

-- ------------------------------------------------------------------------------
-- 6. HELPERS POUR LES POLITIQUES STORAGE
-- ------------------------------------------------------------------------------
-- 6.1 L'utilisateur courant peut-il ENVOYER ce fichier ?
--     Uniquement sur un chemin réservé par le serveur, dans son propre dossier,
--     et pendant une fenêtre de 30 minutes.
CREATE OR REPLACE FUNCTION public.can_upload_profile_photo_object(p_name TEXT)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT auth.uid() IS NOT NULL
       AND split_part(p_name, '/', 1) = auth.uid()::TEXT
       AND EXISTS (
            SELECT 1
            FROM public.profile_photos pp
            WHERE pp.user_id = auth.uid()
              AND (
                    (pp.status = 'pending'
                     AND pp.created_at > NOW() - INTERVAL '30 minutes'
                     AND p_name IN (pp.storage_path, pp.thumb_path))
                 OR (pp.pending_since IS NOT NULL
                     AND pp.pending_since > NOW() - INTERVAL '30 minutes'
                     AND p_name IN (pp.pending_storage_path, pp.pending_thumb_path))
              )
       );
$$;

-- 6.2 Ce fichier est-il actuellement utilisé par une photo publiée ?
CREATE OR REPLACE FUNCTION public.is_live_profile_photo_object(p_name TEXT)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profile_photos pp
        WHERE pp.status = 'ready'
          AND p_name IN (pp.storage_path, pp.thumb_path)
    );
$$;

REVOKE ALL ON FUNCTION public.can_upload_profile_photo_object(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_live_profile_photo_object(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_upload_profile_photo_object(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_live_profile_photo_object(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. POLITIQUES STORAGE DU BUCKET `profile-photos`
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Galerie : lecture par les utilisateurs connectés" ON storage.objects;
CREATE POLICY "Galerie : lecture par les utilisateurs connectés"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'profile-photos');

DROP POLICY IF EXISTS "Galerie : envoi sur un emplacement réservé" ON storage.objects;
CREATE POLICY "Galerie : envoi sur un emplacement réservé"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'profile-photos'
    AND public.can_upload_profile_photo_object(name)
);

-- Aucune politique UPDATE : les fichiers sont immuables (chemins versionnés).
DROP POLICY IF EXISTS "Galerie : modification interdite" ON storage.objects;

DROP POLICY IF EXISTS "Galerie : suppression des fichiers obsolètes du propriétaire" ON storage.objects;
CREATE POLICY "Galerie : suppression des fichiers obsolètes du propriétaire"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'profile-photos'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
    AND NOT public.is_live_profile_photo_object(name)
);

-- ------------------------------------------------------------------------------
-- 8. RPC PUBLIQUES (APPELÉES PAR L'APPLICATION)
-- ------------------------------------------------------------------------------
-- 8.1 Réserver un emplacement pour une nouvelle photo
CREATE OR REPLACE FUNCTION public.create_profile_photo_slot(p_ext TEXT DEFAULT 'webp')
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_id      UUID := gen_random_uuid();
    v_version TEXT := (floor(extract(epoch FROM clock_timestamp()) * 1000))::BIGINT::TEXT;
    v_full    TEXT;
    v_thumb   TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;
    IF p_ext NOT IN ('webp', 'jpg', 'png') THEN
        RAISE EXCEPTION 'INVALID_FILE_TYPE' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public._cleanup_stale_profile_photo_uploads(v_uid);
    PERFORM public._check_profile_photo_rate_limit(v_uid);

    v_full  := v_uid::TEXT || '/' || v_id::TEXT || '/' || v_version || '-full.' || p_ext;
    v_thumb := v_uid::TEXT || '/' || v_id::TEXT || '/' || v_version || '-thumb.' || p_ext;

    -- Le trigger trg_enforce_profile_photo_limit refuse au-delà de 15
    INSERT INTO public.profile_photos (id, user_id, storage_path, thumb_path, status)
    VALUES (v_id, v_uid, v_full, v_thumb, 'pending');

    RETURN json_build_object('id', v_id, 'storage_path', v_full, 'thumb_path', v_thumb);
END;
$$;

-- 8.2 Finaliser une nouvelle photo après envoi des deux fichiers
CREATE OR REPLACE FUNCTION public.finalize_profile_photo(
    p_photo_id UUID,
    p_width    INTEGER DEFAULT NULL,
    p_height   INTEGER DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_photo public.profile_photos%ROWTYPE;
    v_pos   INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_photo FROM public.profile_photos
    WHERE id = p_photo_id AND user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PHOTO_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_photo.status = 'ready' THEN
        RETURN row_to_json(v_photo);
    END IF;
    IF NOT public._profile_photo_object_ok(v_photo.storage_path)
       OR NOT public._profile_photo_object_ok(v_photo.thumb_path) THEN
        RAISE EXCEPTION 'UPLOAD_INCOMPLETE' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(MAX(position), 0) + 1 INTO v_pos
    FROM public.profile_photos
    WHERE user_id = v_uid AND status = 'ready';

    UPDATE public.profile_photos
    SET status = 'ready',
        position = v_pos,
        width = p_width,
        height = p_height,
        updated_at = NOW()
    WHERE id = p_photo_id
    RETURNING * INTO v_photo;

    RETURN row_to_json(v_photo);
END;
$$;

-- 8.3 Démarrer le remplacement d'une photo existante (réserve de nouveaux chemins)
CREATE OR REPLACE FUNCTION public.begin_replace_profile_photo(p_photo_id UUID, p_ext TEXT DEFAULT 'webp')
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_photo   public.profile_photos%ROWTYPE;
    v_version TEXT := (floor(extract(epoch FROM clock_timestamp()) * 1000))::BIGINT::TEXT;
    v_full    TEXT;
    v_thumb   TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;
    IF p_ext NOT IN ('webp', 'jpg', 'png') THEN
        RAISE EXCEPTION 'INVALID_FILE_TYPE' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_photo FROM public.profile_photos
    WHERE id = p_photo_id AND user_id = v_uid AND status = 'ready'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PHOTO_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    PERFORM public._check_profile_photo_rate_limit(v_uid);

    -- Un remplacement précédent non terminé : ses fichiers partent en nettoyage
    PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_photo.pending_storage_path);
    PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_photo.pending_thumb_path);

    v_full  := v_uid::TEXT || '/' || v_photo.id::TEXT || '/' || v_version || '-full.' || p_ext;
    v_thumb := v_uid::TEXT || '/' || v_photo.id::TEXT || '/' || v_version || '-thumb.' || p_ext;

    UPDATE public.profile_photos
    SET pending_storage_path = v_full,
        pending_thumb_path = v_thumb,
        pending_since = NOW()
    WHERE id = v_photo.id;

    RETURN json_build_object('id', v_photo.id, 'storage_path', v_full, 'thumb_path', v_thumb);
END;
$$;

-- 8.4 Finaliser le remplacement : bascule atomique, anciens fichiers mis en file
CREATE OR REPLACE FUNCTION public.finalize_replace_profile_photo(
    p_photo_id UUID,
    p_width    INTEGER DEFAULT NULL,
    p_height   INTEGER DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid       UUID := auth.uid();
    v_photo     public.profile_photos%ROWTYPE;
    v_old_full  TEXT;
    v_old_thumb TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_photo FROM public.profile_photos
    WHERE id = p_photo_id AND user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND OR v_photo.pending_storage_path IS NULL OR v_photo.pending_thumb_path IS NULL THEN
        RAISE EXCEPTION 'PHOTO_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF NOT public._profile_photo_object_ok(v_photo.pending_storage_path)
       OR NOT public._profile_photo_object_ok(v_photo.pending_thumb_path) THEN
        RAISE EXCEPTION 'UPLOAD_INCOMPLETE' USING ERRCODE = 'P0001';
    END IF;

    v_old_full  := v_photo.storage_path;
    v_old_thumb := v_photo.thumb_path;

    UPDATE public.profile_photos
    SET storage_path = v_photo.pending_storage_path,
        thumb_path = v_photo.pending_thumb_path,
        pending_storage_path = NULL,
        pending_thumb_path = NULL,
        pending_since = NULL,
        width = p_width,
        height = p_height,
        updated_at = NOW()
    WHERE id = v_photo.id
    RETURNING * INTO v_photo;

    PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_old_full);
    PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_old_thumb);

    RETURN json_build_object('photo', row_to_json(v_photo), 'old_paths', json_build_array(v_old_full, v_old_thumb));
END;
$$;

-- 8.5 Annuler un envoi (nouvelle photo ou remplacement) après une erreur côté client
CREATE OR REPLACE FUNCTION public.cancel_profile_photo_upload(p_photo_id UUID)
RETURNS TEXT[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_photo public.profile_photos%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_photo FROM public.profile_photos
    WHERE id = p_photo_id AND user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN ARRAY[]::TEXT[];
    END IF;

    IF v_photo.status = 'pending' THEN
        DELETE FROM public.profile_photos WHERE id = v_photo.id; -- trigger => file de nettoyage
        RETURN ARRAY[v_photo.storage_path, v_photo.thumb_path];
    END IF;

    IF v_photo.pending_storage_path IS NOT NULL OR v_photo.pending_thumb_path IS NOT NULL THEN
        PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_photo.pending_storage_path);
        PERFORM public._enqueue_profile_photo_cleanup(v_uid, v_photo.pending_thumb_path);
        UPDATE public.profile_photos
        SET pending_storage_path = NULL, pending_thumb_path = NULL, pending_since = NULL
        WHERE id = v_photo.id;
        RETURN array_remove(ARRAY[v_photo.pending_storage_path, v_photo.pending_thumb_path], NULL);
    END IF;

    RETURN ARRAY[]::TEXT[];
END;
$$;

-- 8.6 Supprimer une photo (propriétaire uniquement)
CREATE OR REPLACE FUNCTION public.delete_profile_photo(p_photo_id UUID)
RETURNS TEXT[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_photo public.profile_photos%ROWTYPE;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;

    DELETE FROM public.profile_photos
    WHERE id = p_photo_id AND user_id = v_uid
    RETURNING * INTO v_photo;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PHOTO_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    RETURN array_remove(
        ARRAY[v_photo.storage_path, v_photo.thumb_path, v_photo.pending_storage_path, v_photo.pending_thumb_path],
        NULL
    );
END;
$$;

-- 8.7 File de nettoyage du propriétaire : purge les entrées déjà supprimées du Storage,
--     nettoie les envois abandonnés, et renvoie les chemins restant à supprimer.
CREATE OR REPLACE FUNCTION public.get_profile_photo_cleanup_paths()
RETURNS TEXT[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_paths TEXT[];
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '28000';
    END IF;

    PERFORM public._cleanup_stale_profile_photo_uploads(v_uid);

    DELETE FROM public.profile_photo_storage_cleanup c
    WHERE c.user_id = v_uid
      AND NOT EXISTS (
          SELECT 1 FROM storage.objects o
          WHERE o.bucket_id = 'profile-photos' AND o.name = c.object_path
      );

    -- Sécurité : ne jamais renvoyer un chemin encore utilisé par une photo publiée
    DELETE FROM public.profile_photo_storage_cleanup c
    WHERE c.user_id = v_uid
      AND public.is_live_profile_photo_object(c.object_path);

    SELECT COALESCE(array_agg(object_path ORDER BY id), ARRAY[]::TEXT[]) INTO v_paths
    FROM (
        SELECT id, object_path FROM public.profile_photo_storage_cleanup
        WHERE user_id = v_uid
        ORDER BY id
        LIMIT 100
    ) q;

    RETURN v_paths;
END;
$$;

-- Droits d'exécution : utilisateurs connectés uniquement
REVOKE ALL ON FUNCTION public.create_profile_photo_slot(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_profile_photo(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.begin_replace_profile_photo(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.finalize_replace_profile_photo(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_profile_photo_upload(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_profile_photo(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_profile_photo_cleanup_paths() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_profile_photo_slot(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_profile_photo(UUID, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.begin_replace_profile_photo(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_replace_profile_photo(UUID, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_profile_photo_upload(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_profile_photo(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_profile_photo_cleanup_paths() TO authenticated;

-- ------------------------------------------------------------------------------
-- 9. VÉRIFICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'profile-photos' AND public = false) THEN
        RAISE EXCEPTION 'ERREUR : le bucket profile-photos n''a pas été créé correctement.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_enforce_profile_photo_limit') THEN
        RAISE EXCEPTION 'ERREUR : le trigger de limite de 15 photos est absent.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : galerie de photos Karea installée (bucket privé, limite 15, RLS actives).';
END $$;
