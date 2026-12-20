-- ==============================================================================
-- KAREA - LIGNE « APPEL VIDÉO » / « APPEL MANQUÉ » DANS LA CONVERSATION
-- Fichier : supabase/sql/journal_appels_conversation.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Après chaque appel, la base ajoute elle-même une ligne dans la conversation
-- des deux personnes, comme sur WhatsApp :
--   - appel décroché :            « Appel vidéo · 4 min 33 » (ou « Appel vidéo · 45 s »)
--   - appel manqué, refusé
--     ou occupé :                 « Appel manqué »
--
-- Règles :
--  - Appel direct : la ligne va dans la conversation de l'homme et de la femme.
--    S'ils n'en ont pas encore, elle est créée comme le fait déjà l'envoi d'un cadeau
--    (conversation non débloquée : rien ne change pour le déblocage ni les paiements).
--  - Appel Hasard : seulement si l'appel a été décroché ET qu'une conversation existe
--    déjà entre eux. On ne crée jamais de conversation entre deux inconnus du Hasard,
--    et une mise en relation Hasard non décrochée n'est pas un « appel manqué ».
--  - « Appel vidéo » est marqué comme lu ; « Appel manqué » arrive comme non lu
--    chez la personne appelée.
--  - Une seule ligne par appel, même si le script est ré-exécuté.
--  - Sécurité : si l'ajout de la ligne échoue pour une raison quelconque, l'appel se
--    termine quand même normalement (la ligne est simplement omise).
--
-- Rien ne touche aux prix, aux tokens ni à la facturation.
-- Script idempotent : peut être ré-exécuté sans risque.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_blocking TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('call_sessions', 'status'), ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'),
        ('call_sessions', 'call_type'), ('call_sessions', 'started_at'), ('call_sessions', 'ended_at'),
        ('call_sessions', 'duration_seconds'),
        ('conversations', 'man_id'), ('conversations', 'woman_id'), ('conversations', 'is_unlocked_by_man'),
        ('conversations', 'updated_at'),
        ('messages', 'conversation_id'), ('messages', 'sender_id'), ('messages', 'receiver_id'),
        ('messages', 'content'), ('messages', 'message_type'), ('messages', 'is_read'),
        ('profiles', 'gender')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- Une règle de la table messages qui limiterait les types de message empêcherait le type « call »
    SELECT string_agg(pg_get_constraintdef(c.oid), ' ; ') INTO v_blocking
    FROM pg_constraint c
    WHERE c.conrelid = 'public.messages'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%message_type%'
      AND pg_get_constraintdef(c.oid) NOT ILIKE '%''call''%';
    IF v_blocking IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : la table messages limite les types de message (%). Rien n''a été modifié.', v_blocking;
    END IF;

    -- Une autre colonne obligatoire sans valeur par défaut empêcherait l'ajout de la ligne
    SELECT string_agg(c.column_name, ', ') INTO v_blocking
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'messages'
      AND c.is_nullable = 'NO' AND c.column_default IS NULL
      AND c.column_name NOT IN ('conversation_id', 'sender_id', 'receiver_id', 'content');
    IF v_blocking IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes obligatoires inattendues dans messages (%). Rien n''a été modifié.', v_blocking;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. DEUX COLONNES POUR LES LIGNES D'APPEL
--    call_log_session_id   : l'appel concerné (une seule ligne par appel)
--    call_duration_seconds : la durée d'un appel décroché (vide pour un appel manqué)
--    L'appli les utilise pour afficher la ligne dans la langue de chacun.
-- ------------------------------------------------------------------------------
ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS call_log_session_id UUID REFERENCES public.call_sessions(id) ON DELETE SET NULL;
ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS call_duration_seconds INTEGER CHECK (call_duration_seconds IS NULL OR call_duration_seconds >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS uq_messages_call_log_session
    ON public.messages(call_log_session_id)
    WHERE call_log_session_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. FONCTION : AJOUT DE LA LIGNE À LA FIN DE L'APPEL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_call_in_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_answered BOOLEAN;
    v_is_direct BOOLEAN;
    v_caller_gender TEXT;
    v_receiver_gender TEXT;
    v_man UUID;
    v_woman UUID;
    v_conversation UUID;
    v_duration INTEGER;
    v_content TEXT;
BEGIN
    -- Seulement quand un appel en cours ou qui sonne se termine
    IF OLD.status NOT IN ('initiated', 'ringing', 'in_progress')
       OR NEW.status NOT IN ('ended', 'rejected', 'missed', 'busy') THEN
        RETURN NEW;
    END IF;

    BEGIN
        v_answered := NEW.status = 'ended' AND (OLD.status = 'in_progress' OR NEW.started_at IS NOT NULL);
        v_is_direct := COALESCE(NEW.call_type, 'direct') = 'direct';

        -- Hasard : uniquement les appels décrochés
        IF NOT v_is_direct AND NOT v_answered THEN
            RETURN NEW;
        END IF;

        SELECT gender INTO v_caller_gender FROM public.profiles WHERE id = NEW.caller_id;
        SELECT gender INTO v_receiver_gender FROM public.profiles WHERE id = NEW.receiver_id;
        IF v_caller_gender = 'male' AND v_receiver_gender = 'female' THEN
            v_man := NEW.caller_id;
            v_woman := NEW.receiver_id;
        ELSIF v_caller_gender = 'female' AND v_receiver_gender = 'male' THEN
            v_man := NEW.receiver_id;
            v_woman := NEW.caller_id;
        ELSE
            RETURN NEW;
        END IF;

        SELECT id INTO v_conversation
        FROM public.conversations
        WHERE man_id = v_man AND woman_id = v_woman;

        IF v_conversation IS NULL THEN
            -- Hasard : jamais de nouvelle conversation entre deux inconnus
            IF NOT v_is_direct THEN
                RETURN NEW;
            END IF;
            -- Appel direct : même création que pour un cadeau (conversation non débloquée)
            INSERT INTO public.conversations (man_id, woman_id, is_unlocked_by_man)
            VALUES (v_man, v_woman, FALSE)
            ON CONFLICT DO NOTHING
            RETURNING id INTO v_conversation;
            IF v_conversation IS NULL THEN
                SELECT id INTO v_conversation
                FROM public.conversations
                WHERE man_id = v_man AND woman_id = v_woman;
            END IF;
        END IF;

        IF v_conversation IS NULL THEN
            RETURN NEW;
        END IF;

        IF v_answered THEN
            v_duration := GREATEST(0, COALESCE(
                CASE WHEN NEW.started_at IS NOT NULL
                     THEN EXTRACT(EPOCH FROM (COALESCE(NEW.ended_at, NOW()) - NEW.started_at))::INTEGER
                END,
                NEW.duration_seconds,
                0
            ));
            v_content := 'Appel vidéo · ' || CASE
                WHEN v_duration >= 60 THEN (v_duration / 60) || ' min ' || lpad((v_duration % 60)::TEXT, 2, '0')
                ELSE v_duration || ' s'
            END;
        ELSE
            v_duration := NULL;
            v_content := 'Appel manqué';
        END IF;

        INSERT INTO public.messages (
            conversation_id, sender_id, receiver_id, content, message_type, is_read,
            call_log_session_id, call_duration_seconds
        )
        VALUES (
            v_conversation, NEW.caller_id, NEW.receiver_id, v_content, 'call', v_answered,
            NEW.id, v_duration
        )
        ON CONFLICT DO NOTHING;

        UPDATE public.conversations SET updated_at = NOW() WHERE id = v_conversation;
    EXCEPTION WHEN OTHERS THEN
        -- La fin de l'appel ne doit jamais échouer à cause de cette ligne
        RAISE WARNING 'KAREA : ligne d''appel non ajoutée pour l''appel % (%)', NEW.id, SQLERRM;
    END;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_call_in_conversation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_call_in_conversation ON public.call_sessions;
CREATE TRIGGER trg_log_call_in_conversation
AFTER UPDATE OF status ON public.call_sessions
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.log_call_in_conversation();

-- ------------------------------------------------------------------------------
-- 3. CONTRÔLE (tout doit être « true », lignes_appel = 0 juste après l'installation)
-- ------------------------------------------------------------------------------
SELECT
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_log_call_in_conversation' AND NOT tgisinternal) AS declencheur_installe,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'call_log_session_id') AS colonne_appel,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'call_duration_seconds') AS colonne_duree,
    EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_messages_call_log_session') AS une_ligne_par_appel,
    (SELECT prosecdef FROM pg_proc WHERE oid = 'public.log_call_in_conversation()'::regprocedure) AS fonction_protegee,
    (SELECT count(*) FROM public.messages WHERE message_type = 'call') AS lignes_appel;
