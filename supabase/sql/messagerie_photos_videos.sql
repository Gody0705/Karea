-- ==============================================================================
-- KAREA - MESSAGERIE : PHOTOS ET VIDÉOS DANS LES CONVERSATIONS
-- Fichier : supabase/sql/messagerie_photos_videos.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois, APRÈS
-- messagerie_filtre_coordonnees.sql (déjà exécuté le 2026-12-21).
--
-- Ce que fait ce script :
--  1. Six colonnes dans messages pour une photo ou une vidéo : chemin du fichier, poids, format,
--     durée (vidéo), largeur et hauteur. Deux nouveaux types de message : 'image' et 'video'.
--  2. Réglages dans app_config (modifiables sans toucher au code) :
--       - photos et vidéos activées ;
--       - photo : 5 Mo au plus (l'appli la compresse avant l'envoi) ;
--       - vidéo : 10 Mo et 15 secondes au plus ;
--       - 30 photos ou vidéos au plus par personne et par 24 heures ;
--       - 800 Mo au plus pour TOUS les fichiers de Karea (le stockage gratuit est de 1 Go) :
--         au-delà, l'envoi de photos et de vidéos est refusé (le reste de l'appli continue) ;
--       - un fichier envoyé mais jamais rattaché à un message est effacé après 24 heures.
--  3. Un espace de fichiers privé « message-media » (aucun lien public). Seules les deux personnes
--     de la conversation (et l'équipe Karea pour un signalement) peuvent lire un fichier.
--     Personne ne peut modifier ou effacer un fichier depuis l'appli. Même règle d'envoi que le
--     texte : la femme toujours, l'homme seulement après déblocage de la discussion.
--  4. Chaque photo ou vidéo est vérifiée AVANT d'être enregistrée comme message : le fichier
--     existe, il appartient à cette conversation et à cette personne, le format, le poids et la
--     durée respectent les réglages. Le texte du message devient « 📷 » ou « 🎥 ».
--  5. Règle des membres (remplace celle de l'étape 1) : un membre écrit du texte, une photo ou une
--     vidéo, et seulement dans SES conversations, à l'autre personne de la conversation.
--  6. Notification « … t'a envoyé une photo / une vidéo » (même règle que les messages).
--  7. Nettoyage : quand un message est effacé (effacement de nuit après N jours, compte supprimé),
--     son fichier est mis dans une file ; le site Vercel (/api/messages/media-cleanup) l'efface
--     du stockage. Les fichiers jamais envoyés sont effacés après 24 heures.
--     Les conversations signalées restent gardées, avec leurs photos et vidéos.
--  8. Admin › Signalements : l'équipe voit les photos et vidéos de la conversation signalée.
--
-- Aucune fonction de facturation, de prix, de cadeau, de token ou de retrait n'est modifiée :
-- une photo ou une vidéo est gratuite, comme un message texte.
-- Pour couper les photos et vidéos en urgence : app_config « message_media_enabled » = false.
-- Si tu ré-exécutes un jour messagerie_filtre_coordonnees.sql, ré-exécute ensuite ce script.
-- Script ré-exécutable.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_bad TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('public', 'messages', 'id'), ('public', 'messages', 'conversation_id'), ('public', 'messages', 'sender_id'),
        ('public', 'messages', 'receiver_id'), ('public', 'messages', 'content'), ('public', 'messages', 'message_type'),
        ('public', 'messages', 'gift_id'), ('public', 'messages', 'created_at'),
        ('public', 'messages', 'call_log_session_id'), ('public', 'messages', 'call_duration_seconds'),
        ('public', 'conversations', 'man_id'), ('public', 'conversations', 'woman_id'),
        ('public', 'conversations', 'is_unlocked_by_man'),
        ('public', 'reports', 'conversation_id'),
        ('public', 'app_config', 'key'), ('public', 'app_config', 'value'), ('public', 'app_config', 'description'),
        ('storage', 'objects', 'bucket_id'), ('storage', 'objects', 'name'), ('storage', 'objects', 'metadata'),
        ('storage', 'objects', 'created_at'),
        ('storage', 'buckets', 'id'), ('storage', 'buckets', 'public'), ('storage', 'buckets', 'file_size_limit'),
        ('storage', 'buckets', 'allowed_mime_types')
    ) AS t(sch, tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = t.sch AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY[
        'public.is_admin()', 'public.is_account_restricted(uuid)', 'public._cf_setting_int(text,integer,integer,integer)',
        'public._messages_contact_guard()', 'public._push_on_message()',
        'public._push_enqueue(uuid,text,jsonb,text,text,interval)',
        'net.http_post(text,jsonb,jsonb,jsonb,integer)'
    ]) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Exécute d''abord messagerie_filtre_coordonnees.sql et notifications_push.sql. Rien n''a été modifié.', v_missing;
    END IF;

    -- Une règle de la table messages qui limiterait les types de message empêcherait 'image' et 'video'
    SELECT string_agg(pg_get_constraintdef(c.oid), ' ; ') INTO v_bad
    FROM pg_constraint c
    WHERE c.conrelid = 'public.messages'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%message_type%'
      AND pg_get_constraintdef(c.oid) NOT ILIKE '%''image''%';
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : la table messages limite les types de message (%). Rien n''a été modifié.', v_bad;
    END IF;

    -- Le compte qui exécute ce script doit pouvoir lire les fichiers et créer l'espace de fichiers
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolbypassrls OR rolsuper)) THEN
        RAISE EXCEPTION 'Arrêt : le compte « % » ne peut pas passer outre les règles d''accès (BYPASSRLS). Exécute ce script dans le SQL Editor de Supabase. Rien n''a été modifié.', current_user;
    END IF;
    IF NOT has_table_privilege(current_user, 'storage.objects', 'SELECT')
       OR NOT has_table_privilege(current_user, 'storage.buckets', 'SELECT')
       OR NOT has_table_privilege(current_user, 'storage.buckets', 'INSERT')
       OR NOT has_table_privilege(current_user, 'storage.buckets', 'UPDATE') THEN
        RAISE EXCEPTION 'Arrêt : le compte « % » n''a pas les droits sur storage.objects / storage.buckets. Rien n''a été modifié.', current_user;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. COLONNES POUR UNE PHOTO OU UNE VIDÉO
--    media_path : « <conversation>/<expéditeur>/<identifiant>.<jpg|webp|mp4|webm|mov> »
--    media_size et media_mime sont recopiés depuis le fichier réellement stocké (pas depuis l'appli).
-- ------------------------------------------------------------------------------
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_path TEXT;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_size BIGINT;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_mime TEXT;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_duration_seconds NUMERIC(6, 2);
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_width INTEGER;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_height INTEGER;

-- Un fichier ne sert qu'à un seul message
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_media_path ON public.messages (media_path) WHERE media_path IS NOT NULL;

-- Une photo ou une vidéo a toujours un fichier ; les autres messages n'en ont jamais
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.messages'::regclass AND conname = 'messages_media_matches_type') THEN
        ALTER TABLE public.messages ADD CONSTRAINT messages_media_matches_type
            CHECK ((COALESCE(message_type, 'text') IN ('image', 'video')) = (media_path IS NOT NULL));
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. RÉGLAGES
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description) VALUES
    ('message_media_enabled', 'true'::JSONB,
     'Messagerie : autoriser les photos et les vidéos dans les conversations'),
    ('message_photo_max_mb', '5'::JSONB,
     'Messagerie : poids maximum d''une photo, en Mo, après compression par l''appli (entre 1 et 50)'),
    ('message_video_max_mb', '10'::JSONB,
     'Messagerie : poids maximum d''une vidéo, en Mo (entre 1 et 50)'),
    ('message_video_max_seconds', '15'::JSONB,
     'Messagerie : durée maximum d''une vidéo, en secondes (entre 3 et 120)'),
    ('message_media_daily_limit', '30'::JSONB,
     'Messagerie : nombre maximum de photos et vidéos envoyées par une personne en 24 heures'),
    ('message_media_storage_max_mb', '800'::JSONB,
     'Messagerie : au-delà de ce total (tous les fichiers de Karea, en Mo), l''envoi de photos et de vidéos est refusé'),
    ('message_media_orphan_hours', '24'::JSONB,
     'Messagerie : un fichier envoyé mais jamais rattaché à un message est effacé après ce nombre d''heures'),
    ('message_media_cleanup_url', '"https://www.livekarea.app/api/messages/media-cleanup"'::JSONB,
     'Messagerie : adresse du site qui efface du stockage les photos et vidéos des messages effacés')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._message_media_enabled()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE((SELECT value #>> '{}' FROM public.app_config WHERE key = 'message_media_enabled'), 'true') <> 'false';
$$;

-- ------------------------------------------------------------------------------
-- 3. ESPACE DE FICHIERS PRIVÉ « message-media »
--    Poids maximum = le plus grand des deux réglages (photo, vidéo) ; recalculé automatiquement
--    quand un de ces réglages change dans app_config.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._message_media_sync_bucket()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_limit BIGINT := GREATEST(public._cf_setting_int('message_photo_max_mb', 5, 1, 50),
                               public._cf_setting_int('message_video_max_mb', 10, 1, 50))::BIGINT * 1048576;
BEGIN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('message-media', 'message-media', false, v_limit,
            ARRAY['image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
    ON CONFLICT (id) DO UPDATE
    SET public = false,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;
END;
$$;

SELECT public._message_media_sync_bucket();

CREATE OR REPLACE FUNCTION public._message_media_on_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    BEGIN
        PERFORM public._message_media_sync_bucket();
    EXCEPTION WHEN OTHERS THEN
        -- Le réglage est quand même enregistré ; les messages vérifient toujours les limites
        RAISE WARNING 'KAREA messagerie : poids maximum de l''espace de fichiers non mis à jour (%)', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_media_on_config ON public.app_config;
CREATE TRIGGER trg_message_media_on_config
AFTER INSERT OR UPDATE OF value ON public.app_config
FOR EACH ROW
WHEN (NEW.key IN ('message_photo_max_mb', 'message_video_max_mb'))
EXECUTE FUNCTION public._message_media_on_config();

-- ------------------------------------------------------------------------------
-- 4. QUI PEUT ENVOYER UNE PHOTO OU UNE VIDÉO DANS UNE CONVERSATION
--    Renvoie NULL si c'est permis, sinon la raison :
--    'auth', 'disabled', 'restricted', 'not_member', 'locked', 'daily_limit', 'storage_full'
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._message_media_block_reason(p_uid UUID, p_conversation_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_conv public.conversations;
    v_sent INT;
    v_total BIGINT;
BEGIN
    IF p_uid IS NULL THEN
        RETURN 'auth';
    END IF;
    IF NOT public._message_media_enabled() THEN
        RETURN 'disabled';
    END IF;
    IF public.is_account_restricted(p_uid) THEN
        RETURN 'restricted';
    END IF;

    SELECT * INTO v_conv FROM public.conversations WHERE id = p_conversation_id;
    IF v_conv.id IS NULL OR p_uid NOT IN (v_conv.man_id, v_conv.woman_id) THEN
        RETURN 'not_member';
    END IF;
    -- Même règle que le texte : la femme toujours, l'homme après déblocage
    IF p_uid = v_conv.man_id AND NOT COALESCE(v_conv.is_unlocked_by_man, false) THEN
        RETURN 'locked';
    END IF;

    SELECT count(*) INTO v_sent
    FROM storage.objects o
    WHERE o.bucket_id = 'message-media'
      AND split_part(o.name, '/', 2) = p_uid::TEXT
      AND o.created_at > NOW() - INTERVAL '24 hours';
    IF v_sent >= public._cf_setting_int('message_media_daily_limit', 30, 1, 1000) THEN
        RETURN 'daily_limit';
    END IF;

    SELECT COALESCE(sum(CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,15}$' THEN (o.metadata->>'size')::BIGINT ELSE 0 END), 0)
    INTO v_total
    FROM storage.objects o;
    IF v_total >= public._cf_setting_int('message_media_storage_max_mb', 800, 50, 100000)::BIGINT * 1048576 THEN
        RETURN 'storage_full';
    END IF;

    RETURN NULL;
END;
$$;

-- Chemin d'un fichier : « <conversation>/<expéditeur>/<identifiant>.<extension> »
CREATE OR REPLACE FUNCTION public._message_media_can_upload(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_parts TEXT[] := string_to_array(COALESCE(p_name, ''), '/');
BEGIN
    IF auth.uid() IS NULL OR array_length(v_parts, 1) IS DISTINCT FROM 3 THEN
        RETURN false;
    END IF;
    IF v_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR v_parts[2] <> auth.uid()::TEXT
       OR v_parts[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|mp4|webm|mov)$' THEN
        RETURN false;
    END IF;
    RETURN public._message_media_block_reason(auth.uid(), v_parts[1]::UUID) IS NULL;
END;
$$;

-- Lecture : les deux personnes de la conversation, et l'équipe Karea (signalements)
CREATE OR REPLACE FUNCTION public._message_media_can_read(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_conv TEXT := split_part(COALESCE(p_name, ''), '/', 1);
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    IF v_conv ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND EXISTS (SELECT 1 FROM public.conversations c
                   WHERE c.id = v_conv::UUID AND auth.uid() IN (c.man_id, c.woman_id)) THEN
        RETURN true;
    END IF;
    RETURN public.is_admin();
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RÈGLES D'ACCÈS AUX FICHIERS
--    Les règles « restrictives » s'ajoutent à toutes les autres : même si une ancienne règle
--    ouvrait plus largement le stockage, les fichiers des messages restent réservés aux deux
--    personnes de la conversation. Aucune modification ni suppression depuis l'appli.
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Médias des messages : envoi par une personne de la conversation" ON storage.objects;
CREATE POLICY "Médias des messages : envoi par une personne de la conversation"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'message-media' AND public._message_media_can_upload(name));

DROP POLICY IF EXISTS "Médias des messages : lecture par les deux personnes" ON storage.objects;
CREATE POLICY "Médias des messages : lecture par les deux personnes"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'message-media' AND public._message_media_can_read(name));

DROP POLICY IF EXISTS "Médias des messages : lecture réservée" ON storage.objects;
CREATE POLICY "Médias des messages : lecture réservée"
ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (CASE WHEN bucket_id = 'message-media' THEN public._message_media_can_read(name) ELSE true END);

DROP POLICY IF EXISTS "Médias des messages : envoi réservé" ON storage.objects;
CREATE POLICY "Médias des messages : envoi réservé"
ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (CASE WHEN bucket_id = 'message-media' THEN public._message_media_can_upload(name) ELSE true END);

DROP POLICY IF EXISTS "Médias des messages : jamais modifiés" ON storage.objects;
CREATE POLICY "Médias des messages : jamais modifiés"
ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated
USING (bucket_id IS DISTINCT FROM 'message-media')
WITH CHECK (bucket_id IS DISTINCT FROM 'message-media');

DROP POLICY IF EXISTS "Médias des messages : jamais effacés par les membres" ON storage.objects;
CREATE POLICY "Médias des messages : jamais effacés par les membres"
ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated
USING (bucket_id IS DISTINCT FROM 'message-media');

-- ------------------------------------------------------------------------------
-- 6. VÉRIFICATION D'UNE PHOTO OU D'UNE VIDÉO AVANT L'ENREGISTREMENT DU MESSAGE
--    Erreurs : KAREA_MEDIA_DISABLED, KAREA_MEDIA_INVALID, KAREA_MEDIA_NOT_FOUND,
--              KAREA_MEDIA_TOO_LARGE, KAREA_MEDIA_TOO_LONG
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._messages_media_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_type TEXT := COALESCE(NEW.message_type, 'text');
    v_parts TEXT[];
    v_ext TEXT;
    v_size BIGINT;
    v_mime TEXT;
    v_created TIMESTAMPTZ;
    v_meta JSONB;
    v_max_mb INT;
    v_max_seconds INT;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.media_path IS NOT DISTINCT FROM OLD.media_path
       AND NEW.message_type IS NOT DISTINCT FROM OLD.message_type THEN
        RETURN NEW;
    END IF;

    IF v_type NOT IN ('image', 'video') THEN
        IF NEW.media_path IS NOT NULL OR NEW.media_size IS NOT NULL OR NEW.media_mime IS NOT NULL
           OR NEW.media_duration_seconds IS NOT NULL OR NEW.media_width IS NOT NULL OR NEW.media_height IS NOT NULL THEN
            RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT public._message_media_enabled() THEN
        RAISE EXCEPTION 'KAREA_MEDIA_DISABLED' USING ERRCODE = 'P0001';
    END IF;

    -- Le fichier doit être rangé dans CETTE conversation, au nom de CETTE personne
    v_parts := string_to_array(COALESCE(NEW.media_path, ''), '/');
    IF array_length(v_parts, 1) IS DISTINCT FROM 3
       OR v_parts[1] <> NEW.conversation_id::TEXT
       OR v_parts[2] <> NEW.sender_id::TEXT
       OR v_parts[3] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|webp|mp4|webm|mov)$' THEN
        RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
    END IF;
    v_ext := split_part(v_parts[3], '.', 2);
    IF (v_type = 'image' AND v_ext NOT IN ('jpg', 'webp'))
       OR (v_type = 'video' AND v_ext NOT IN ('mp4', 'webm', 'mov')) THEN
        RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
    END IF;

    -- Les deux personnes du message sont bien celles de la conversation
    IF NOT EXISTS (SELECT 1 FROM public.conversations c
                   WHERE c.id = NEW.conversation_id
                     AND ((c.man_id = NEW.sender_id AND c.woman_id = NEW.receiver_id)
                          OR (c.woman_id = NEW.sender_id AND c.man_id = NEW.receiver_id))) THEN
        RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
    END IF;

    -- Le fichier existe vraiment (et n'est pas un vieux fichier oublié)
    SELECT o.metadata, o.created_at INTO v_meta, v_created
    FROM storage.objects o
    WHERE o.bucket_id = 'message-media' AND o.name = NEW.media_path;
    IF NOT FOUND
       OR v_created < NOW() - make_interval(hours => public._cf_setting_int('message_media_orphan_hours', 24, 1, 720)) THEN
        RAISE EXCEPTION 'KAREA_MEDIA_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    v_size := CASE WHEN v_meta->>'size' ~ '^[0-9]{1,15}$' THEN (v_meta->>'size')::BIGINT END;
    v_mime := lower(split_part(COALESCE(v_meta->>'mimetype', ''), ';', 1));
    IF v_size IS NULL OR v_size <= 0 THEN
        RAISE EXCEPTION 'KAREA_MEDIA_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;

    IF v_type = 'image' THEN
        IF v_mime NOT IN ('image/jpeg', 'image/webp') THEN
            RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
        END IF;
        v_max_mb := public._cf_setting_int('message_photo_max_mb', 5, 1, 50);
        IF v_size > v_max_mb::BIGINT * 1048576 THEN
            RAISE EXCEPTION 'KAREA_MEDIA_TOO_LARGE' USING ERRCODE = 'P0001', HINT = v_max_mb::TEXT;
        END IF;
        NEW.media_duration_seconds := NULL;
        NEW.content := '📷';
    ELSE
        IF v_mime NOT IN ('video/mp4', 'video/webm', 'video/quicktime') THEN
            RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
        END IF;
        v_max_mb := public._cf_setting_int('message_video_max_mb', 10, 1, 50);
        IF v_size > v_max_mb::BIGINT * 1048576 THEN
            RAISE EXCEPTION 'KAREA_MEDIA_TOO_LARGE' USING ERRCODE = 'P0001', HINT = v_max_mb::TEXT;
        END IF;
        -- La durée est mesurée par l'appli (le serveur ne lit pas les vidéos) ; le poids, lui, est
        -- vérifié sur le fichier stocké. Une demi-seconde de marge pour les arrondis des téléphones.
        v_max_seconds := public._cf_setting_int('message_video_max_seconds', 15, 3, 120);
        IF NEW.media_duration_seconds IS NULL OR NEW.media_duration_seconds <= 0 THEN
            RAISE EXCEPTION 'KAREA_MEDIA_INVALID' USING ERRCODE = 'P0001';
        END IF;
        IF NEW.media_duration_seconds > v_max_seconds + 0.5 THEN
            RAISE EXCEPTION 'KAREA_MEDIA_TOO_LONG' USING ERRCODE = 'P0001', HINT = v_max_seconds::TEXT;
        END IF;
        NEW.content := '🎥';
    END IF;

    IF NEW.media_width IS NOT NULL AND (NEW.media_width < 1 OR NEW.media_width > 20000) THEN
        NEW.media_width := NULL;
    END IF;
    IF NEW.media_height IS NOT NULL AND (NEW.media_height < 1 OR NEW.media_height > 20000) THEN
        NEW.media_height := NULL;
    END IF;
    NEW.media_size := v_size;
    NEW.media_mime := v_mime;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_media_guard ON public.messages;
CREATE TRIGGER trg_messages_media_guard
BEFORE INSERT OR UPDATE OF media_path, message_type ON public.messages
FOR EACH ROW EXECUTE FUNCTION public._messages_media_guard();

-- ------------------------------------------------------------------------------
-- 7. RÈGLE DES MEMBRES (remplace celle de l'étape 1)
--    Un membre écrit lui-même du texte, une photo ou une vidéo (cadeaux et lignes d'appel :
--    serveur seulement), en son nom, dans une de SES conversations, à l'autre personne.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._message_members_match(p_conversation_id UUID, p_sender UUID, p_receiver UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = p_conversation_id
          AND ((c.man_id = p_sender AND c.woman_id = p_receiver)
               OR (c.woman_id = p_sender AND c.man_id = p_receiver))
    );
$$;

DROP POLICY IF EXISTS "Messages : les membres écrivent seulement du texte" ON public.messages;
DROP POLICY IF EXISTS "Messages : les membres écrivent du texte, une photo ou une vidéo" ON public.messages;
CREATE POLICY "Messages : les membres écrivent du texte, une photo ou une vidéo"
ON public.messages AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND gift_id IS NULL
    AND call_log_session_id IS NULL
    AND call_duration_seconds IS NULL
    AND (
        (COALESCE(message_type, 'text') = 'text' AND media_path IS NULL)
        OR (message_type IN ('image', 'video') AND media_path IS NOT NULL)
    )
    AND public._message_members_match(conversation_id, sender_id, receiver_id)
);

-- (Rappel de l'étape 1, inchangé : les membres ne modifient que la case « lu ».)
REVOKE UPDATE ON public.messages FROM anon, authenticated;
GRANT UPDATE (is_read) ON public.messages TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. NOTIFICATIONS : « … t'a envoyé une photo / une vidéo »
--    Même fonction que notifications_push.sql, avec les photos et vidéos en plus.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._push_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT;
    v_seen TIMESTAMPTZ;
    v_name TEXT;
BEGIN
    BEGIN
        -- Les lignes « Appel vidéo / Appel manqué » ont déjà leur notification d'appel
        IF COALESCE(NEW.message_type, 'text') NOT IN ('text', 'gift', 'image', 'video') OR NEW.receiver_id IS NULL OR NEW.receiver_id = NEW.sender_id THEN
            RETURN NULL;
        END IF;

        -- Appli ouverte (battement de présence toutes les 20 secondes) : pas de notification
        SELECT status, last_seen_at INTO v_status, v_seen FROM public.profiles WHERE id = NEW.receiver_id;
        IF v_status IS DISTINCT FROM 'offline' AND v_seen > NOW() - INTERVAL '45 seconds' THEN
            RETURN NULL;
        END IF;

        -- Au plus une notification par conversation et par minute
        IF EXISTS (SELECT 1 FROM public.push_outbox
                   WHERE user_id = NEW.receiver_id AND kind = 'message' AND ref_id = NEW.conversation_id::TEXT
                     AND created_at > NOW() - INTERVAL '60 seconds') THEN
            RETURN NULL;
        END IF;

        SELECT first_name INTO v_name FROM public.profiles WHERE id = NEW.sender_id;
        PERFORM public._push_enqueue(
            NEW.receiver_id, 'message',
            jsonb_build_object('name', v_name, 'conversation_id', NEW.conversation_id, 'gift', NEW.message_type = 'gift',
                               'media', CASE WHEN NEW.message_type IN ('image', 'video') THEN NEW.message_type END),
            'msg-' || NEW.conversation_id::TEXT, NEW.conversation_id::TEXT, INTERVAL '1 day'
        );
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA notifications (message) : %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. NETTOYAGE DES FICHIERS
--    La base ne peut pas effacer elle-même un fichier du stockage : elle note le fichier dans une
--    file, puis appelle le site (pg_net), qui l'efface avec la clé du serveur.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_media_trash (
    path TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT 'deleted' CHECK (reason IN ('deleted', 'orphan')),
    queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    claimed_at TIMESTAMPTZ,
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT
);
ALTER TABLE public.message_media_trash ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_media_trash FROM anon, authenticated;

-- Message effacé (effacement de nuit, compte supprimé…) : son fichier part dans la file
CREATE OR REPLACE FUNCTION public._messages_media_to_trash()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF OLD.media_path IS NOT NULL THEN
        INSERT INTO public.message_media_trash (path, reason) VALUES (OLD.media_path, 'deleted')
        ON CONFLICT (path) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_media_to_trash ON public.messages;
CREATE TRIGGER trg_messages_media_to_trash
AFTER DELETE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public._messages_media_to_trash();

-- Appel du site (jamais bloquant : en cas de panne, le prochain appel reprendra la file)
CREATE OR REPLACE FUNCTION public._message_media_kick()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_url TEXT;
BEGIN
    BEGIN
        SELECT value #>> '{}' INTO v_url FROM public.app_config WHERE key = 'message_media_cleanup_url';
        IF v_url ~ '^https?://' THEN
            PERFORM net.http_post(
                url := v_url,
                body := '{}'::JSONB,
                headers := '{"Content-Type": "application/json"}'::JSONB,
                timeout_milliseconds := 10000
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'KAREA messagerie : site de nettoyage non appelé (%)', SQLERRM;
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public._messages_media_kick_after_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.message_media_trash WHERE claimed_at IS NULL) THEN
        PERFORM public._message_media_kick();
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_media_kick ON public.messages;
CREATE TRIGGER trg_messages_media_kick
AFTER DELETE ON public.messages
FOR EACH STATEMENT EXECUTE FUNCTION public._messages_media_kick_after_delete();

-- Le site prend des fichiers à effacer (clé du serveur seulement). Les fichiers jamais rattachés à
-- un message depuis message_media_orphan_hours heures sont ajoutés à la file au passage.
CREATE OR REPLACE FUNCTION public.message_media_claim_trash(p_limit INT DEFAULT 100)
RETURNS TABLE (path TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_hours INT := public._cf_setting_int('message_media_orphan_hours', 24, 1, 720);
BEGIN
    INSERT INTO public.message_media_trash (path, reason)
    SELECT o.name, 'orphan'
    FROM storage.objects o
    WHERE o.bucket_id = 'message-media'
      AND o.created_at < NOW() - make_interval(hours => v_hours)
      AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.media_path = o.name)
    LIMIT 1000
    ON CONFLICT ON CONSTRAINT message_media_trash_pkey DO NOTHING;

    -- Sécurité : jamais effacer le fichier d'un message qui existe encore
    DELETE FROM public.message_media_trash t
    WHERE EXISTS (SELECT 1 FROM public.messages m WHERE m.media_path = t.path);

    RETURN QUERY
    UPDATE public.message_media_trash t
    SET claimed_at = NOW(), attempts = t.attempts + 1
    WHERE t.path IN (
        SELECT x.path FROM public.message_media_trash x
        WHERE x.claimed_at IS NULL OR x.claimed_at < NOW() - INTERVAL '10 minutes'
        ORDER BY x.queued_at
        LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 500))
        FOR UPDATE SKIP LOCKED
    )
    RETURNING t.path;
END;
$$;

-- Résultat : fichiers effacés (sortent de la file) ou en échec (nouvel essai plus tard)
CREATE OR REPLACE FUNCTION public.message_media_trash_done(p_done TEXT[], p_failed TEXT[] DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.message_media_trash WHERE path = ANY (COALESCE(p_done, '{}'));
    UPDATE public.message_media_trash
    SET last_error = left(COALESCE(p_error, 'erreur'), 500)
    WHERE path = ANY (COALESCE(p_failed, '{}'));
END;
$$;

-- Passage de secours chaque nuit (fichiers jamais envoyés), si le planificateur pg_cron est actif
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'karea_message_media_cleanup'$q$;
        EXECUTE $q$SELECT cron.schedule('karea_message_media_cleanup', '47 3 * * *', 'SELECT public._message_media_kick()')$q$;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. POUR L'APPLI : réglages et droit d'envoyer dans une conversation
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_message_media_status(p_conversation_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := public._message_media_block_reason(auth.uid(), p_conversation_id);
BEGIN
    RETURN jsonb_build_object(
        'allowed', v_reason IS NULL,
        'reason', v_reason,
        'photo_max_mb', public._cf_setting_int('message_photo_max_mb', 5, 1, 50),
        'video_max_mb', public._cf_setting_int('message_video_max_mb', 10, 1, 50),
        'video_max_seconds', public._cf_setting_int('message_video_max_seconds', 15, 3, 120),
        'daily_limit', public._cf_setting_int('message_media_daily_limit', 30, 1, 1000)
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. ADMIN › SIGNALEMENTS : fichiers de la conversation signalée (équipe seulement)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_report_media(p_report_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_conv UUID;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT conversation_id INTO v_conv FROM public.reports WHERE id = p_report_id;
    IF v_conv IS NULL THEN
        RETURN '[]'::JSONB;
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                   'id', m.id,
                   'message_type', m.message_type,
                   'media_path', m.media_path,
                   'media_mime', m.media_mime,
                   'media_size', m.media_size,
                   'media_duration_seconds', m.media_duration_seconds,
                   'media_width', m.media_width,
                   'media_height', m.media_height
               ) ORDER BY m.created_at)
        FROM public.messages m
        WHERE m.conversation_id = v_conv AND m.media_path IS NOT NULL
    ), '[]'::JSONB);
END;
$$;

-- ------------------------------------------------------------------------------
-- 12. DROITS DES FONCTIONS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._message_media_enabled() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._message_media_sync_bucket() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._message_media_on_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._message_media_block_reason(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._messages_media_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._messages_media_to_trash() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._message_media_kick() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._messages_media_kick_after_delete() FROM PUBLIC, anon, authenticated;

-- Utilisées par les règles d'accès (elles tournent avec le compte de la personne ; sans compte,
-- elles répondent toujours « non »)
REVOKE ALL ON FUNCTION public._message_media_can_upload(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._message_media_can_read(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._message_members_match(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._message_media_can_upload(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public._message_media_can_read(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public._message_members_match(UUID, UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_message_media_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_message_media_status(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_get_report_media(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_report_media(UUID) TO authenticated;

-- Réservées au site (clé du serveur)
REVOKE ALL ON FUNCTION public.message_media_claim_trash(INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.message_media_trash_done(TEXT[], TEXT[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.message_media_claim_trash(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.message_media_trash_done(TEXT[], TEXT[], TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 13. VÉRIFICATION (une seule ligne : les colonnes « ok_… » doivent être à true)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'messages'
       AND column_name IN ('media_path', 'media_size', 'media_mime', 'media_duration_seconds', 'media_width', 'media_height')) = 6
        AS ok_colonnes,
    (SELECT count(*) FROM public.app_config WHERE key IN ('message_media_enabled', 'message_photo_max_mb', 'message_video_max_mb',
        'message_video_max_seconds', 'message_media_daily_limit', 'message_media_storage_max_mb',
        'message_media_orphan_hours', 'message_media_cleanup_url')) = 8 AS ok_reglages,
    EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'message-media' AND NOT public AND file_size_limit > 0
        AND 'video/mp4' = ANY (allowed_mime_types) AND 'image/jpeg' = ANY (allowed_mime_types)) AS ok_espace_prive,
    (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname LIKE 'Médias des messages : %') = 6 AS ok_regles_fichiers,
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages'
        AND policyname = 'Messages : les membres écrivent du texte, une photo ou une vidéo' AND permissive = 'RESTRICTIVE')
        AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'messages'
        AND policyname = 'Messages : les membres écrivent seulement du texte') AS ok_regle_messages,
    (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid = 'public.messages'::regclass
        AND tgname IN ('trg_messages_media_guard', 'trg_messages_media_to_trash', 'trg_messages_media_kick',
                       'trg_messages_contact_guard', 'trg_push_on_message')) = 5 AS ok_declencheurs,
    has_function_privilege('authenticated', 'public.get_message_media_status(uuid)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public.message_media_claim_trash(integer)', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public._message_media_block_reason(uuid,uuid)', 'EXECUTE')
        AND NOT has_table_privilege('authenticated', 'public.message_media_trash', 'SELECT')
        AND NOT has_column_privilege('authenticated', 'public.messages', 'media_path', 'UPDATE') AS ok_droits,
    CASE WHEN EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron')
         THEN 'nettoyage de nuit planifié'
         ELSE 'pg_cron absent : nettoyage seulement quand des messages sont effacés' END AS nettoyage;
