-- ==============================================================================
-- KAREA - NOTATION DES FEMMES (ÉTOILES ET BADGES APRÈS UN APPEL VIDÉO)
-- Fichier : supabase/sql/notation_femmes.sql
-- À exécuter dans le SQL Editor de Supabase, en une seule fois.
--
-- Ce que fait ce script :
--  1. Table « rating_badges » : les badges positifs (Souriante, Charmante, Drôle…), leur emoji et
--     leur nom dans les 7 langues. Modifiables dans Admin › Réglages (admin_save_rating_badge :
--     motif obligatoire, journal admin). Un badge ne se supprime pas : on le désactive.
--  2. Table « call_ratings » : une note par appel (5 points de 1 à 5 étoiles : Vidéo, Messages,
--     Comportement, Charme, Profil) et jusqu'à 3 badges. Une note n'est JAMAIS modifiable.
--     Personne ne la lit directement : la femme ne voit que des moyennes, jamais qui a noté quoi.
--  3. Une note ne peut venir que d'un homme qui a vraiment eu cet appel avec cette femme, terminé,
--     d'au moins « rating_min_call_seconds » secondes (60 au départ, dans Admin › Réglages).
--  4. Moyennes et badges ne s'affichent (chez la femme et sur son profil public) qu'à partir de
--     « rating_min_count » notes reçues (5 au départ) : avant, elle ne peut pas deviner qui a noté quoi.
--  5. Admin › fiche d'une femme : moyenne, badges et notes récentes (admin_get_user_ratings).
--
-- Rien ne change pour les appels, la facturation, les tokens, les cadeaux ni les retraits.
-- Script ré-exécutable : les badges et réglages déjà modifiés dans l'admin sont conservés.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS (rien n'est modifié si une vérification échoue)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(t.tbl || '.' || t.col, ', ') INTO v_missing
    FROM (VALUES
        ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'first_name'), ('profiles', 'avatar_url'),
        ('call_sessions', 'id'), ('call_sessions', 'caller_id'), ('call_sessions', 'receiver_id'),
        ('call_sessions', 'call_type'), ('call_sessions', 'status'), ('call_sessions', 'started_at'),
        ('call_sessions', 'ended_at'), ('call_sessions', 'duration_seconds'), ('call_sessions', 'created_at'),
        ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'description'),
        ('admin_logs', 'action')
    ) AS t(tbl, col)
    WHERE NOT EXISTS (
        SELECT 1 FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = t.tbl AND c.column_name = t.col
    );
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : colonnes introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;

    SELECT string_agg(f, ', ') INTO v_missing
    FROM unnest(ARRAY['public.is_admin()', 'public._is_full_admin()', 'public._admin_log(text,uuid,text,jsonb)',
                      'public._config_numeric(text)']) AS f
    WHERE to_regprocedure(f) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Arrêt : fonctions introuvables (%). Rien n''a été modifié.', v_missing;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. RÉGLAGES (Admin › Réglages ; une valeur déjà modifiée n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES
    ('rating_min_count', '5'::JSONB,
     'Nombre de notes reçues avant d''afficher la note et les badges d''une femme (chez elle et sur son profil public)'),
    ('rating_min_call_seconds', '60'::JSONB,
     'Durée minimale d''un appel vidéo, en secondes, pour que l''homme puisse noter la femme')
ON CONFLICT (key) DO NOTHING;

-- Lecture des deux réglages (valeur de départ si la clé est absente ou invalide, jamais moins de 1)
CREATE OR REPLACE FUNCTION public._rating_min_count()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT GREATEST(1, COALESCE(round(public._config_numeric('rating_min_count'))::INTEGER, 5));
$$;

CREATE OR REPLACE FUNCTION public._rating_min_call_seconds()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT GREATEST(1, COALESCE(round(public._config_numeric('rating_min_call_seconds'))::INTEGER, 60));
$$;

-- ------------------------------------------------------------------------------
-- 2. BADGES (positifs uniquement ; modifiables dans Admin › Réglages)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rating_badges (
    badge_key TEXT PRIMARY KEY CHECK (badge_key ~ '^[a-z0-9_]{2,40}$'),
    emoji TEXT CHECK (emoji IS NULL OR char_length(emoji) BETWEEN 1 AND 16),
    -- Nom dans chaque langue : {"fr": "Souriante", "en": "Smiling", …} ; le français est obligatoire
    labels JSONB NOT NULL CHECK (jsonb_typeof(labels) = 'object' AND COALESCE(btrim(labels->>'fr'), '') <> ''),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Badges de départ (un badge déjà modifié dans l'admin n'est pas écrasé)
INSERT INTO public.rating_badges (badge_key, emoji, sort_order, labels) VALUES
    ('smiling', '😊', 1, '{"fr": "Souriante", "en": "Smiling", "ar": "مبتسمة", "es": "Sonriente", "mg": "Mitsiky", "pt": "Sorridente", "sw": "Mwenye tabasamu"}'),
    ('charming', '✨', 2, '{"fr": "Charmante", "en": "Charming", "ar": "ساحرة", "es": "Encantadora", "mg": "Manintona", "pt": "Charmosa", "sw": "Mwenye mvuto"}'),
    ('funny', '😂', 3, '{"fr": "Drôle", "en": "Funny", "ar": "مرحة", "es": "Divertida", "mg": "Mampihomehy", "pt": "Engraçada", "sw": "Mcheshi"}'),
    ('kind', '🤗', 4, '{"fr": "Gentille", "en": "Kind", "ar": "لطيفة", "es": "Amable", "mg": "Tsara fanahy", "pt": "Gentil", "sw": "Mpole"}'),
    ('good_conversation', '💬', 5, '{"fr": "Bonne conversation", "en": "Great conversation", "ar": "حديثها ممتع", "es": "Buena conversación", "mg": "Mahay miresaka", "pt": "Boa conversa", "sw": "Mazungumzo mazuri"}'),
    ('good_listener', '👂', 6, '{"fr": "Bonne écoute", "en": "Good listener", "ar": "تُحسن الإصغاء", "es": "Sabe escuchar", "mg": "Mahay mihaino", "pt": "Boa ouvinte", "sw": "Msikilizaji mzuri"}'),
    ('elegant', '👗', 7, '{"fr": "Élégante", "en": "Elegant", "ar": "أنيقة", "es": "Elegante", "mg": "Kanto", "pt": "Elegante", "sw": "Maridadi"}'),
    ('lovely_voice', '🎶', 8, '{"fr": "Belle voix", "en": "Lovely voice", "ar": "صوت جميل", "es": "Voz bonita", "mg": "Feo mahafinaritra", "pt": "Voz bonita", "sw": "Sauti nzuri"}'),
    ('energetic', '⚡', 9, '{"fr": "Pleine d’énergie", "en": "Full of energy", "ar": "مفعمة بالحيوية", "es": "Llena de energía", "mg": "Feno hery", "pt": "Cheia de energia", "sw": "Mchangamfu"}'),
    ('good_dancer', '💃', 10, '{"fr": "Bonne danseuse", "en": "Great dancer", "ar": "راقصة ماهرة", "es": "Buena bailarina", "mg": "Mahay mandihy", "pt": "Boa dançarina", "sw": "Mcheza densi hodari"}'),
    ('respectful', '🙏', 11, '{"fr": "Respectueuse", "en": "Respectful", "ar": "محترمة", "es": "Respetuosa", "mg": "Manaja", "pt": "Respeitosa", "sw": "Mwenye heshima"}'),
    ('good_video', '📹', 12, '{"fr": "Bonne vidéo", "en": "Great video", "ar": "فيديو واضح", "es": "Buen video", "mg": "Video tsara", "pt": "Bom vídeo", "sw": "Video nzuri"}'),
    ('punctual', '⏰', 13, '{"fr": "Ponctuelle", "en": "Punctual", "ar": "دقيقة في مواعيدها", "es": "Puntual", "mg": "Manaja fotoana", "pt": "Pontual", "sw": "Anazingatia muda"}'),
    ('mysterious', '🌙', 14, '{"fr": "Mystérieuse", "en": "Mysterious", "ar": "غامضة", "es": "Misteriosa", "mg": "Feno tsiambaratelo", "pt": "Misteriosa", "sw": "Mwenye mafumbo"}')
ON CONFLICT (badge_key) DO NOTHING;

ALTER TABLE public.rating_badges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Badges : lecture par les membres connectés" ON public.rating_badges;
CREATE POLICY "Badges : lecture par les membres connectés"
ON public.rating_badges FOR SELECT TO authenticated USING (true);
-- Aucune écriture directe : seulement admin_save_rating_badge
REVOKE ALL ON public.rating_badges FROM anon, authenticated;
GRANT SELECT ON public.rating_badges TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. NOTES (une par appel, jamais modifiable, jamais lue directement par les membres)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.call_ratings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Une seule note par appel
    session_id UUID NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
    rater_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    woman_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    score_video SMALLINT NOT NULL CHECK (score_video BETWEEN 1 AND 5),
    score_messages SMALLINT NOT NULL CHECK (score_messages BETWEEN 1 AND 5),
    score_behavior SMALLINT NOT NULL CHECK (score_behavior BETWEEN 1 AND 5),
    score_charm SMALLINT NOT NULL CHECK (score_charm BETWEEN 1 AND 5),
    score_profile SMALLINT NOT NULL CHECK (score_profile BETWEEN 1 AND 5),
    -- Jusqu'à 3 badges (clés de rating_badges)
    badges TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(badges) <= 3),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_call_rating_session UNIQUE (session_id)
);

CREATE INDEX IF NOT EXISTS idx_call_ratings_woman ON public.call_ratings (woman_id, created_at DESC);

ALTER TABLE public.call_ratings ENABLE ROW LEVEL SECURITY;
-- Seule l'équipe lit les notes une par une ; la femme ne voit que des moyennes (get_my_rating)
DROP POLICY IF EXISTS "Notes : lecture par l'équipe" ON public.call_ratings;
CREATE POLICY "Notes : lecture par l'équipe"
ON public.call_ratings FOR SELECT TO authenticated
USING (public.is_admin());
REVOKE ALL ON public.call_ratings FROM anon, authenticated;
GRANT SELECT ON public.call_ratings TO authenticated;

-- Une note n'est jamais modifiable, par personne
CREATE OR REPLACE FUNCTION public._protect_call_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    RAISE EXCEPTION 'KAREA_RATING_IMMUTABLE';
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_call_rating ON public.call_ratings;
CREATE TRIGGER trg_protect_call_rating
BEFORE UPDATE ON public.call_ratings
FOR EACH ROW
EXECUTE FUNCTION public._protect_call_rating();

-- ------------------------------------------------------------------------------
-- 4. QUI PEUT NOTER QUEL APPEL (serveur uniquement)
-- ------------------------------------------------------------------------------
-- Renvoie {"reason": null, "woman_id": …} si l'homme peut noter cet appel, sinon la raison :
--   men_only      : la personne connectée n'est pas un homme
--   not_found     : appel inconnu, ou il n'y participait pas, ou l'autre personne n'est pas une femme
--   not_ended     : appel encore en cours
--   too_short     : appel jamais décroché ou plus court que rating_min_call_seconds
--   already_rated : cet appel est déjà noté
-- La durée retenue est la plus courte entre début → fin (horloge du serveur) et la durée enregistrée.
CREATE OR REPLACE FUNCTION public._rating_call_check(p_session_id UUID, p_user UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session public.call_sessions;
    v_woman UUID;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND gender = 'male') THEN
        RETURN jsonb_build_object('reason', 'men_only');
    END IF;

    SELECT * INTO v_session FROM public.call_sessions WHERE id = p_session_id;
    IF v_session.id IS NULL OR p_user NOT IN (v_session.caller_id, v_session.receiver_id) THEN
        RETURN jsonb_build_object('reason', 'not_found');
    END IF;
    v_woman := CASE WHEN v_session.caller_id = p_user THEN v_session.receiver_id ELSE v_session.caller_id END;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_woman AND gender = 'female') THEN
        RETURN jsonb_build_object('reason', 'not_found');
    END IF;

    IF v_session.status IN ('in_progress', 'ringing', 'initiated') THEN
        RETURN jsonb_build_object('reason', 'not_ended');
    END IF;
    IF v_session.status <> 'ended'
       OR LEAST(
            EXTRACT(EPOCH FROM (COALESCE(v_session.ended_at, NOW()) - COALESCE(v_session.started_at, v_session.created_at))),
            COALESCE(v_session.duration_seconds, 0)
          ) < public._rating_min_call_seconds() THEN
        RETURN jsonb_build_object('reason', 'too_short');
    END IF;

    IF EXISTS (SELECT 1 FROM public.call_ratings WHERE session_id = p_session_id) THEN
        RETURN jsonb_build_object('reason', 'already_rated');
    END IF;

    RETURN jsonb_build_object('reason', NULL, 'woman_id', v_woman);
END;
$$;

-- Badges actifs, dans l'ordre d'affichage
CREATE OR REPLACE FUNCTION public._active_rating_badges()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(jsonb_agg(jsonb_build_object('badge_key', badge_key, 'emoji', emoji, 'labels', labels)
                              ORDER BY sort_order, badge_key), '[]'::JSONB)
    FROM public.rating_badges
    WHERE is_active;
$$;

-- ------------------------------------------------------------------------------
-- 5. CE QUE L'HOMME APPELLE À LA FIN D'UN APPEL
-- ------------------------------------------------------------------------------
-- Fenêtre de notation : {eligible: false, reason} ou {eligible: true, femme, badges}
CREATE OR REPLACE FUNCTION public.get_call_rating_form(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_check JSONB;
    v_woman public.profiles;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    v_check := public._rating_call_check(p_session_id, v_uid);
    IF v_check->>'reason' IS NOT NULL THEN
        RETURN jsonb_build_object('eligible', FALSE, 'reason', v_check->>'reason');
    END IF;

    SELECT * INTO v_woman FROM public.profiles WHERE id = (v_check->>'woman_id')::UUID;
    RETURN jsonb_build_object(
        'eligible', TRUE,
        'session_id', p_session_id,
        'woman', jsonb_build_object('id', v_woman.id, 'first_name', v_woman.first_name, 'avatar_url', v_woman.avatar_url),
        'max_badges', 3,
        'badges', public._active_rating_badges());
END;
$$;

-- Envoyer la note (une seule fois par appel)
CREATE OR REPLACE FUNCTION public.rate_call(
    p_session_id UUID,
    p_video INTEGER,
    p_messages INTEGER,
    p_behavior INTEGER,
    p_charm INTEGER,
    p_profile INTEGER,
    p_badges TEXT[] DEFAULT '{}'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_check JSONB;
    v_reason TEXT;
    v_badges TEXT[];
    v_id UUID;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;

    v_check := public._rating_call_check(p_session_id, v_uid);
    v_reason := v_check->>'reason';
    IF v_reason = 'men_only' THEN RAISE EXCEPTION 'KAREA_MEN_ONLY'; END IF;
    IF v_reason = 'not_found' THEN RAISE EXCEPTION 'KAREA_CALL_NOT_FOUND'; END IF;
    IF v_reason = 'not_ended' THEN RAISE EXCEPTION 'KAREA_CALL_NOT_ENDED'; END IF;
    IF v_reason = 'too_short' THEN RAISE EXCEPTION 'KAREA_CALL_TOO_SHORT'; END IF;
    IF v_reason = 'already_rated' THEN RAISE EXCEPTION 'KAREA_ALREADY_RATED'; END IF;

    IF p_video IS NULL OR p_messages IS NULL OR p_behavior IS NULL OR p_charm IS NULL OR p_profile IS NULL
       OR LEAST(p_video, p_messages, p_behavior, p_charm, p_profile) < 1
       OR GREATEST(p_video, p_messages, p_behavior, p_charm, p_profile) > 5 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SCORE';
    END IF;

    -- Badges : sans doublon, 3 au plus, tous actifs
    SELECT COALESCE(array_agg(DISTINCT b), '{}') INTO v_badges
    FROM unnest(COALESCE(p_badges, '{}')) AS b
    WHERE b IS NOT NULL;
    IF cardinality(v_badges) > 3 THEN
        RAISE EXCEPTION 'KAREA_TOO_MANY_BADGES';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_badges) AS b
               WHERE NOT EXISTS (SELECT 1 FROM public.rating_badges r WHERE r.badge_key = b AND r.is_active)) THEN
        RAISE EXCEPTION 'KAREA_INVALID_BADGE';
    END IF;

    INSERT INTO public.call_ratings (session_id, rater_id, woman_id, score_video, score_messages, score_behavior,
                                     score_charm, score_profile, badges)
    VALUES (p_session_id, v_uid, (v_check->>'woman_id')::UUID, p_video, p_messages, p_behavior, p_charm, p_profile, v_badges)
    ON CONFLICT (session_id) DO NOTHING
    RETURNING id INTO v_id;
    -- Deux envois en même temps : le second est refusé
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'KAREA_ALREADY_RATED';
    END IF;

    RETURN jsonb_build_object('ok', TRUE, 'rating_id', v_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. MOYENNES (serveur uniquement)
-- ------------------------------------------------------------------------------
-- Moyenne globale, moyenne de chaque point et badges reçus (les plus reçus d'abord ; p_top = combien, NULL = tous)
CREATE OR REPLACE FUNCTION public._female_rating_summary(p_woman UUID, p_top INTEGER DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'count', s.n,
        'average', round(s.overall, 1),
        'criteria', jsonb_build_object(
            'video', round(s.video, 1),
            'messages', round(s.messages, 1),
            'behavior', round(s.behavior, 1),
            'charm', round(s.charm, 1),
            'profile', round(s.profile, 1)),
        'badges', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('badge_key', x.badge_key, 'emoji', x.emoji, 'labels', x.labels, 'count', x.n)
                             ORDER BY x.n DESC, x.sort_order, x.badge_key)
            FROM (SELECT b.badge_key, rb.emoji, rb.labels, rb.sort_order, count(*) AS n
                  FROM public.call_ratings cr
                  CROSS JOIN LATERAL unnest(cr.badges) AS b(badge_key)
                  JOIN public.rating_badges rb ON rb.badge_key = b.badge_key
                  WHERE cr.woman_id = p_woman
                  GROUP BY b.badge_key, rb.emoji, rb.labels, rb.sort_order
                  ORDER BY count(*) DESC, rb.sort_order, b.badge_key
                  LIMIT p_top) x), '[]'::JSONB))
    FROM (SELECT count(*) AS n,
                 avg((score_video + score_messages + score_behavior + score_charm + score_profile) / 5.0) AS overall,
                 avg(score_video) AS video,
                 avg(score_messages) AS messages,
                 avg(score_behavior) AS behavior,
                 avg(score_charm) AS charm,
                 avg(score_profile) AS profile
          FROM public.call_ratings
          WHERE woman_id = p_woman) s;
$$;

-- Page Notation de la femme : rien avant rating_min_count notes (pas même le nombre de notes)
CREATE OR REPLACE FUNCTION public.get_my_rating()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_min INTEGER := public._rating_min_count();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid AND gender = 'female') THEN
        RAISE EXCEPTION 'KAREA_WOMEN_ONLY';
    END IF;
    IF (SELECT count(*) FROM public.call_ratings WHERE woman_id = v_uid) < v_min THEN
        RETURN jsonb_build_object('enough', FALSE, 'min_count', v_min);
    END IF;
    RETURN jsonb_build_object('enough', TRUE, 'min_count', v_min) || public._female_rating_summary(v_uid, NULL);
END;
$$;

-- Profil public : les 3 badges les plus reçus (liste vide avant rating_min_count notes)
CREATE OR REPLACE FUNCTION public.get_profile_top_badges(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'KAREA_AUTH_REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND gender = 'female')
       OR (SELECT count(*) FROM public.call_ratings WHERE woman_id = p_user_id) < public._rating_min_count() THEN
        RETURN '[]'::JSONB;
    END IF;
    RETURN public._female_rating_summary(p_user_id, 3)->'badges';
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. ADMIN : fiche d'une femme (moyenne, badges, notes récentes avec l'auteur)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_user_ratings(p_user_id UUID, p_limit INTEGER DEFAULT 20)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_limit INTEGER := LEAST(100, GREATEST(1, COALESCE(p_limit, 20)));
    v_min INTEGER := public._rating_min_count();
    v_summary JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    v_summary := public._female_rating_summary(p_user_id, NULL);
    RETURN jsonb_build_object(
        'min_count', v_min,
        'enough', (v_summary->>'count')::INTEGER >= v_min,
        'recent', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', cr.id,
                       'created_at', cr.created_at,
                       'session_id', cr.session_id,
                       'call_type', s.call_type,
                       'duration_seconds', s.duration_seconds,
                       'rater_id', cr.rater_id,
                       'rater_name', p.first_name,
                       'rater_avatar_url', p.avatar_url,
                       'video', cr.score_video,
                       'messages', cr.score_messages,
                       'behavior', cr.score_behavior,
                       'charm', cr.score_charm,
                       'profile', cr.score_profile,
                       'average', round((cr.score_video + cr.score_messages + cr.score_behavior + cr.score_charm + cr.score_profile) / 5.0, 1),
                       'badges', cr.badges) ORDER BY cr.created_at DESC)
            FROM (SELECT * FROM public.call_ratings WHERE woman_id = p_user_id ORDER BY created_at DESC LIMIT v_limit) cr
            LEFT JOIN public.call_sessions s ON s.id = cr.session_id
            LEFT JOIN public.profiles p ON p.id = cr.rater_id), '[]'::JSONB)) || v_summary;
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. ADMIN › RÉGLAGES : créer ou modifier un badge (motif obligatoire, noté dans le journal)
-- ------------------------------------------------------------------------------
-- p_badge_key NULL = nouveau badge (clé créée par le serveur). Noms : {"fr": …} obligatoire,
-- les autres langues (en, ar, es, mg, pt, sw) facultatives ; un nom vide reprend le français à l'affichage.
CREATE OR REPLACE FUNCTION public.admin_save_rating_badge(
    p_badge_key TEXT,
    p_labels JSONB,
    p_emoji TEXT,
    p_is_active BOOLEAN,
    p_sort_order INTEGER,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 1000);
    v_row public.rating_badges;
    v_key TEXT;
    v_labels JSONB := '{}'::JSONB;
    v_lang TEXT;
    v_text TEXT;
    v_emoji TEXT := NULLIF(btrim(COALESCE(p_emoji, '')), '');
    v_created BOOLEAN := p_badge_key IS NULL;
BEGIN
    IF NOT public._is_full_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    IF NOT v_created THEN
        SELECT * INTO v_row FROM public.rating_badges WHERE badge_key = p_badge_key FOR UPDATE;
        IF v_row.badge_key IS NULL THEN
            RAISE EXCEPTION 'KAREA_BADGE_NOT_FOUND';
        END IF;
    END IF;

    IF p_labels IS NULL OR jsonb_typeof(p_labels) <> 'object' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le nom du badge en français est obligatoire.';
    END IF;
    FOR v_lang, v_text IN SELECT key, value #>> '{}' FROM jsonb_each(p_labels) LOOP
        IF v_lang NOT IN ('fr', 'en', 'ar', 'es', 'mg', 'pt', 'sw') THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Langue inconnue : ' || v_lang || '.';
        END IF;
        v_text := btrim(COALESCE(v_text, ''));
        IF char_length(v_text) > 40 THEN
            RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Nom trop long (40 caractères au plus).';
        END IF;
        IF v_text <> '' THEN
            v_labels := v_labels || jsonb_build_object(v_lang, v_text);
        END IF;
    END LOOP;
    IF COALESCE(v_labels->>'fr', '') = '' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Le nom du badge en français est obligatoire.';
    END IF;
    IF v_emoji IS NOT NULL AND char_length(v_emoji) > 16 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Emoji trop long.';
    END IF;
    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Indiquez si le badge est actif.';
    END IF;
    IF p_sort_order IS NULL OR p_sort_order < 0 OR p_sort_order > 1000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_SETTING' USING DETAIL = 'Ordre : nombre entier de 0 à 1000.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.rating_badges
               WHERE lower(btrim(labels->>'fr')) = lower(v_labels->>'fr')
                 AND badge_key IS DISTINCT FROM p_badge_key) THEN
        RAISE EXCEPTION 'KAREA_BADGE_DUPLICATE';
    END IF;

    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF NOT v_created AND v_row.labels = v_labels AND v_row.emoji IS NOT DISTINCT FROM v_emoji
       AND v_row.is_active = p_is_active AND v_row.sort_order = p_sort_order THEN
        RAISE EXCEPTION 'KAREA_NO_CHANGE';
    END IF;

    IF v_created THEN
        v_key := 'b_' || substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 12);
        INSERT INTO public.rating_badges (badge_key, emoji, labels, is_active, sort_order)
        VALUES (v_key, v_emoji, v_labels, p_is_active, p_sort_order);
    ELSE
        v_key := p_badge_key;
        UPDATE public.rating_badges
        SET emoji = v_emoji, labels = v_labels, is_active = p_is_active, sort_order = p_sort_order, updated_at = NOW()
        WHERE badge_key = v_key;
    END IF;

    PERFORM public._admin_log('save_rating_badge', NULL, v_reason, jsonb_build_object(
        'table', 'rating_badges', 'key', v_key, 'created', v_created,
        'before', CASE WHEN v_created THEN NULL ELSE jsonb_build_object(
            'name', v_row.labels->>'fr', 'emoji', v_row.emoji, 'is_active', v_row.is_active, 'sort_order', v_row.sort_order,
            'labels', v_row.labels) END,
        'after', jsonb_build_object(
            'name', v_labels->>'fr', 'emoji', v_emoji, 'is_active', p_is_active, 'sort_order', p_sort_order,
            'labels', v_labels)));

    RETURN jsonb_build_object('badge_key', v_key, 'emoji', v_emoji, 'labels', v_labels,
                              'is_active', p_is_active, 'sort_order', p_sort_order, 'created', v_created);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. DROITS D'ACCÈS
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._rating_min_count() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._rating_min_call_seconds() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._protect_call_rating() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._rating_call_check(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._active_rating_badges() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._female_rating_summary(UUID, INTEGER) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_call_rating_form(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rate_call(UUID, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, TEXT[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_rating() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_profile_top_badges(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_get_user_ratings(UUID, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_save_rating_badge(TEXT, JSONB, TEXT, BOOLEAN, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_call_rating_form(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rate_call(UUID, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_rating() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_profile_top_badges(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_user_ratings(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_rating_badge(TEXT, JSONB, TEXT, BOOLEAN, INTEGER, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 10. VÉRIFICATION (une seule ligne : tout doit être à true)
-- ------------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM public.rating_badges) >= 14 AS ok_badges,
    (SELECT count(*) FROM public.app_config WHERE key IN ('rating_min_count', 'rating_min_call_seconds')) = 2 AS ok_reglages,
    EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_call_rating_session') AS ok_une_note_par_appel,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_call_rating' AND NOT tgisinternal) AS ok_note_non_modifiable,
    to_regprocedure('public.get_call_rating_form(uuid)') IS NOT NULL
        AND to_regprocedure('public.rate_call(uuid,integer,integer,integer,integer,integer,text[])') IS NOT NULL
        AND to_regprocedure('public.get_my_rating()') IS NOT NULL
        AND to_regprocedure('public.get_profile_top_badges(uuid)') IS NOT NULL AS ok_fonctions_membres,
    to_regprocedure('public.admin_get_user_ratings(uuid,integer)') IS NOT NULL
        AND to_regprocedure('public.admin_save_rating_badge(text,jsonb,text,boolean,integer,text)') IS NOT NULL AS ok_fonctions_admin,
    NOT has_function_privilege('anon', 'public.rate_call(uuid,integer,integer,integer,integer,integer,text[])', 'EXECUTE')
        AND NOT has_table_privilege('anon', 'public.call_ratings', 'SELECT')
        AND NOT has_table_privilege('authenticated', 'public.call_ratings', 'INSERT')
        AND NOT has_table_privilege('authenticated', 'public.call_ratings', 'UPDATE')
        AND NOT has_function_privilege('authenticated', 'public._rating_call_check(uuid,uuid)', 'EXECUTE') AS ok_droits;
