-- ==============================================================================
-- KAREA - ANNONCES DE L'ÉQUIPE KAREA (fenêtre dans l'appli + notification)
-- Fichier : supabase/sql/annonces.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Deux tables nouvelles, fermées aux membres (tout passe par les fonctions) :
--     - announcements : une annonce (public : femmes, hommes ou tous ; texte dans les 7 langues,
--       le français obligatoire ; état brouillon, envoyée ou retirée ; nombres figés à l'envoi).
--     - announcement_views : qui a vu quelle annonce (« J'ai compris »), une ligne par personne.
--  2. Fonctions de l'appli (membre connecté) :
--     - get_my_announcement : la plus ancienne annonce envoyée, pas retirée, pas encore vue, qui la
--       concerne (son sexe, et un compte qui existait au moment de l'envoi). Rien sinon.
--     - mark_my_announcement_seen : « J'ai compris » (gardé par le serveur : plus jamais, même sur
--       un autre téléphone).
--  3. Fonctions de l'Admin › Annonces (rôle 'admin' seulement, vérifié par le serveur, journal admin) :
--     - admin_list_announcements : annonces, « vue par X sur Y », notifications, et pour un brouillon
--       le nombre de personnes et d'appareils qui la recevraient maintenant.
--     - admin_save_announcement : créer ou modifier un BROUILLON (rien n'est envoyé ; pas de motif).
--     - admin_send_announcement : envoyer (motif obligatoire, 3 caractères). Personnes concernées : le
--       bon sexe, compte non banni ni suspendu, compte créé avant l'envoi. Une notification par personne
--       qui a au moins un appareil abonné, même si elle a coupé les autres types (pas d'interrupteur
--       « Annonces » pour l'instant). Une annonce envoyée ne se modifie plus.
--     - admin_withdraw_announcement : retirer (motif obligatoire) : la fenêtre ne s'affiche plus pour
--       celles et ceux qui ne l'ont pas encore vue ; les notifications pas encore parties sont annulées.
--  4. Seul objet existant modifié : la liste des types de la file des notifications (contrainte
--     push_outbox_kind_check) reçoit 'announcement'. Le script s'arrête si cette liste n'est pas
--     exactement celle de notifications_push.sql (call, call_missed, message, withdrawal_paid, level_up).
--     Aucune fonction existante n'est modifiée (ni _push_enqueue, ni l'envoi, ni la facturation).
--  5. La première annonce (crédits : 100 crédits = 1 $) est ajoutée en BROUILLON, pour les femmes,
--     dans les 7 langues. Rien n'est envoyé par ce script : l'envoi se fait dans Admin › Annonces,
--     après la mise en ligne de l'appli.
--
-- Aucun token, aucun crédit, aucun prix, aucun cadeau, aucun retrait n'est touché.
-- Script ré-exécutable (la première annonce n'est jamais ajoutée deux fois, ni remise en brouillon).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
    v_count INTEGER;
    v_def TEXT;
    v_values TEXT[];
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'created_at'),
        ('profiles', 'account_status'), ('profiles', 'suspended_until'),
        ('push_subscriptions', 'user_id'), ('push_subscriptions', 'endpoint'), ('push_subscriptions', 'lang'),
        ('push_outbox', 'user_id'), ('push_outbox', 'kind'), ('push_outbox', 'data'), ('push_outbox', 'tag'),
        ('push_outbox', 'ref_id'), ('push_outbox', 'status'), ('push_outbox', 'expires_at'),
        ('admin_logs', 'action'), ('admin_logs', 'reason'), ('admin_logs', 'details')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public._is_full_admin()', 'public._account_label(uuid)',
                      'public._admin_log(text,uuid,text,jsonb)', 'public.is_account_restricted(uuid)',
                      'public._push_kick()']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    -- La file des notifications doit appeler le site à chaque ajout (déclencheur par instruction)
    IF NOT EXISTS (SELECT 1 FROM pg_trigger
                   WHERE tgname = 'trg_push_kick' AND tgrelid = 'public.push_outbox'::regclass
                     AND tgenabled <> 'D') THEN
        RAISE EXCEPTION 'Arrêt : déclencheur trg_push_kick absent ou coupé sur push_outbox. Rien n''a été modifié.';
    END IF;

    -- Liste des types de notifications : exactement celle de notifications_push.sql (ou déjà avec 'announcement')
    SELECT count(*) INTO v_count
    FROM pg_constraint c
    WHERE c.conrelid = 'public.push_outbox'::regclass AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ~ '\mkind\M';
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'Arrêt : % contraintes sur push_outbox.kind (1 attendue). Rien n''a été modifié.', v_count;
    END IF;
    SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_missing, v_def
    FROM pg_constraint c
    WHERE c.conrelid = 'public.push_outbox'::regclass AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ~ '\mkind\M';
    IF v_missing <> 'push_outbox_kind_check' THEN
        RAISE EXCEPTION 'Arrêt : la contrainte sur push_outbox.kind s''appelle % (push_outbox_kind_check attendue). Rien n''a été modifié.', v_missing;
    END IF;
    IF v_def !~ '^CHECK \(\(kind = ANY \(ARRAY\[' THEN
        RAISE EXCEPTION 'Arrêt : forme inattendue de push_outbox_kind_check (%). Rien n''a été modifié.', v_def;
    END IF;
    SELECT array_agg(m[1] ORDER BY m[1]) INTO v_values FROM regexp_matches(v_def, '''([a-z_]+)''', 'g') AS m;
    IF v_values IS DISTINCT FROM ARRAY['call', 'call_missed', 'level_up', 'message', 'withdrawal_paid']
       AND v_values IS DISTINCT FROM ARRAY['announcement', 'call', 'call_missed', 'level_up', 'message', 'withdrawal_paid'] THEN
        RAISE EXCEPTION 'Arrêt : types de notifications inattendus (%). Rien n''a été modifié.', v_def;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. FILE DES NOTIFICATIONS : le type 'announcement' est accepté (seul changement d'un objet existant)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.push_outbox'::regclass AND conname = 'push_outbox_kind_check'
                     AND pg_get_constraintdef(oid) LIKE '%''announcement''%') THEN
        ALTER TABLE public.push_outbox DROP CONSTRAINT push_outbox_kind_check;
        ALTER TABLE public.push_outbox ADD CONSTRAINT push_outbox_kind_check
            CHECK (kind IN ('call', 'call_missed', 'message', 'withdrawal_paid', 'level_up', 'announcement'));
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- 'female' : femmes, 'male' : hommes, 'all' : tout le monde
    audience TEXT NOT NULL CHECK (audience IN ('female', 'male', 'all')),
    -- Texte par langue de l'appli ({"fr": "...", "en": "...", ...}) ; le français sert aussi de secours
    body JSONB NOT NULL CHECK (jsonb_typeof(body) = 'object' AND body ? 'fr'),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    sent_at TIMESTAMPTZ,
    sent_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    withdrawn_at TIMESTAMPTZ,
    withdrawn_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    -- Figés à l'envoi : personnes concernées, personnes à qui une notification a été préparée
    recipient_count INTEGER,
    push_count INTEGER,
    CHECK ((status = 'draft') = (sent_at IS NULL)),
    CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_announcements_sent ON public.announcements (sent_at) WHERE status = 'sent';

COMMENT ON TABLE public.announcements IS
    'Annonces de l''équipe Karea (fenêtre dans l''appli + notification). Écriture seulement par les fonctions admin_*_announcement.';

CREATE TABLE IF NOT EXISTS public.announcement_views (
    announcement_id UUID NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_announcement_views_user ON public.announcement_views (user_id);

COMMENT ON TABLE public.announcement_views IS
    'Annonces : qui a vu quelle annonce (« J''ai compris »). Écriture seulement par mark_my_announcement_seen.';

-- Aucun accès direct depuis l'application
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcements FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.announcement_views FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. OUTILS INTERNES
-- ------------------------------------------------------------------------------
-- Langues de l'appli (même liste que src/lib/i18n/config.ts)
CREATE OR REPLACE FUNCTION public._announcement_langs()
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT ARRAY['fr', 'en', 'es', 'pt', 'ar', 'sw', 'mg']::TEXT[];
$$;

-- Texte nettoyé : seulement les 7 langues, espaces du début et de la fin retirés, langues vides
-- enlevées, 1000 caractères au plus par langue, français obligatoire.
CREATE OR REPLACE FUNCTION public._announcement_clean_body(p_body JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_out JSONB := '{}'::JSONB;
    v_key TEXT;
    v_val JSONB;
    v_text TEXT;
BEGIN
    IF p_body IS NULL OR jsonb_typeof(p_body) <> 'object' THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;
    FOR v_key, v_val IN SELECT e.key, e.value FROM jsonb_each(p_body) AS e LOOP
        IF NOT (v_key = ANY (public._announcement_langs())) THEN
            RAISE EXCEPTION 'KAREA_INVALID_VALUE' USING DETAIL = v_key;
        END IF;
        IF jsonb_typeof(v_val) = 'null' THEN
            CONTINUE;
        END IF;
        IF jsonb_typeof(v_val) <> 'string' THEN
            RAISE EXCEPTION 'KAREA_INVALID_VALUE' USING DETAIL = v_key;
        END IF;
        v_text := regexp_replace(v_val #>> '{}', E'\r\n?', E'\n', 'g');
        v_text := regexp_replace(v_text, '^\s+|\s+$', '', 'g');
        IF v_text = '' THEN
            CONTINUE;
        END IF;
        IF char_length(v_text) > 1000 THEN
            RAISE EXCEPTION 'KAREA_ANNOUNCEMENT_TOO_LONG' USING DETAIL = v_key;
        END IF;
        v_out := v_out || jsonb_build_object(v_key, v_text);
    END LOOP;
    IF NOT (v_out ? 'fr') THEN
        RAISE EXCEPTION 'KAREA_ANNOUNCEMENT_TEXT_REQUIRED';
    END IF;
    RETURN v_out;
END;
$$;

-- Règle unique « cette annonce concerne-t-elle cette personne ? » : le bon sexe, et un compte
-- qui existait au moment de l'envoi (les comptes créés après ne la voient pas).
CREATE OR REPLACE FUNCTION public._announcement_reaches(
    p_audience TEXT, p_sent_at TIMESTAMPTZ, p_gender TEXT, p_created_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT p_sent_at IS NOT NULL
       AND (p_audience = 'all' OR p_gender = p_audience)
       AND (p_created_at IS NULL OR p_created_at <= p_sent_at);
$$;

-- Personnes concernées à un moment donné (comptes bannis ou suspendus retirés)
CREATE OR REPLACE FUNCTION public._announcement_audience(p_audience TEXT, p_at TIMESTAMPTZ)
RETURNS TABLE (user_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p.id
    FROM public.profiles p
    WHERE public._announcement_reaches(p_audience, p_at, p.gender, p.created_at)
      AND NOT public.is_account_restricted(p.id);
$$;

-- Une annonce telle que l'Admin la lit
CREATE OR REPLACE FUNCTION public._announcement_admin_json(p_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'id', a.id,
        'audience', a.audience,
        'body', a.body,
        'status', a.status,
        'created_at', a.created_at,
        'created_by', public._account_label(a.created_by),
        'updated_at', a.updated_at,
        'updated_by', public._account_label(a.updated_by),
        'sent_at', a.sent_at,
        'sent_by', public._account_label(a.sent_by),
        'withdrawn_at', a.withdrawn_at,
        'withdrawn_by', public._account_label(a.withdrawn_by),
        'recipient_count', a.recipient_count,
        'push_count', a.push_count,
        'seen_count', (SELECT count(*) FROM public.announcement_views v WHERE v.announcement_id = a.id),
        -- File des notifications (gardée 7 jours) : null quand elle a été vidée
        'push_status', (SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object(
                            'sent', count(*) FILTER (WHERE o.status = 'sent'),
                            'waiting', count(*) FILTER (WHERE o.status IN ('pending', 'sending')),
                            'failed', count(*) FILTER (WHERE o.status = 'failed'),
                            'expired', count(*) FILTER (WHERE o.status = 'expired')) END
                        FROM public.push_outbox o
                        WHERE o.kind = 'announcement' AND o.ref_id = a.id::TEXT)
    )
    FROM public.announcements a
    WHERE a.id = p_id;
$$;

REVOKE ALL ON FUNCTION public._announcement_langs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._announcement_clean_body(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._announcement_reaches(TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._announcement_audience(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._announcement_admin_json(UUID) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. FONCTIONS DE L'APPLI (membre connecté)
-- ------------------------------------------------------------------------------
-- La prochaine annonce à montrer (la plus ancienne pas encore vue), ou null
CREATE OR REPLACE FUNCTION public.get_my_announcement()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_row RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    SELECT a.id, a.body, a.sent_at INTO v_row
    FROM public.announcements a
    JOIN public.profiles p ON p.id = v_uid
    WHERE a.status = 'sent'
      AND public._announcement_reaches(a.audience, a.sent_at, p.gender, p.created_at)
      AND NOT EXISTS (SELECT 1 FROM public.announcement_views v
                      WHERE v.announcement_id = a.id AND v.user_id = v_uid)
    ORDER BY a.sent_at, a.id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    RETURN jsonb_build_object('id', v_row.id, 'body', v_row.body, 'sent_at', v_row.sent_at);
END;
$$;

-- « J'ai compris » (ou fenêtre fermée) : plus jamais montrée à cette personne
CREATE OR REPLACE FUNCTION public.mark_my_announcement_seen(p_id UUID)
RETURNS BOOLEAN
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
    IF p_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.announcements a
        JOIN public.profiles p ON p.id = v_uid
        WHERE a.id = p_id AND a.status IN ('sent', 'withdrawn')
          AND public._announcement_reaches(a.audience, a.sent_at, p.gender, p.created_at)
    ) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.announcement_views (announcement_id, user_id)
    VALUES (p_id, v_uid)
    ON CONFLICT (announcement_id, user_id) DO NOTHING;
    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_announcement() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_my_announcement_seen(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_announcement() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_my_announcement_seen(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. FONCTIONS DE L'ADMIN › ANNONCES (rôle 'admin' seulement)
-- ------------------------------------------------------------------------------
-- Liste (100 plus récentes) et, pour un brouillon, qui la recevrait maintenant
CREATE OR REPLACE FUNCTION public.admin_list_announcements()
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
        'announcements', COALESCE((
            SELECT jsonb_agg(public._announcement_admin_json(x.id) ORDER BY x.created_at DESC, x.id)
            FROM (SELECT a.id, a.created_at FROM public.announcements a
                  ORDER BY a.created_at DESC, a.id LIMIT 100) x
        ), '[]'::JSONB),
        -- people : personnes concernées ; with_push : dont avec au moins un appareil ; devices : appareils
        'audience_now', (
            SELECT jsonb_object_agg(aud.code, jsonb_build_object(
                       'people', c.people, 'with_push', c.with_push, 'devices', c.devices))
            FROM unnest(ARRAY['female', 'male', 'all']) AS aud(code)
            CROSS JOIN LATERAL (
                SELECT count(*) AS people,
                       count(*) FILTER (WHERE d.n > 0) AS with_push,
                       COALESCE(sum(d.n), 0)::BIGINT AS devices
                FROM public._announcement_audience(aud.code, NOW()) r
                CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.push_subscriptions s
                                    WHERE s.user_id = r.user_id) d
            ) c
        )
    );
END;
$$;

-- Créer (p_id null) ou modifier un brouillon. Rien n'est envoyé.
CREATE OR REPLACE FUNCTION public.admin_save_announcement(p_id UUID, p_audience TEXT, p_body JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_body JSONB;
    v_id UUID;
    v_status TEXT;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF p_audience IS NULL OR p_audience NOT IN ('female', 'male', 'all') THEN
        RAISE EXCEPTION 'KAREA_INVALID_VALUE';
    END IF;
    v_body := public._announcement_clean_body(p_body);

    IF p_id IS NULL THEN
        INSERT INTO public.announcements (audience, body, created_by, updated_by)
        VALUES (p_audience, v_body, auth.uid(), auth.uid())
        RETURNING id INTO v_id;
    ELSE
        SELECT a.status INTO v_status FROM public.announcements a WHERE a.id = p_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'KAREA_NOT_FOUND';
        END IF;
        IF v_status <> 'draft' THEN
            RAISE EXCEPTION 'KAREA_ANNOUNCEMENT_NOT_DRAFT';
        END IF;
        UPDATE public.announcements
        SET audience = p_audience, body = v_body, updated_at = NOW(), updated_by = auth.uid()
        WHERE id = p_id;
        v_id := p_id;
    END IF;

    PERFORM public._admin_log('announcement_save', NULL, NULL,
        jsonb_build_object('announcement_id', v_id, 'audience', p_audience,
                           'languages', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(v_body) AS k)));
    RETURN public._announcement_admin_json(v_id);
END;
$$;

-- Envoyer : fenêtre dans l'appli + une notification par personne qui a un appareil abonné
CREATE OR REPLACE FUNCTION public.admin_send_announcement(p_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_a public.announcements;
    v_now TIMESTAMPTZ := NOW();
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_recipients INTEGER;
    v_push_users UUID[];
    v_total INTEGER;
    v_i INTEGER := 1;
    v_chunk CONSTANT INTEGER := 200;
    v_data JSONB;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF char_length(v_reason) < 3 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT * INTO v_a FROM public.announcements WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_NOT_FOUND';
    END IF;
    IF v_a.status <> 'draft' THEN
        RAISE EXCEPTION 'KAREA_ANNOUNCEMENT_NOT_DRAFT';
    END IF;

    SELECT count(*) INTO v_recipients FROM public._announcement_audience(v_a.audience, v_now);

    SELECT array_agg(r.user_id ORDER BY r.user_id) INTO v_push_users
    FROM public._announcement_audience(v_a.audience, v_now) r
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = r.user_id);
    v_total := COALESCE(array_length(v_push_users, 1), 0);

    -- Texte de chaque langue : le site choisit celle de l'appareil (sinon le français)
    v_data := jsonb_build_object('announcement_id', v_a.id, 'body', v_a.body);

    -- Par paquets de 200 : chaque ajout appelle le site une fois (trg_push_kick), les envois
    -- se font donc en parallèle et chacun reste dans le temps permis par Vercel.
    WHILE v_i <= v_total LOOP
        INSERT INTO public.push_outbox (user_id, kind, data, tag, ref_id, expires_at)
        SELECT u, 'announcement', v_data, 'announcement:' || v_a.id::TEXT, v_a.id::TEXT, v_now + INTERVAL '3 days'
        FROM unnest(v_push_users[v_i:v_i + v_chunk - 1]) AS u;
        v_i := v_i + v_chunk;
    END LOOP;

    UPDATE public.announcements
    SET status = 'sent', sent_at = v_now, sent_by = auth.uid(),
        recipient_count = v_recipients, push_count = v_total, updated_at = v_now
    WHERE id = v_a.id;

    PERFORM public._admin_log('announcement_send', NULL, v_reason,
        jsonb_build_object('announcement_id', v_a.id, 'audience', v_a.audience,
                           'recipients', v_recipients, 'push', v_total));
    RETURN public._announcement_admin_json(v_a.id);
END;
$$;

-- Retirer : plus de fenêtre pour qui ne l'a pas encore vue, notifications pas encore parties annulées
CREATE OR REPLACE FUNCTION public.admin_withdraw_announcement(p_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status TEXT;
    v_reason TEXT := btrim(COALESCE(p_reason, ''));
    v_cancelled INTEGER;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF char_length(v_reason) < 3 OR char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    SELECT a.status INTO v_status FROM public.announcements a WHERE a.id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_NOT_FOUND';
    END IF;
    IF v_status <> 'sent' THEN
        RAISE EXCEPTION 'KAREA_ANNOUNCEMENT_NOT_SENT';
    END IF;

    UPDATE public.announcements
    SET status = 'withdrawn', withdrawn_at = NOW(), withdrawn_by = auth.uid(), updated_at = NOW()
    WHERE id = p_id;

    UPDATE public.push_outbox SET status = 'expired'
    WHERE kind = 'announcement' AND ref_id = p_id::TEXT AND status = 'pending';
    GET DIAGNOSTICS v_cancelled = ROW_COUNT;

    PERFORM public._admin_log('announcement_withdraw', NULL, v_reason,
        jsonb_build_object('announcement_id', p_id, 'push_cancelled', v_cancelled));
    RETURN public._announcement_admin_json(p_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_announcements() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_announcement(UUID, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_send_announcement(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_withdraw_announcement(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_announcements() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_announcement(UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_send_announcement(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_withdraw_announcement(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. PREMIÈRE ANNONCE, EN BROUILLON (rien n'est envoyé ici)
-- ------------------------------------------------------------------------------
INSERT INTO public.announcements (id, audience, body, status)
VALUES (
    '5a1e2026-1229-4c2e-8d1a-000000000001',
    'female',
    public._announcement_clean_body(jsonb_build_object(
        'fr', 'Vous avez peut-être vu le nombre de vos crédits changer : c’est normal, nous avons simplifié leur valeur, et maintenant 100 crédits = 1 $. Votre argent n’a pas baissé : regardez la valeur en dollars juste à côté de votre solde. Et bonne nouvelle : vous gagnez maintenant environ 3 fois plus d’argent par minute d’appel !',
        'en', 'You may have seen the number of your credits change: this is normal, we have simplified their value, and now 100 credits = 1 $. Your money has not gone down: look at the dollar value right next to your balance. And good news: you now earn about 3 times more money per minute of call!',
        'es', 'Quizás has visto cambiar el número de tus créditos: es normal, hemos simplificado su valor y ahora 100 créditos = 1 $. Tu dinero no ha bajado: mira el valor en dólares justo al lado de tu saldo. Y una buena noticia: ¡ahora ganas unas 3 veces más dinero por minuto de llamada!',
        'pt', 'Talvez você tenha visto o número dos seus créditos mudar: é normal, simplificamos o valor deles e agora 100 créditos = 1 $. Seu dinheiro não diminuiu: veja o valor em dólares logo ao lado do seu saldo. E uma boa notícia: agora você ganha cerca de 3 vezes mais dinheiro por minuto de chamada!',
        'ar', 'ربما لاحظتِ أن عدد أرصدتكِ قد تغيّر: هذا طبيعي، فقد بسّطنا قيمتها، والآن 100 من الأرصدة = 1 $. أموالكِ لم تنقص: انظري إلى القيمة بالدولار بجانب رصيدكِ مباشرةً. وخبر سار: أصبحتِ الآن تربحين مالًا أكثر بنحو 3 مرات في كل دقيقة مكالمة!',
        'sw', 'Huenda umeona idadi ya krediti zako ikibadilika: ni kawaida, tumerahisisha thamani ya krediti, na sasa krediti 100 = 1 $. Pesa zako hazijapungua: angalia thamani kwa dola kando ya salio lako. Na habari njema: sasa unapata takriban mara 3 zaidi ya pesa kwa kila dakika ya simu!',
        'mg', 'Mety ho hitanao fa niova ny isan’ny kredinao: ara-dalàna izany, notsorinay ny sandany, ary izao dia kredy 100 = 1 $. Tsy nihena ny volanao: jereo ny sandany amin’ny dolara eo akaikin’ny kredinao. Ary vaovao tsara: mahazo vola avo in-3 heny eo ho eo isaky ny minitra antso ianao izao!'
    )),
    'draft'
)
ON CONFLICT (id) DO NOTHING;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- CONTRÔLE : toutes les colonnes doivent valoir true.
-- (premiere_annonce_en_brouillon et aucune_notification_annonce_envoyee : true tant que
--  l'annonce n'a pas été envoyée depuis Admin › Annonces.)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT bool_and(c.relrowsecurity
                     AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
                     AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))
            AND count(*) = 2
     FROM pg_class c
     WHERE c.oid IN (to_regclass('public.announcements'), to_regclass('public.announcement_views')))
      AS tables_fermees_aux_membres,
    (SELECT bool_and(p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
            AND count(*) = 2
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.get_my_announcement()'),
                     to_regprocedure('public.mark_my_announcement_seen(uuid)')))
      AS fonctions_appli_installees,
    (SELECT bool_and(p.prosecdef
                     AND 'search_path=public' = ANY (COALESCE(p.proconfig, '{}'::text[]))
                     AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
                     AND position('_is_full_admin()' IN p.prosrc) > 0)
            AND count(*) = 4
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public.admin_list_announcements()'),
                     to_regprocedure('public.admin_save_announcement(uuid,text,jsonb)'),
                     to_regprocedure('public.admin_send_announcement(uuid,text)'),
                     to_regprocedure('public.admin_withdraw_announcement(uuid,text)')))
      AS fonctions_admin_reservees_au_role_admin,
    (SELECT bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
                     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
            AND count(*) = 5
     FROM pg_proc p
     WHERE p.oid IN (to_regprocedure('public._announcement_langs()'),
                     to_regprocedure('public._announcement_clean_body(jsonb)'),
                     to_regprocedure('public._announcement_reaches(text,timestamptz,text,timestamptz)'),
                     to_regprocedure('public._announcement_audience(text,timestamptz)'),
                     to_regprocedure('public._announcement_admin_json(uuid)')))
      AS outils_internes_fermes,
    COALESCE((SELECT pg_get_constraintdef(c.oid) LIKE '%''announcement''%'
                     AND pg_get_constraintdef(c.oid) LIKE '%''call''%'
                     AND pg_get_constraintdef(c.oid) LIKE '%''call_missed''%'
                     AND pg_get_constraintdef(c.oid) LIKE '%''message''%'
                     AND pg_get_constraintdef(c.oid) LIKE '%''withdrawal_paid''%'
                     AND pg_get_constraintdef(c.oid) LIKE '%''level_up''%'
              FROM pg_constraint c
              WHERE c.conrelid = 'public.push_outbox'::regclass AND c.conname = 'push_outbox_kind_check'), false)
      AS notifications_annonce_acceptees_et_anciens_types_gardes,
    EXISTS (SELECT 1 FROM pg_trigger
            WHERE tgname = 'trg_push_kick' AND tgrelid = 'public.push_outbox'::regclass AND tgenabled <> 'D')
      AS envoi_des_notifications_branche,
    COALESCE((SELECT a.status = 'draft' AND a.audience = 'female' AND a.sent_at IS NULL
                     AND (SELECT count(*) FROM jsonb_object_keys(a.body)) = 7
              FROM public.announcements a WHERE a.id = '5a1e2026-1229-4c2e-8d1a-000000000001'), false)
      AS premiere_annonce_en_brouillon,
    NOT EXISTS (SELECT 1 FROM public.push_outbox WHERE kind = 'announcement')
      AS aucune_notification_annonce_envoyee;
