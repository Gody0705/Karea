-- ==============================================================================
-- KAREA - TRADUCTION AUTOMATIQUE DES MESSAGES (DEEPL)
-- Fichier : supabase/sql/traduction_messages_deepl.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- Quand un membre reçoit un message écrit dans une autre langue que celle de son appli,
-- le site affiche le message original et, juste en dessous, sa traduction.
-- La traduction est faite par le serveur du site (clé DEEPL_API_KEY, jamais envoyée au
-- navigateur), qui écrit ici avec la clé SUPABASE_SERVICE_ROLE_KEY.
--
-- Ajouté par ce script :
--   1. Réglage (app_config, modifiable dans Admin › Réglages) :
--        message_translation_enabled = oui  (interrupteur : non = plus aucune traduction)
--   2. Table message_translations : chaque traduction faite par DeepL est enregistrée
--      UNE fois par message et par langue d'appli. Un message n'est jamais traduit deux fois.
--      Si DeepL trouve que le message est déjà dans la langue du destinataire, on l'enregistre
--      aussi (sans texte), pour ne plus jamais le lui renvoyer.
--      Colonne « characters » : caractères envoyés à DeepL, pour suivre le quota.
--   3. Table member_app_languages : langue d'appli de chaque membre, notée par le serveur
--      quand le membre ouvre ses messages. Elle sert à ne pas payer DeepL pour rien :
--      si l'expéditeur et le destinataire utilisent Karea dans la même langue, pas de traduction.
--
-- Les deux tables sont fermées aux membres (aucune lecture ni écriture directe) :
-- seul le serveur du site y accède. Quand un message est supprimé, ses traductions aussi.
--
-- Aucune table existante n'est modifiée. Aucun montant, aucun tarif, aucune facturation.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS : le script s'arrête sans rien modifier s'il en manque un
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF to_regclass('public.messages') IS NULL THEN v_missing := array_append(v_missing, 'table messages'); END IF;
    IF to_regclass('public.profiles') IS NULL THEN v_missing := array_append(v_missing, 'table profiles'); END IF;
    IF to_regclass('public.app_config') IS NULL THEN v_missing := array_append(v_missing, 'table app_config'); END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'id' AND data_type = 'uuid') THEN
        v_missing := array_append(v_missing, 'colonne messages.id (uuid)');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'receiver_id') THEN
        v_missing := array_append(v_missing, 'colonne messages.receiver_id');
    END IF;

    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Prérequis manquants : %', array_to_string(v_missing, ', ');
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGE : interrupteur (une valeur déjà présente n'est pas écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('message_translation_enabled', 'true'::JSONB,
     'Traduction automatique des messages reçus (DeepL). Non : les messages restent affichés seulement dans leur langue d''origine.')
ON CONFLICT (key) DO NOTHING;

-- Valeur contrôlée par la base, quel que soit le chemin (Réglages, SQL Editor…)
CREATE OR REPLACE FUNCTION public.validate_message_translation_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF jsonb_typeof(NEW.value) IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur attendue : oui ou non.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_message_translation_config ON public.app_config;
CREATE TRIGGER trg_validate_message_translation_config
BEFORE INSERT OR UPDATE ON public.app_config
FOR EACH ROW
WHEN (NEW.key = 'message_translation_enabled')
EXECUTE FUNCTION public.validate_message_translation_config();

-- ------------------------------------------------------------------------------
-- 2. TRADUCTIONS ENREGISTRÉES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_translations (
    message_id      UUID        NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    target_lang     TEXT        NOT NULL CHECK (target_lang ~ '^[a-z]{2}$'),  -- langue de l'appli du destinataire (fr, en, es, pt, ar, sw, mg)
    source_lang     TEXT        CHECK (source_lang IS NULL OR source_lang ~ '^[a-z]{2}$'),  -- langue détectée par DeepL
    translated_text TEXT,                                                      -- vide : déjà dans la bonne langue, rien à afficher
    characters      INTEGER     NOT NULL DEFAULT 0 CHECK (characters >= 0),   -- caractères envoyés à DeepL
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, target_lang)
);

COMMENT ON TABLE public.message_translations IS
    'Traductions DeepL des messages reçus, une par message et par langue d''appli. Écrite et lue seulement par le serveur du site.';

CREATE INDEX IF NOT EXISTS idx_message_translations_created_at ON public.message_translations (created_at);

ALTER TABLE public.message_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.message_translations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_translations TO service_role;

-- ------------------------------------------------------------------------------
-- 3. LANGUE D'APPLI DE CHAQUE MEMBRE (notée par le serveur)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.member_app_languages (
    user_id     UUID        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    app_lang    TEXT        NOT NULL CHECK (app_lang ~ '^[a-z]{2}$'),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.member_app_languages IS
    'Langue de l''appli de chaque membre, notée par le serveur quand il ouvre ses messages. Sert à éviter des traductions inutiles.';

ALTER TABLE public.member_app_languages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_app_languages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_app_languages TO service_role;

COMMIT;

-- ------------------------------------------------------------------------------
-- 4. CONTRÔLE : une seule ligne, tout doit être « true »
-- ------------------------------------------------------------------------------
SELECT
    (SELECT value #>> '{}' FROM public.app_config WHERE key = 'message_translation_enabled') AS traduction_activee,
    to_regclass('public.message_translations') IS NOT NULL                                  AS table_traductions_creee,
    to_regclass('public.member_app_languages') IS NOT NULL                                  AS table_langues_creee,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.message_translations'::regclass)
      AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.member_app_languages'::regclass) AS tables_protegees,
    NOT has_table_privilege('authenticated', 'public.message_translations', 'SELECT')
      AND NOT has_table_privilege('anon', 'public.message_translations', 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.member_app_languages', 'SELECT') AS fermees_aux_membres,
    (SELECT COALESCE(SUM(characters), 0) FROM public.message_translations
      WHERE created_at >= date_trunc('month', NOW()))                                        AS caracteres_envoyes_ce_mois;
