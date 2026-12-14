-- ==============================================================================
-- KAREA - TABLEAU DE BORD ADMIN - ÉTAPE 3 : SIGNALEMENTS, FINANCES, RÉGLAGES
-- Fichier : supabase/sql/admin_etape3_signalements_finances_reglages.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois,
-- APRÈS admin_etape1_vue_ensemble.sql et admin_etape2_utilisateurs.sql.
--
--  1. Nouveaux réglages : seuil « À étudier » (3 personnes) et durée de conservation des messages (7 jours)
--  2. Signalements :
--     - la conversation concernée est rattachée automatiquement ;
--     - chaque signalement donne automatiquement un AVERTISSEMENT à la personne signalée
--       (annulé si le signalement est rejeté) ; JAMAIS de suspension ni de bannissement automatique ;
--     - statuts Nouveau / En cours / Traité (décision + motif) / Rejeté (motif) ;
--     - « À étudier » dès 3 personnes différentes (signalements rejetés exclus), « Mineur » toujours en tête.
--  3. Messages : suppression automatique après 7 jours, SAUF les conversations liées à un signalement
--     non traité (gardées jusqu'au traitement). Tâche quotidienne pg_cron (si l'extension est activée).
--  4. Finances : dette, marge (estimée aujourd'hui, réelle dès que les achats seront enregistrés),
--     argent disponible avec historique, tokens en circulation, courbes 7 / 30 jours.
--  5. Réglages : lecture et modification de app_config, token_packs, gifts, country_currencies,
--     avec motif obligatoire, journal (ancienne et nouvelle valeur) et contrôle anti-perte.
--     Réservé au rôle « admin » (jamais au futur rôle « moderateur »).
--
-- Ce script ne change AUCUN calcul de facturation, de tokens ni de cadeaux : les fonctions
-- d'appel et de cadeaux continuent de lire app_config comme avant.
-- Script idempotent : peut être ré-exécuté sans risque.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regprocedure('public.get_my_account_status(text)') IS NULL OR to_regclass('public.banned_identifiers') IS NULL THEN
        RAISE EXCEPTION 'Exécutez d''abord supabase/sql/admin_etape2_utilisateurs.sql.';
    END IF;
    IF to_regclass('public.admin_cash_balance') IS NULL THEN
        RAISE EXCEPTION 'Exécutez d''abord supabase/sql/admin_etape1_vue_ensemble.sql.';
    END IF;
    IF to_regclass('public.token_packs') IS NULL OR to_regclass('public.country_currencies') IS NULL THEN
        RAISE EXCEPTION 'Tables token_packs / country_currencies absentes : exécutez d''abord supabase/sql/currency_and_packs.sql.';
    END IF;
    IF to_regclass('public.gifts') IS NULL OR to_regclass('public.conversations') IS NULL
       OR to_regclass('public.messages') IS NULL OR to_regclass('public.reports') IS NULL THEN
        RAISE EXCEPTION 'Tables gifts / conversations / messages / reports absentes.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. NOUVEAUX RÉGLAGES (les valeurs existantes ne sont jamais écrasées)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('report_review_threshold', '3'::JSONB,
     'Nombre de personnes différentes qui signalent un membre avant que son dossier passe « À étudier » (signalements rejetés exclus)'),
    ('message_retention_days', '7'::JSONB,
     'Durée de conservation des messages en jours (les conversations signalées sont gardées jusqu''au traitement)')
ON CONFLICT (key) DO NOTHING;

-- Lecture d'un réglage numérique (NULL s'il est absent ou invalide)
CREATE OR REPLACE FUNCTION public._config_numeric(p_key TEXT)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_value NUMERIC;
BEGIN
    SELECT (value #>> '{}')::NUMERIC INTO v_value FROM public.app_config WHERE key = p_key;
    RETURN v_value;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public._report_review_threshold()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT GREATEST(1, COALESCE(round(public._config_numeric('report_review_threshold'))::INTEGER, 3));
$$;

CREATE OR REPLACE FUNCTION public._message_retention_days()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT round(public._config_numeric('message_retention_days'))::INTEGER;
$$;

-- ------------------------------------------------------------------------------
-- 2. SIGNALEMENTS
-- ------------------------------------------------------------------------------
-- 2.1 Nouvelles colonnes : conversation concernée, prise en charge, motif de la décision
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL;
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS taken_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS taken_at TIMESTAMPTZ;
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS resolution_reason TEXT;

ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_resolution_reason_length;
ALTER TABLE public.reports ADD CONSTRAINT reports_resolution_reason_length
    CHECK (resolution_reason IS NULL OR char_length(resolution_reason) <= 1000);

CREATE INDEX IF NOT EXISTS idx_reports_conversation_open ON public.reports(conversation_id) WHERE status = 'open';

-- Signalements déjà présents : rattacher la conversation entre les deux personnes
UPDATE public.reports r
SET conversation_id = c.id
FROM public.conversations c
WHERE r.conversation_id IS NULL
  AND r.reporter_id IS NOT NULL
  AND ((c.man_id = r.reporter_id AND c.woman_id = r.reported_id)
    OR (c.man_id = r.reported_id AND c.woman_id = r.reporter_id));

-- 2.2 Avertissements annulés (signalement rejeté) : gardés dans l'historique, ne comptent plus
ALTER TABLE public.account_sanctions DROP CONSTRAINT IF EXISTS account_sanctions_kind_check;
ALTER TABLE public.account_sanctions ADD CONSTRAINT account_sanctions_kind_check
    CHECK (kind IN ('warning', 'warning_cancelled', 'suspension', 'ban', 'reactivation'));
ALTER TABLE public.account_sanctions ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE public.account_sanctions ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.account_sanctions ADD COLUMN IF NOT EXISTS cancel_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_account_sanctions_report ON public.account_sanctions(report_id) WHERE report_id IS NOT NULL;

-- Ce qu'un membre peut lire de SES signalements et de SES sanctions : jamais les notes internes
-- (motif de décision, admin qui a pris en charge ou annulé). Les admins passent par les fonctions admin_*.
REVOKE SELECT ON public.reports FROM authenticated;
GRANT SELECT (id, reporter_id, reported_id, reason, details, call_session_id, status, created_at)
    ON public.reports TO authenticated;
REVOKE SELECT ON public.account_sanctions FROM authenticated;
GRANT SELECT (id, user_id, kind, reason, ends_at, created_at, acknowledged_at)
    ON public.account_sanctions TO authenticated;

-- 2.3 Contrôles à la création (version de la migration 20261128120000, complétée) :
--     champs serveur forcés, conversation rattachée automatiquement.
CREATE OR REPLACE FUNCTION public.prepare_report()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') THEN
        NEW.status := 'open';
        NEW.resolution := NULL;
        NEW.resolution_reason := NULL;
        NEW.handled_by := NULL;
        NEW.handled_at := NULL;
        NEW.taken_by := NULL;
        NEW.taken_at := NULL;
        NEW.conversation_id := NULL;
        NEW.created_at := NOW();
        NEW.details := NULLIF(btrim(COALESCE(NEW.details, '')), '');

        IF NEW.reason = 'other' AND NEW.details IS NULL THEN
            RAISE EXCEPTION 'KAREA_REPORT_DETAILS_REQUIRED';
        END IF;

        -- L'appel cité doit concerner les deux personnes
        IF NEW.call_session_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public.call_sessions cs
            WHERE cs.id = NEW.call_session_id
              AND ((cs.caller_id = NEW.reporter_id AND cs.receiver_id = NEW.reported_id)
                OR (cs.caller_id = NEW.reported_id AND cs.receiver_id = NEW.reporter_id))
        ) THEN
            NEW.call_session_id := NULL;
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.reports r
            WHERE r.reporter_id = NEW.reporter_id AND r.reported_id = NEW.reported_id AND r.status = 'open'
        ) THEN
            RAISE EXCEPTION 'KAREA_REPORT_DUPLICATE';
        END IF;

        IF (SELECT count(*) FROM public.reports r
            WHERE r.reporter_id = NEW.reporter_id AND r.created_at > NOW() - INTERVAL '1 hour') >= 10 THEN
            RAISE EXCEPTION 'KAREA_REPORT_RATE_LIMIT';
        END IF;
    END IF;

    -- Conversation entre les deux personnes (s'il y en a une) : conservée jusqu'au traitement
    IF NEW.conversation_id IS NULL AND NEW.reporter_id IS NOT NULL THEN
        SELECT c.id INTO NEW.conversation_id
        FROM public.conversations c
        WHERE (c.man_id = NEW.reporter_id AND c.woman_id = NEW.reported_id)
           OR (c.man_id = NEW.reported_id AND c.woman_id = NEW.reporter_id)
        LIMIT 1;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_report() FROM PUBLIC, anon, authenticated;

-- 2.4 Avertissement automatique à chaque signalement (jamais de suspension ni de bannissement)
CREATE OR REPLACE FUNCTION public.report_auto_warning()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sanction_id UUID;
    v_label TEXT := CASE NEW.reason
        WHEN 'nudity' THEN 'nudité non désirée'
        WHEN 'harassment' THEN 'insultes ou harcèlement'
        WHEN 'fake_profile' THEN 'faux profil'
        WHEN 'minor' THEN 'mineur'
        WHEN 'scam' THEN 'arnaque'
        ELSE 'autre'
    END;
BEGIN
    IF NEW.status <> 'open' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.account_sanctions (user_id, kind, reason, report_id, created_by)
    VALUES (NEW.reported_id, 'warning', 'Avertissement automatique : signalement reçu (' || v_label || ').', NEW.id, NULL)
    RETURNING id INTO v_sanction_id;

    -- Journal : action du système (ni l'admin ni l'auteur du signalement n'y apparaissent)
    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    VALUES (NULL, 'Système (automatique)', 'auto_warning', NEW.reported_id, public._account_label(NEW.reported_id),
            'Avertissement automatique après un signalement',
            jsonb_build_object('report_id', NEW.id, 'report_reason', NEW.reason, 'sanction_id', v_sanction_id));

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.report_auto_warning() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_report_auto_warning ON public.reports;
CREATE TRIGGER trg_report_auto_warning
AFTER INSERT ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.report_auto_warning();

-- 2.5 Statut de mon compte (version de la migration 20261128120000, complétée) :
--     un avertissement automatique indique le motif du signalement (traduit dans l'appli).
CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_sanction public.account_sanctions;
    v_warning public.account_sanctions;
    v_status TEXT := 'active';
    v_report_reason TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('status', 'active');
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
    IF v_profile.id IS NULL THEN
        RETURN jsonb_build_object('status', 'active');
    END IF;

    IF v_profile.account_status = 'banned' THEN
        v_status := 'banned';
    ELSIF v_profile.account_status = 'suspended'
          AND (v_profile.suspended_until IS NULL OR v_profile.suspended_until > NOW()) THEN
        v_status := 'suspended';
    END IF;

    IF v_status <> 'active' THEN
        SELECT * INTO v_sanction FROM public.account_sanctions
        WHERE user_id = v_uid AND kind IN ('suspension', 'ban')
        ORDER BY created_at DESC LIMIT 1;
    END IF;

    -- Les avertissements annulés (kind = 'warning_cancelled') ne sont plus affichés
    SELECT * INTO v_warning FROM public.account_sanctions
    WHERE user_id = v_uid AND kind = 'warning' AND acknowledged_at IS NULL
    ORDER BY created_at DESC LIMIT 1;

    IF v_warning.id IS NOT NULL AND v_warning.created_by IS NULL AND v_warning.report_id IS NOT NULL THEN
        SELECT r.reason INTO v_report_reason FROM public.reports r WHERE r.id = v_warning.report_id;
    END IF;

    RETURN jsonb_build_object(
        'status', v_status,
        'until', CASE WHEN v_status = 'suspended' THEN v_profile.suspended_until END,
        'reason', v_sanction.reason,
        'warning', CASE WHEN v_warning.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', v_warning.id, 'reason', v_warning.reason, 'created_at', v_warning.created_at,
            'automatic', v_report_reason IS NOT NULL, 'report_reason', v_report_reason) END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_account_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_account_status() TO authenticated;

-- 2.6 « À étudier » : nombre de personnes différentes ayant signalé ce membre (rejetés exclus).
--     Un signalement dont l'auteur a supprimé son compte compte pour une personne.
CREATE OR REPLACE FUNCTION public._report_reporters(p_user_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT count(DISTINCT COALESCE(r.reporter_id::TEXT, r.id::TEXT))::INTEGER
    FROM public.reports r
    WHERE r.reported_id = p_user_id AND r.status <> 'dismissed';
$$;

REVOKE ALL ON FUNCTION public._config_numeric(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._report_review_threshold() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._message_retention_days() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._report_reporters(UUID) FROM PUBLIC, anon, authenticated;

-- 2.7 Liste des signalements : « Mineur » non traités d'abord, puis dossiers « À étudier », puis les plus récents
DROP FUNCTION IF EXISTS public.admin_list_reports(TEXT, INTEGER, INTEGER);

CREATE FUNCTION public.admin_list_reports(
    p_status TEXT DEFAULT 'open',
    p_limit INTEGER DEFAULT 30,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    reason TEXT,
    details TEXT,
    status TEXT,
    stage TEXT,
    resolution TEXT,
    resolution_reason TEXT,
    created_at TIMESTAMPTZ,
    taken_at TIMESTAMPTZ,
    taken_by_label TEXT,
    handled_at TIMESTAMPTZ,
    handled_by_label TEXT,
    call_session_id UUID,
    call_type TEXT,
    call_started_at TIMESTAMPTZ,
    call_duration_seconds INTEGER,
    conversation_id UUID,
    conversation_messages BIGINT,
    conversation_held BOOLEAN,
    reporter_id UUID,
    reporter_name TEXT,
    reporter_avatar TEXT,
    reporter_gender TEXT,
    reported_id UUID,
    reported_name TEXT,
    reported_avatar TEXT,
    reported_gender TEXT,
    reported_account_status TEXT,
    reported_open_reports BIGINT,
    reported_reporters INTEGER,
    review_threshold INTEGER,
    to_review BOOLEAN,
    auto_warning TEXT,
    total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_filter TEXT := lower(COALESCE(NULLIF(btrim(p_status), ''), 'open'));
    v_threshold INTEGER := public._report_review_threshold();
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_filter NOT IN ('new', 'in_progress', 'open', 'resolved', 'dismissed', 'all') THEN
        v_filter := 'open';
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT r.*, public._report_reporters(r.reported_id) AS reporters
        FROM public.reports r
        WHERE v_filter = 'all'
           OR (v_filter = 'open' AND r.status = 'open')
           OR (v_filter = 'new' AND r.status = 'open' AND r.taken_at IS NULL)
           OR (v_filter = 'in_progress' AND r.status = 'open' AND r.taken_at IS NOT NULL)
           OR (v_filter IN ('resolved', 'dismissed') AND r.status = v_filter)
    )
    SELECT b.id, b.reason, b.details, b.status,
           CASE WHEN b.status = 'open' AND b.taken_at IS NULL THEN 'new'
                WHEN b.status = 'open' THEN 'in_progress'
                ELSE b.status END,
           b.resolution, b.resolution_reason, b.created_at,
           b.taken_at, public._account_label(b.taken_by),
           b.handled_at, public._account_label(b.handled_by),
           b.call_session_id, cs.call_type::TEXT, cs.started_at, cs.duration_seconds::INTEGER,
           b.conversation_id,
           (SELECT count(*) FROM public.messages m WHERE m.conversation_id = b.conversation_id),
           (b.status = 'open' AND b.conversation_id IS NOT NULL),
           b.reporter_id, rp.first_name, rp.avatar_url, rp.gender::TEXT,
           b.reported_id, tp.first_name, tp.avatar_url, tp.gender::TEXT,
           CASE
               WHEN tp.account_status = 'banned' THEN 'banned'
               WHEN tp.account_status = 'suspended' AND (tp.suspended_until IS NULL OR tp.suspended_until > NOW()) THEN 'suspended'
               ELSE 'active'
           END,
           (SELECT count(*) FROM public.reports o WHERE o.reported_id = b.reported_id AND o.status = 'open'),
           b.reporters,
           v_threshold,
           (b.status = 'open' AND b.reporters >= v_threshold),
           (SELECT s.kind FROM public.account_sanctions s
            WHERE s.report_id = b.id AND s.created_by IS NULL AND s.kind IN ('warning', 'warning_cancelled')
            ORDER BY s.created_at LIMIT 1),
           count(*) OVER ()
    FROM base b
    LEFT JOIN public.profiles rp ON rp.id = b.reporter_id
    JOIN public.profiles tp ON tp.id = b.reported_id
    LEFT JOIN public.call_sessions cs ON cs.id = b.call_session_id
    ORDER BY (b.status = 'open' AND b.reason = 'minor') DESC,
             (b.status = 'open' AND b.reporters >= v_threshold) DESC,
             b.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

-- 2.8 Prendre en charge un signalement (statut « En cours »)
CREATE OR REPLACE FUNCTION public.admin_take_report(p_report_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_report public.reports;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
    IF v_report.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_REPORT_NOT_FOUND';
    END IF;
    IF v_report.status <> 'open' THEN
        RAISE EXCEPTION 'KAREA_REPORT_ALREADY_HANDLED';
    END IF;

    UPDATE public.reports SET taken_by = auth.uid(), taken_at = NOW() WHERE id = p_report_id;

    PERFORM public._admin_log('take_report', v_report.reported_id, NULL,
        jsonb_strip_nulls(jsonb_build_object('report_id', p_report_id, 'report_reason', v_report.reason,
            'previous', public._account_label(v_report.taken_by))));

    RETURN jsonb_build_object('stage', 'in_progress', 'taken_at', NOW());
END;
$$;

-- 2.9 Traiter un signalement : motif OBLIGATOIRE pour toute décision.
--     Rejeter annule l'avertissement automatique ; avertir / suspendre / bannir passe par
--     admin_set_account_status (étape 2). Jamais de décision automatique.
CREATE OR REPLACE FUNCTION public.admin_handle_report(
    p_report_id UUID,
    p_action TEXT,
    p_reason TEXT DEFAULT NULL,
    p_days INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_report public.reports;
    v_result JSONB := '{}'::JSONB;
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_cancelled INTEGER := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_report FROM public.reports WHERE id = p_report_id FOR UPDATE;
    IF v_report.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_REPORT_NOT_FOUND';
    END IF;
    IF v_report.status <> 'open' THEN
        RAISE EXCEPTION 'KAREA_REPORT_ALREADY_HANDLED';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('dismiss', 'resolve', 'warn', 'suspend', 'ban') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    IF p_action IN ('warn', 'suspend', 'ban') THEN
        v_result := public.admin_set_account_status(v_report.reported_id, p_action, v_reason, p_days, p_report_id);
    END IF;

    IF p_action = 'dismiss' THEN
        UPDATE public.account_sanctions
        SET kind = 'warning_cancelled', cancelled_at = NOW(), cancelled_by = auth.uid(), cancel_reason = v_reason
        WHERE report_id = p_report_id AND kind = 'warning' AND created_by IS NULL;
        GET DIAGNOSTICS v_cancelled = ROW_COUNT;
    END IF;

    UPDATE public.reports
    SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END,
        resolution = p_action,
        resolution_reason = v_reason,
        handled_by = auth.uid(),
        handled_at = NOW(),
        taken_by = COALESCE(taken_by, auth.uid()),
        taken_at = COALESCE(taken_at, NOW())
    WHERE id = p_report_id;

    PERFORM public._admin_log(CASE WHEN p_action = 'dismiss' THEN 'dismiss_report' ELSE 'resolve_report' END,
        v_report.reported_id, v_reason,
        jsonb_build_object('report_id', p_report_id, 'report_reason', v_report.reason, 'action', p_action,
            'auto_warning_cancelled', v_cancelled > 0));

    RETURN v_result || jsonb_build_object(
        'report_status', CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END,
        'auto_warning_cancelled', v_cancelled > 0);
END;
$$;

-- 2.10 Conversation concernée par un signalement (chaque consultation est notée au journal)
CREATE OR REPLACE FUNCTION public.admin_get_report_conversation(p_report_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_report public.reports;
    v_conv public.conversations;
    v_count BIGINT := 0;
    v_messages JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_report FROM public.reports WHERE id = p_report_id;
    IF v_report.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_REPORT_NOT_FOUND';
    END IF;
    IF v_report.conversation_id IS NOT NULL THEN
        SELECT * INTO v_conv FROM public.conversations WHERE id = v_report.conversation_id;
    END IF;
    IF v_conv.id IS NULL THEN
        RETURN jsonb_build_object('available', false);
    END IF;

    SELECT count(*) INTO v_count FROM public.messages WHERE conversation_id = v_conv.id;

    -- Les 300 derniers messages, du plus ancien au plus récent
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', m.id,
               'sender_id', m.sender_id,
               'content', m.content,
               'message_type', COALESCE(to_jsonb(m)->>'message_type', 'text'),
               'gift', CASE WHEN g.id IS NULL THEN NULL ELSE jsonb_build_object('name', g.name, 'emoji', g.emoji, 'price', g.price) END,
               'created_at', m.created_at
           ) ORDER BY m.created_at NULLS FIRST), '[]'::JSONB)
    INTO v_messages
    FROM (
        SELECT * FROM public.messages
        WHERE conversation_id = v_conv.id
        ORDER BY created_at DESC NULLS LAST
        LIMIT 300
    ) m
    LEFT JOIN public.gifts g ON g.id = (to_jsonb(m)->>'gift_id')::UUID;

    PERFORM public._admin_log('view_report_conversation', v_report.reported_id, NULL,
        jsonb_build_object('report_id', p_report_id, 'conversation_id', v_conv.id, 'messages', v_count));

    RETURN jsonb_build_object(
        'available', true,
        'conversation_id', v_conv.id,
        'man', jsonb_build_object('id', v_conv.man_id, 'name', (SELECT first_name FROM public.profiles WHERE id = v_conv.man_id)),
        'woman', jsonb_build_object('id', v_conv.woman_id, 'name', (SELECT first_name FROM public.profiles WHERE id = v_conv.woman_id)),
        'messages', v_messages,
        'messages_count', v_count,
        'held', v_report.status = 'open',
        'retention_days', public._message_retention_days()
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. CONSERVATION DES MESSAGES : SUPPRESSION AUTOMATIQUE APRÈS N JOURS
--    (N = message_retention_days dans app_config, 7 par défaut).
--    Les conversations liées à un signalement non traité sont gardées jusqu'au traitement.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_messages()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := public._message_retention_days();
    v_count INTEGER := 0;
BEGIN
    IF v_days IS NULL OR v_days < 1 THEN
        RETURN 0;
    END IF;

    DELETE FROM public.messages m
    WHERE m.created_at < NOW() - make_interval(days => v_days)
      AND NOT EXISTS (
          SELECT 1 FROM public.reports r
          WHERE r.conversation_id = m.conversation_id AND r.status = 'open'
      );
    GET DIAGNOSTICS v_count = ROW_COUNT;

    IF v_count > 0 THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (automatique)', 'purge_messages', NULL, NULL,
                'Suppression automatique des messages de plus de ' || v_days || ' jours',
                jsonb_build_object('messages', v_count, 'days', v_days));
    END IF;

    RETURN v_count;
END;
$$;

-- Réservée au système (tâche planifiée) : aucun membre ni admin ne l'appelle depuis l'appli
REVOKE ALL ON FUNCTION public.purge_expired_messages() FROM PUBLIC, anon, authenticated;

-- La tâche quotidienne existe-t-elle ? (faux si pg_cron n'est pas activé)
CREATE OR REPLACE FUNCTION public._message_purge_scheduled()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_found BOOLEAN := FALSE;
BEGIN
    IF to_regclass('cron.job') IS NULL THEN
        RETURN FALSE;
    END IF;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM cron.job WHERE jobname = ''karea_purge_messages'' AND active)' INTO v_found;
    RETURN v_found;
EXCEPTION WHEN OTHERS THEN
    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public._message_purge_scheduled() FROM PUBLIC, anon, authenticated;

-- Tâche quotidienne à 03:17 (UTC). Si pg_cron n'est pas activé : activez-le dans
-- Supabase > Database > Extensions (pg_cron), puis ré-exécutez ce fichier.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        EXECUTE 'SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = ''karea_purge_messages''';
        EXECUTE 'SELECT cron.schedule(''karea_purge_messages'', ''17 3 * * *'', ''SELECT public.purge_expired_messages()'')';
        RAISE NOTICE 'Suppression automatique des messages planifiée chaque jour à 03:17 (UTC).';
    ELSE
        RAISE NOTICE 'pg_cron n''est pas activé : la suppression automatique des messages n''est PAS planifiée.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. FINANCES (en dollars US)
-- ------------------------------------------------------------------------------
-- Les cadeaux créent deux lignes (gift_sent / gift_received) : une seule est comptée.
-- Marge : ESTIMÉE tant qu'aucun achat n'est enregistré (fourchette selon le prix d'un token
-- dans les packs actifs en USD). Dès qu'une table public.token_purchases avec une colonne
-- amount_usd existera, la marge RÉELLE (achats − gains des femmes × taux de retrait) est calculée.
CREATE OR REPLACE FUNCTION public.admin_finance_stats(p_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days INTEGER := CASE WHEN p_days = 7 THEN 7 ELSE 30 END;
    v_today TIMESTAMPTZ := date_trunc('day', NOW());
    v_start TIMESTAMPTZ := date_trunc('day', NOW()) - make_interval(days => (CASE WHEN p_days = 7 THEN 7 ELSE 30 END) - 1);
    v_rate NUMERIC := public._config_numeric('withdrawal_rate_usd');
    v_price_min NUMERIC;
    v_price_max NUMERIC;
    v_total JSONB;
    v_period JSONB;
    v_series JSONB;
    v_circulation JSONB;
    v_cash JSONB;
    v_cash_history JSONB;
    v_female_tokens NUMERIC := 0;
    v_spent_total NUMERIC := 0;
    v_spent_period NUMERIC := 0;
    v_earned_total NUMERIC := 0;
    v_earned_period NUMERIC := 0;
    v_mode TEXT := 'estimate';
    v_revenue_total NUMERIC;
    v_revenue_period NUMERIC;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_rate IS NOT NULL AND v_rate <= 0 THEN
        v_rate := NULL;
    END IF;

    SELECT min(price / tokens), max(price / tokens)
    INTO v_price_min, v_price_max
    FROM public.token_packs
    WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD';

    -- Totaux depuis le début et sur la période
    SELECT
        jsonb_build_object(
            'spent_calls', COALESCE(sum(amount) FILTER (WHERE type LIKE 'call%' OR type LIKE 'hasard%'), 0),
            'spent_gifts', COALESCE(sum(amount) FILTER (WHERE type IN ('gift', 'gift_sent')), 0),
            'spent_unlocks', COALESCE(sum(amount) FILTER (WHERE type = 'unlock'), 0),
            'earned', COALESCE(sum(payee_earnings) FILTER (WHERE type LIKE 'call%' OR type LIKE 'hasard%' OR type IN ('gift', 'gift_sent', 'unlock')), 0),
            'admin_added', COALESCE(sum(amount) FILTER (WHERE type = 'admin_credit'), 0),
            'admin_removed', COALESCE(sum(amount) FILTER (WHERE type = 'admin_debit'), 0),
            'bonus', COALESCE(sum(amount) FILTER (WHERE type = 'daily_bonus'), 0)
        ),
        jsonb_build_object(
            'spent_calls', COALESCE(sum(amount) FILTER (WHERE (type LIKE 'call%' OR type LIKE 'hasard%') AND created_at >= v_start), 0),
            'spent_gifts', COALESCE(sum(amount) FILTER (WHERE type IN ('gift', 'gift_sent') AND created_at >= v_start), 0),
            'spent_unlocks', COALESCE(sum(amount) FILTER (WHERE type = 'unlock' AND created_at >= v_start), 0),
            'earned', COALESCE(sum(payee_earnings) FILTER (WHERE (type LIKE 'call%' OR type LIKE 'hasard%' OR type IN ('gift', 'gift_sent', 'unlock')) AND created_at >= v_start), 0),
            'admin_added', COALESCE(sum(amount) FILTER (WHERE type = 'admin_credit' AND created_at >= v_start), 0),
            'admin_removed', COALESCE(sum(amount) FILTER (WHERE type = 'admin_debit' AND created_at >= v_start), 0),
            'bonus', COALESCE(sum(amount) FILTER (WHERE type = 'daily_bonus' AND created_at >= v_start), 0)
        )
    INTO v_total, v_period
    FROM public.transactions;

    v_spent_total := (v_total->>'spent_calls')::NUMERIC + (v_total->>'spent_gifts')::NUMERIC + (v_total->>'spent_unlocks')::NUMERIC;
    v_spent_period := (v_period->>'spent_calls')::NUMERIC + (v_period->>'spent_gifts')::NUMERIC + (v_period->>'spent_unlocks')::NUMERIC;
    v_earned_total := (v_total->>'earned')::NUMERIC;
    v_earned_period := (v_period->>'earned')::NUMERIC;

    -- Courbes par jour
    WITH days AS (
        SELECT generate_series(v_start, v_today, INTERVAL '1 day') AS d
    ), tx AS (
        SELECT date_trunc('day', t.created_at) AS d,
               sum(t.amount) FILTER (WHERE t.type LIKE 'call%' OR t.type LIKE 'hasard%') AS calls,
               sum(t.amount) FILTER (WHERE t.type IN ('gift', 'gift_sent')) AS gifts,
               sum(t.amount) FILTER (WHERE t.type = 'unlock') AS unlocks,
               sum(t.payee_earnings) FILTER (WHERE t.type LIKE 'call%' OR t.type LIKE 'hasard%' OR t.type IN ('gift', 'gift_sent', 'unlock')) AS earned,
               sum(t.amount) FILTER (WHERE t.type = 'admin_credit') AS admin_added
        FROM public.transactions t
        WHERE t.created_at >= v_start
        GROUP BY 1
    )
    SELECT jsonb_agg(jsonb_build_object(
               'day', to_char(days.d, 'YYYY-MM-DD'),
               'spent_calls', COALESCE(tx.calls, 0),
               'spent_gifts', COALESCE(tx.gifts, 0),
               'spent_unlocks', COALESCE(tx.unlocks, 0),
               'earned', COALESCE(tx.earned, 0),
               'admin_added', COALESCE(tx.admin_added, 0)
           ) ORDER BY days.d)
    INTO v_series
    FROM days
    LEFT JOIN tx ON tx.d = days.d;

    -- Tokens en circulation
    SELECT
        COALESCE(sum(earned_tokens) FILTER (WHERE gender = 'female'), 0),
        jsonb_build_object(
            'men_balance', COALESCE(sum(token_balance) FILTER (WHERE gender = 'male'), 0),
            'women_earned', COALESCE(sum(earned_tokens) FILTER (WHERE gender = 'female'), 0),
            'women_balance', COALESCE(sum(token_balance) FILTER (WHERE gender = 'female'), 0),
            'other_balance', COALESCE(sum(token_balance) FILTER (WHERE gender IS NULL OR gender NOT IN ('male', 'female')), 0)
        )
    INTO v_female_tokens, v_circulation
    FROM public.profiles;

    -- Argent disponible : dernière saisie + historique
    SELECT jsonb_build_object('amount_usd', amount_usd, 'note', note, 'updated_at', created_at, 'updated_by', created_by_label)
    INTO v_cash
    FROM public.admin_cash_balance
    ORDER BY created_at DESC
    LIMIT 1;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'id', h.id, 'amount_usd', h.amount_usd, 'note', h.note,
               'created_at', h.created_at, 'created_by', h.created_by_label) ORDER BY h.created_at DESC), '[]'::JSONB)
    INTO v_cash_history
    FROM (SELECT * FROM public.admin_cash_balance ORDER BY created_at DESC LIMIT 100) h;

    -- Marge réelle : uniquement quand les achats seront enregistrés (table et colonne présentes)
    IF to_regclass('public.token_purchases') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'token_purchases' AND column_name = 'amount_usd'
    ) THEN
        BEGIN
            EXECUTE 'SELECT COALESCE(sum(amount_usd), 0), COALESCE(sum(amount_usd) FILTER (WHERE created_at >= $1), 0)
                     FROM public.token_purchases'
            INTO v_revenue_total, v_revenue_period USING v_start;
            v_mode := 'real';
        EXCEPTION WHEN undefined_column THEN
            v_mode := 'estimate';
        END;
    END IF;

    RETURN jsonb_build_object(
        'generated_at', NOW(),
        'days', v_days,
        'debt', jsonb_build_object(
            'female_tokens', v_female_tokens,
            'rate_usd', v_rate,
            'amount_usd', CASE WHEN v_rate IS NOT NULL THEN round(v_female_tokens * v_rate, 2) END
        ),
        'margin', jsonb_build_object(
            'mode', v_mode,
            'available', v_rate IS NOT NULL AND (v_mode = 'real' OR v_price_min IS NOT NULL),
            'price_per_token_min', v_price_min,
            'price_per_token_max', v_price_max,
            'rate_usd', v_rate,
            'period', jsonb_build_object(
                'spent_tokens', v_spent_period,
                'earned_tokens', v_earned_period,
                'min_usd', round(v_spent_period * v_price_min - v_earned_period * v_rate, 2),
                'max_usd', round(v_spent_period * v_price_max - v_earned_period * v_rate, 2),
                'revenue_usd', v_revenue_period,
                'real_usd', round(v_revenue_period - v_earned_period * v_rate, 2)
            ),
            'total', jsonb_build_object(
                'spent_tokens', v_spent_total,
                'earned_tokens', v_earned_total,
                'min_usd', round(v_spent_total * v_price_min - v_earned_total * v_rate, 2),
                'max_usd', round(v_spent_total * v_price_max - v_earned_total * v_rate, 2),
                'revenue_usd', v_revenue_total,
                'real_usd', round(v_revenue_total - v_earned_total * v_rate, 2)
            )
        ),
        'cash', v_cash,
        'cash_history', v_cash_history,
        'circulation', v_circulation,
        'totals', v_total,
        'period', v_period,
        'series', COALESCE(v_series, '[]'::JSONB)
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RÉGLAGES (rôle « admin » uniquement, jamais « moderateur »)
-- ------------------------------------------------------------------------------
-- Vérification stricte du rôle, indépendante de is_admin() (qui pourra s'élargir plus tard)
CREATE OR REPLACE FUNCTION public._is_full_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'admin');
$$;

-- Prix minimum payé pour un token (pack actif en USD le moins cher par token)
CREATE OR REPLACE FUNCTION public._min_pack_price_per_token()
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT min(price / tokens) FROM public.token_packs
    WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD';
$$;

-- Contrôle anti-perte : sur chaque token dépensé par un homme, la femme reçoit au plus
-- (part en %) × taux de retrait ; ce montant doit rester INFÉRIEUR au prix minimum payé pour ce token.
-- La part retenue est la plus haute des trois : appels directs, cadeaux, appels Hasard.
DROP FUNCTION IF EXISTS public._pricing_safety(NUMERIC, NUMERIC, NUMERIC, NUMERIC);
CREATE OR REPLACE FUNCTION public._pricing_safety(p_call_pct NUMERIC, p_gift_pct NUMERIC, p_rate NUMERIC, p_min_price NUMERIC, p_hasard_pct NUMERIC DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_pct NUMERIC := GREATEST(COALESCE(p_call_pct, 0), COALESCE(p_gift_pct, 0), COALESCE(p_hasard_pct, 0));
    v_woman NUMERIC;
    v_margin NUMERIC;
BEGIN
    IF p_rate IS NULL OR p_rate <= 0 OR p_min_price IS NULL OR p_min_price <= 0 THEN
        RETURN jsonb_build_object('evaluable', false, 'safe', true,
            'call_pct', p_call_pct, 'gift_pct', p_gift_pct, 'hasard_pct', p_hasard_pct, 'rate_usd', p_rate, 'min_price_per_token', p_min_price);
    END IF;
    v_woman := v_pct / 100.0 * p_rate;
    v_margin := p_min_price - v_woman;
    RETURN jsonb_build_object(
        'evaluable', true,
        'safe', v_margin > 0,
        'call_pct', p_call_pct,
        'gift_pct', p_gift_pct,
        'hasard_pct', p_hasard_pct,
        'rate_usd', p_rate,
        'min_price_per_token', round(p_min_price, 6),
        'woman_usd_per_token', round(v_woman, 6),
        'margin_usd_per_token', round(v_margin, 6),
        'margin_pct', round(v_margin / p_min_price * 100, 1)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public._current_pricing_safety()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public._pricing_safety(
        public._config_numeric('female_share_percentage'),
        public._config_numeric('gift_female_share_percent'),
        public._config_numeric('withdrawal_rate_usd'),
        public._min_pack_price_per_token(),
        public._config_numeric('hasard_female_share_percentage'));
$$;

REVOKE ALL ON FUNCTION public._is_full_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._min_pack_price_per_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pricing_safety(NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._current_pricing_safety() FROM PUBLIC, anon, authenticated;

-- 5.1 Lecture de tous les réglages
CREATE OR REPLACE FUNCTION public.admin_get_settings()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN jsonb_build_object(
        'config', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                       'key', c.key, 'value', c.value, 'description', c.description, 'updated_at', c.updated_at
                   ) ORDER BY c.key), '[]'::JSONB) FROM public.app_config c),
        'packs', (SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.display_order, p.tokens), '[]'::JSONB) FROM public.token_packs p),
        'gifts', (SELECT COALESCE(jsonb_agg(to_jsonb(g) ORDER BY g.sort_order, g.price), '[]'::JSONB) FROM public.gifts g),
        'currencies', (SELECT COALESCE(jsonb_agg(to_jsonb(cc) ORDER BY cc.country_name), '[]'::JSONB) FROM public.country_currencies cc),
        'safety', public._current_pricing_safety(),
        'message_purge', jsonb_build_object(
            'scheduled', public._message_purge_scheduled(),
            'retention_days', public._message_retention_days())
    );
END;
$$;

-- 5.2 Modifier une valeur de app_config (clé existante, même type de valeur)
CREATE OR REPLACE FUNCTION public.admin_set_config(
    p_key TEXT,
    p_value JSONB,
    p_reason TEXT DEFAULT NULL,
    p_dry_run BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.app_config;
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_type TEXT;
    v_num NUMERIC;
    v_min NUMERIC;
    v_max NUMERIC;
    v_default NUMERIC;
    v_call_pct NUMERIC := public._config_numeric('female_share_percentage');
    v_gift_pct NUMERIC := public._config_numeric('gift_female_share_percent');
    v_hasard_pct NUMERIC := public._config_numeric('hasard_female_share_percentage');
    v_rate NUMERIC := public._config_numeric('withdrawal_rate_usd');
    v_safety JSONB;
    v_platform_before JSONB;
    v_platform_after JSONB;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.app_config WHERE key = p_key FOR UPDATE;
    IF v_row.key IS NULL THEN
        RAISE EXCEPTION 'KAREA_SETTING_NOT_FOUND';
    END IF;
    IF p_key = 'platform_share_percentage' THEN
        RAISE EXCEPTION 'KAREA_SETTING_DERIVED';
    END IF;
    IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Une valeur est obligatoire.';
    END IF;

    v_type := jsonb_typeof(p_value);
    IF v_type <> jsonb_typeof(v_row.value) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le type de valeur doit rester le même (' || jsonb_typeof(v_row.value) || ').';
    END IF;
    IF v_type IN ('object', 'array') AND length(p_value::TEXT) > 5000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Valeur trop longue.';
    END IF;
    IF v_type = 'string' AND char_length(p_value #>> '{}') > 500 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Texte trop long (500 caractères maximum).';
    END IF;

    IF v_type = 'number' THEN
        v_num := (p_value #>> '{}')::NUMERIC;

        IF p_key IN ('female_share_percentage', 'gift_female_share_percent', 'hasard_female_share_percentage') THEN
            IF v_num < 0 OR v_num > 100 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Un pourcentage doit être compris entre 0 et 100.';
            END IF;
        ELSIF p_key = 'withdrawal_rate_usd' THEN
            IF v_num <= 0 OR v_num >= 1000 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le taux de retrait doit être supérieur à 0.';
            END IF;
        ELSIF p_key IN ('default_call_price_per_minute', 'min_call_price_per_minute', 'max_call_price_per_minute', 'call_price_step') THEN
            IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100000 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Un tarif en tokens doit être un nombre entier d''au moins 1.';
            END IF;
            v_min := CASE WHEN p_key = 'min_call_price_per_minute' THEN v_num ELSE public._config_numeric('min_call_price_per_minute') END;
            v_max := CASE WHEN p_key = 'max_call_price_per_minute' THEN v_num ELSE public._config_numeric('max_call_price_per_minute') END;
            v_default := CASE WHEN p_key = 'default_call_price_per_minute' THEN v_num ELSE public._config_numeric('default_call_price_per_minute') END;
            IF v_min IS NOT NULL AND v_max IS NOT NULL AND v_min > v_max THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le tarif minimum ne peut pas dépasser le tarif maximum.';
            END IF;
            IF v_default IS NOT NULL AND ((v_min IS NOT NULL AND v_default < v_min) OR (v_max IS NOT NULL AND v_default > v_max)) THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le tarif de départ doit rester entre le minimum et le maximum.';
            END IF;
        ELSIF p_key = 'min_precall_seconds_required' THEN
            IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 3600 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre de secondes entier, de 0 à 3600.';
            END IF;
        ELSIF p_key IN ('hasard_price_per_minute', 'hasard_intro_price') THEN
            IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100000 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Un tarif Hasard en tokens doit être un nombre entier d''au moins 1.';
            END IF;
        ELSIF p_key = 'withdrawal_min_tokens' THEN
            IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 100000000 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de tokens, 0 ou plus.';
            END IF;
        ELSIF p_key = 'report_review_threshold' THEN
            IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de personnes, de 1 à 100.';
            END IF;
        ELSIF p_key = 'message_retention_days' THEN
            IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 3650 THEN
                RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre entier de jours, de 1 à 3650.';
            END IF;
        ELSIF v_num < 0 THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'La valeur ne peut pas être négative.';
        END IF;

        IF p_key = 'female_share_percentage' THEN v_call_pct := v_num; END IF;
        IF p_key = 'gift_female_share_percent' THEN v_gift_pct := v_num; END IF;
        IF p_key = 'hasard_female_share_percentage' THEN v_hasard_pct := v_num; END IF;
        IF p_key = 'withdrawal_rate_usd' THEN v_rate := v_num; END IF;
    END IF;

    v_safety := public._pricing_safety(v_call_pct, v_gift_pct, v_rate, public._min_pack_price_per_token(), v_hasard_pct);

    IF p_key = 'female_share_percentage' THEN
        SELECT value INTO v_platform_before FROM public.app_config WHERE key = 'platform_share_percentage';
        IF v_platform_before IS NOT NULL THEN
            v_platform_after := to_jsonb(100 - v_num);
        END IF;
    END IF;

    IF p_dry_run THEN
        RETURN jsonb_strip_nulls(jsonb_build_object(
            'key', p_key, 'before', v_row.value, 'after', p_value, 'changed', v_row.value IS DISTINCT FROM p_value,
            'platform_before', v_platform_before, 'platform_after', v_platform_after)) || jsonb_build_object('safety', v_safety);
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_row.value IS NOT DISTINCT FROM p_value THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;
    -- Seules les clés qui entrent dans le calcul anti-perte peuvent être refusées pour ce motif
    IF p_key IN ('female_share_percentage', 'gift_female_share_percent', 'hasard_female_share_percentage', 'withdrawal_rate_usd')
       AND NOT (v_safety->>'safe')::BOOLEAN THEN
        RAISE EXCEPTION 'KAREA_UNSAFE_PRICING';
    END IF;

    UPDATE public.app_config SET value = p_value, updated_at = NOW() WHERE key = p_key;
    -- Partage 40/60 : la part plateforme suit toujours la part des femmes
    IF v_platform_after IS NOT NULL THEN
        UPDATE public.app_config SET value = v_platform_after, updated_at = NOW() WHERE key = 'platform_share_percentage';
    END IF;

    PERFORM public._admin_log('update_setting', NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
        'table', 'app_config', 'key', p_key, 'before', v_row.value, 'after', p_value,
        'platform_before', v_platform_before, 'platform_after', v_platform_after)));

    RETURN jsonb_strip_nulls(jsonb_build_object('key', p_key, 'before', v_row.value, 'after', p_value, 'platform_after', v_platform_after))
        || jsonb_build_object('safety', v_safety);
END;
$$;

-- 5.3 Créer ou modifier un pack de tokens (prix en dollars US ; un pack ne se supprime pas, il se désactive)
CREATE OR REPLACE FUNCTION public.admin_save_token_pack(
    p_id UUID,
    p_tokens INTEGER,
    p_price NUMERIC,
    p_is_popular BOOLEAN,
    p_display_order INTEGER,
    p_is_active BOOLEAN,
    p_reason TEXT DEFAULT NULL,
    p_dry_run BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old public.token_packs;
    v_new public.token_packs;
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_price NUMERIC := round(p_price, 2);
    v_currency TEXT := 'USD';
    v_min NUMERIC;
    v_safety JSONB;
    v_before JSONB;
    v_after JSONB;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    IF p_id IS NOT NULL THEN
        SELECT * INTO v_old FROM public.token_packs WHERE id = p_id FOR UPDATE;
        IF v_old.id IS NULL THEN
            RAISE EXCEPTION 'KAREA_SETTING_NOT_FOUND';
        END IF;
        v_currency := v_old.currency;
    END IF;

    IF p_tokens IS NULL OR p_tokens < 1 OR p_tokens > 10000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nombre de tokens invalide (1 à 10 000 000).';
    END IF;
    IF v_price IS NULL OR v_price <= 0 OR v_price > 100000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Prix invalide (en dollars, supérieur à 0).';
    END IF;
    IF EXISTS (SELECT 1 FROM public.token_packs WHERE tokens = p_tokens AND (p_id IS NULL OR id <> p_id)) THEN
        RAISE EXCEPTION 'KAREA_PACK_DUPLICATE';
    END IF;
    IF NOT COALESCE(p_is_active, TRUE) AND NOT EXISTS (
        SELECT 1 FROM public.token_packs WHERE is_active AND (p_id IS NULL OR id <> p_id)
    ) THEN
        RAISE EXCEPTION 'KAREA_LAST_ACTIVE_PACK';
    END IF;

    -- Prix minimum d'un token APRÈS la modification
    SELECT min(x) INTO v_min FROM (
        SELECT price / tokens AS x FROM public.token_packs
        WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD' AND (p_id IS NULL OR id <> p_id)
        UNION ALL
        SELECT v_price / p_tokens WHERE COALESCE(p_is_active, TRUE) AND upper(v_currency) = 'USD'
    ) t;
    v_safety := public._pricing_safety(public._config_numeric('female_share_percentage'),
        public._config_numeric('gift_female_share_percent'), public._config_numeric('withdrawal_rate_usd'), v_min,
        public._config_numeric('hasard_female_share_percentage'));

    v_before := CASE WHEN v_old.id IS NULL THEN NULL ELSE jsonb_build_object(
        'tokens', v_old.tokens, 'price', v_old.price, 'is_popular', v_old.is_popular,
        'display_order', v_old.display_order, 'is_active', v_old.is_active) END;
    v_after := jsonb_build_object(
        'tokens', p_tokens, 'price', v_price, 'is_popular', COALESCE(p_is_popular, FALSE),
        'display_order', COALESCE(p_display_order, 0), 'is_active', COALESCE(p_is_active, TRUE));

    IF p_dry_run THEN
        RETURN jsonb_build_object('before', v_before, 'after', v_after,
            'changed', v_before IS DISTINCT FROM v_after, 'safety', v_safety);
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_before IS NOT DISTINCT FROM v_after THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;
    IF NOT (v_safety->>'safe')::BOOLEAN THEN
        RAISE EXCEPTION 'KAREA_UNSAFE_PRICING';
    END IF;

    IF v_old.id IS NULL THEN
        INSERT INTO public.token_packs (tokens, price, currency, is_popular, display_order, is_active)
        VALUES (p_tokens, v_price, 'USD', COALESCE(p_is_popular, FALSE), COALESCE(p_display_order, 0), COALESCE(p_is_active, TRUE))
        RETURNING * INTO v_new;
    ELSE
        UPDATE public.token_packs
        SET tokens = p_tokens, price = v_price, is_popular = COALESCE(p_is_popular, FALSE),
            display_order = COALESCE(p_display_order, 0), is_active = COALESCE(p_is_active, TRUE)
        WHERE id = p_id
        RETURNING * INTO v_new;
    END IF;

    PERFORM public._admin_log('save_token_pack', NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
        'table', 'token_packs', 'id', v_new.id, 'created', v_old.id IS NULL, 'before', v_before, 'after', v_after)));

    RETURN jsonb_build_object('id', v_new.id, 'before', v_before, 'after', v_after, 'safety', v_safety);
END;
$$;

-- 5.4 Créer ou modifier un cadeau (prix en tokens ; un cadeau ne se supprime pas, il se désactive)
CREATE OR REPLACE FUNCTION public.admin_save_gift(
    p_id UUID,
    p_name TEXT,
    p_emoji TEXT,
    p_price NUMERIC,
    p_sort_order INTEGER,
    p_is_active BOOLEAN,
    p_reason TEXT DEFAULT NULL,
    p_dry_run BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old public.gifts;
    v_new_id UUID;
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_name TEXT := NULLIF(btrim(COALESCE(p_name, '')), '');
    v_emoji TEXT := NULLIF(btrim(COALESCE(p_emoji, '')), '');
    v_before JSONB;
    v_after JSONB;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    IF p_id IS NOT NULL THEN
        SELECT * INTO v_old FROM public.gifts WHERE id = p_id FOR UPDATE;
        IF v_old.id IS NULL THEN
            RAISE EXCEPTION 'KAREA_SETTING_NOT_FOUND';
        END IF;
    END IF;

    IF v_name IS NULL OR char_length(v_name) > 40 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nom du cadeau invalide (1 à 40 caractères).';
    END IF;
    IF v_emoji IS NULL OR char_length(v_emoji) > 16 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Emoji invalide.';
    END IF;
    IF p_price IS NULL OR p_price <> trunc(p_price) OR p_price < 1 OR p_price > 1000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Prix invalide : nombre entier de tokens, de 1 à 1 000 000.';
    END IF;

    v_before := CASE WHEN v_old.id IS NULL THEN NULL ELSE jsonb_build_object(
        'name', v_old.name, 'emoji', v_old.emoji, 'price', v_old.price,
        'sort_order', v_old.sort_order, 'is_active', v_old.is_active) END;
    v_after := jsonb_build_object(
        'name', v_name, 'emoji', v_emoji, 'price', p_price::BIGINT,
        'sort_order', COALESCE(p_sort_order, 0), 'is_active', COALESCE(p_is_active, TRUE));

    IF p_dry_run THEN
        RETURN jsonb_build_object('before', v_before, 'after', v_after,
            'changed', v_before IS DISTINCT FROM v_after, 'safety', public._current_pricing_safety());
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_before IS NOT DISTINCT FROM v_after THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    IF v_old.id IS NULL THEN
        INSERT INTO public.gifts (name, emoji, price, sort_order, is_active)
        VALUES (v_name, v_emoji, p_price, COALESCE(p_sort_order, 0), COALESCE(p_is_active, TRUE))
        RETURNING id INTO v_new_id;
    ELSE
        UPDATE public.gifts
        SET name = v_name, emoji = v_emoji, price = p_price, sort_order = COALESCE(p_sort_order, 0),
            is_active = COALESCE(p_is_active, TRUE)
        WHERE id = p_id
        RETURNING id INTO v_new_id;
    END IF;

    PERFORM public._admin_log('save_gift', NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
        'table', 'gifts', 'id', v_new_id, 'created', v_old.id IS NULL, 'before', v_before, 'after', v_after)));

    RETURN jsonb_build_object('id', v_new_id, 'before', v_before, 'after', v_after);
END;
$$;

-- 5.5 Créer ou modifier la monnaie d'un pays (taux = nombre d'unités locales pour 1 dollar)
CREATE OR REPLACE FUNCTION public.admin_save_country_currency(
    p_country_code TEXT,
    p_country_name TEXT,
    p_currency_code TEXT,
    p_currency_symbol TEXT,
    p_usd_rate NUMERIC,
    p_rounding_step INTEGER,
    p_reason TEXT DEFAULT NULL,
    p_dry_run BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code TEXT := upper(btrim(COALESCE(p_country_code, '')));
    v_name TEXT := NULLIF(btrim(COALESCE(p_country_name, '')), '');
    v_currency TEXT := upper(btrim(COALESCE(p_currency_code, '')));
    v_symbol TEXT := NULLIF(btrim(COALESCE(p_currency_symbol, '')), '');
    v_old public.country_currencies;
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_before JSONB;
    v_after JSONB;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    IF v_code !~ '^[A-Z]{2}$' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Code pays invalide (2 lettres, ex. CI).';
    END IF;
    IF v_name IS NULL OR char_length(v_name) > 60 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nom du pays invalide.';
    END IF;
    IF v_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Code de monnaie invalide (3 lettres, ex. XOF).';
    END IF;
    IF v_symbol IS NULL OR char_length(v_symbol) > 8 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Symbole invalide (1 à 8 caractères).';
    END IF;
    IF p_usd_rate IS NULL OR p_usd_rate <= 0 OR p_usd_rate >= 1000000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le taux doit être supérieur à 0 (unités locales pour 1 dollar).';
    END IF;
    IF v_currency = 'USD' AND p_usd_rate <> 1 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le dollar US vaut toujours 1.';
    END IF;
    IF p_rounding_step IS NULL OR p_rounding_step < 0 OR p_rounding_step > 1000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Arrondi invalide (0 = pas d''arrondi).';
    END IF;

    SELECT * INTO v_old FROM public.country_currencies WHERE country_code = v_code FOR UPDATE;
    v_before := CASE WHEN v_old.country_code IS NULL THEN NULL ELSE jsonb_build_object(
        'country_name', v_old.country_name, 'currency_code', v_old.currency_code, 'currency_symbol', v_old.currency_symbol,
        'usd_rate', v_old.usd_rate, 'rounding_step', v_old.rounding_step) END;
    v_after := jsonb_build_object(
        'country_name', v_name, 'currency_code', v_currency, 'currency_symbol', v_symbol,
        'usd_rate', p_usd_rate, 'rounding_step', p_rounding_step);

    IF p_dry_run THEN
        RETURN jsonb_build_object('country_code', v_code, 'before', v_before, 'after', v_after,
            'changed', v_before IS DISTINCT FROM v_after, 'safety', public._current_pricing_safety());
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF v_before IS NOT DISTINCT FROM v_after THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    INSERT INTO public.country_currencies (country_code, country_name, currency_code, currency_symbol, usd_rate, rounding_step, updated_at)
    VALUES (v_code, v_name, v_currency, v_symbol, p_usd_rate, p_rounding_step, NOW())
    ON CONFLICT (country_code) DO UPDATE SET
        country_name = EXCLUDED.country_name,
        currency_code = EXCLUDED.currency_code,
        currency_symbol = EXCLUDED.currency_symbol,
        usd_rate = EXCLUDED.usd_rate,
        rounding_step = EXCLUDED.rounding_step,
        updated_at = NOW();

    PERFORM public._admin_log('save_currency', NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
        'table', 'country_currencies', 'key', v_code, 'created', v_old.country_code IS NULL, 'before', v_before, 'after', v_after)));

    RETURN jsonb_build_object('country_code', v_code, 'before', v_before, 'after', v_after);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. DROITS : appelables par les membres connectés, mais chaque fonction refuse les non-admins
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_fn TEXT;
BEGIN
    FOREACH v_fn IN ARRAY ARRAY[
        'public.admin_list_reports(TEXT, INTEGER, INTEGER)',
        'public.admin_take_report(UUID)',
        'public.admin_handle_report(UUID, TEXT, TEXT, INTEGER)',
        'public.admin_get_report_conversation(UUID)',
        'public.admin_finance_stats(INTEGER)',
        'public.admin_get_settings()',
        'public.admin_set_config(TEXT, JSONB, TEXT, BOOLEAN)',
        'public.admin_save_token_pack(UUID, INTEGER, NUMERIC, BOOLEAN, INTEGER, BOOLEAN, TEXT, BOOLEAN)',
        'public.admin_save_gift(UUID, TEXT, TEXT, NUMERIC, INTEGER, BOOLEAN, TEXT, BOOLEAN)',
        'public.admin_save_country_currency(TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT, BOOLEAN)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_fn);
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 7. VÉRIFICATION
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'conversation_id') THEN
        RAISE EXCEPTION 'ERREUR : la colonne reports.conversation_id est absente.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_report_auto_warning' AND NOT tgisinternal) THEN
        RAISE EXCEPTION 'ERREUR : l''avertissement automatique n''est pas installé.';
    END IF;
    IF to_regprocedure('public.admin_finance_stats(integer)') IS NULL
       OR to_regprocedure('public.admin_get_settings()') IS NULL
       OR to_regprocedure('public.purge_expired_messages()') IS NULL THEN
        RAISE EXCEPTION 'ERREUR : fonctions de l''étape 3 manquantes.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : étape 3 du tableau de bord admin installée.';
END $$;

NOTIFY pgrst, 'reload schema';

-- Résumé affiché après l'exécution
SELECT
    (SELECT count(*) FROM public.reports WHERE status = 'open') AS signalements_non_traites,
    (SELECT count(DISTINCT conversation_id) FROM public.reports WHERE status = 'open' AND conversation_id IS NOT NULL) AS conversations_conservees,
    public._message_retention_days() AS conservation_messages_jours,
    public._message_purge_scheduled() AS suppression_auto_planifiee,
    public._report_review_threshold() AS seuil_a_etudier,
    (public._current_pricing_safety()->>'safe')::BOOLEAN AS tarifs_sans_perte,
    (public._current_pricing_safety()->>'margin_usd_per_token') AS marge_min_par_token_usd;
