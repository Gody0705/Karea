-- ==============================================================================
-- KAREA - TABLEAU DE BORD D'ADMINISTRATION
-- Migration : 20261128120000_admin_dashboard.sql
-- À appliquer APRÈS 20261126120000, 20261126150000 et 20261127120000.
--
--  1. Statut du compte (actif / suspendu / banni) sur profiles, protégé contre toute
--     auto-modification, + historique privé des sanctions (avertissements compris)
--  2. Signalements (reports) : création par les membres, lecture de leurs propres signalements
--  3. Journal des actions d'administration (admin_logs)
--  4. Accès administrateur aux fichiers de profil (lecture / suppression)
--  5. Blocage des appels, des messages et du mode Hasard pour les comptes suspendus / bannis
--  6. RPC membre : get_my_account_status(), acknowledge_account_warning()
--  7. RPC administrateur (toutes vérifient is_admin() côté serveur) : statistiques, utilisateurs,
--     sanctions, profil, photos, crédits, suppression de compte, vérifications, signalements, journal
--
-- Aucune clé service_role n'est nécessaire : tout passe par ces fonctions SECURITY DEFINER.
-- Script idempotent : peut être ré-exécuté sans risque dans le SQL Editor.
-- ==============================================================================

DO $$
BEGIN
    IF to_regclass('public.admin_users') IS NULL OR to_regclass('public.profile_verifications') IS NULL THEN
        RAISE EXCEPTION 'Appliquez d''abord 20261126120000_female_profile_verification.sql.';
    END IF;
    IF to_regclass('public.profile_photos') IS NULL THEN
        RAISE EXCEPTION 'Appliquez d''abord 20261016120000_profile_photos_gallery.sql.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. STATUT DU COMPTE
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_account_status_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_account_status_check
    CHECK (account_status IN ('active', 'suspended', 'banned'));

-- Un membre ne peut jamais modifier son propre statut (seules les fonctions serveur le peuvent)
CREATE OR REPLACE FUNCTION public.protect_profile_account_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon')
       OR current_setting('karea.internal_admin', true) = 'true' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.account_status := 'active';
        NEW.suspended_until := NULL;
    ELSIF NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until THEN
        RAISE EXCEPTION 'Modification directe du statut du compte non autorisée.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_account_status ON public.profiles;
CREATE TRIGGER trg_protect_profile_account_status
BEFORE INSERT OR UPDATE OF account_status, suspended_until ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_account_status();

-- Compte bloqué : banni, ou suspendu et la suspension n'est pas terminée
CREATE OR REPLACE FUNCTION public.is_account_restricted(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = p_user_id
          AND (p.account_status = 'banned'
               OR (p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW())))
    );
$$;

REVOKE ALL ON FUNCTION public.is_account_restricted(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_account_restricted(UUID) TO authenticated;

-- Historique privé des sanctions (avertissements, suspensions, bannissements, réactivations)
CREATE TABLE IF NOT EXISTS public.account_sanctions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('warning', 'suspension', 'ban', 'reactivation')),
    reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 1000),
    ends_at TIMESTAMPTZ,
    report_id UUID,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_account_sanctions_user ON public.account_sanctions(user_id, created_at DESC);

ALTER TABLE public.account_sanctions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_sanctions FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.account_sanctions FROM authenticated;
GRANT SELECT ON public.account_sanctions TO authenticated;

DROP POLICY IF EXISTS "Sanctions : lecture par la personne concernée ou un admin" ON public.account_sanctions;
CREATE POLICY "Sanctions : lecture par la personne concernée ou un admin"
ON public.account_sanctions FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

-- ------------------------------------------------------------------------------
-- 2. SIGNALEMENTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reported_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (reason IN ('nudity', 'harassment', 'fake_profile', 'minor', 'scam', 'other')),
    details TEXT CHECK (details IS NULL OR char_length(details) <= 1000),
    call_session_id UUID REFERENCES public.call_sessions(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    resolution TEXT,
    handled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    handled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT reports_not_self CHECK (reporter_id IS NULL OR reporter_id <> reported_id)
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reported ON public.reports(reported_id, status);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON public.reports(reporter_id, created_at DESC);

ALTER TABLE public.account_sanctions DROP CONSTRAINT IF EXISTS account_sanctions_report_id_fkey;
ALTER TABLE public.account_sanctions ADD CONSTRAINT account_sanctions_report_id_fkey
    FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE SET NULL;

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reports FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON public.reports FROM authenticated;
GRANT SELECT, INSERT ON public.reports TO authenticated;

-- Un membre crée un signalement en son nom, jamais contre lui-même
DROP POLICY IF EXISTS "Signalements : création par un membre" ON public.reports;
CREATE POLICY "Signalements : création par un membre"
ON public.reports FOR INSERT TO authenticated
WITH CHECK (reporter_id = auth.uid() AND reported_id <> auth.uid());

-- Un membre ne lit que ses propres signalements ; les admins lisent tout
DROP POLICY IF EXISTS "Signalements : lecture de ses signalements ou admin" ON public.reports;
CREATE POLICY "Signalements : lecture de ses signalements ou admin"
ON public.reports FOR SELECT TO authenticated
USING (reporter_id = auth.uid() OR public.is_admin());

-- Contrôles à la création : champs serveur forcés, motif « autre » détaillé, appel concerné valide,
-- pas de doublon ouvert, 10 signalements par heure au maximum.
-- SECURITY INVOKER : `current_user` vaut `authenticated` pour une requête de l'application
-- (les requêtes ci-dessous ne lisent que les signalements et appels du membre lui-même).
CREATE OR REPLACE FUNCTION public.prepare_report()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF current_user NOT IN ('authenticated', 'anon') THEN
        RETURN NEW;
    END IF;

    NEW.status := 'open';
    NEW.resolution := NULL;
    NEW.handled_by := NULL;
    NEW.handled_at := NULL;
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

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prepare_report ON public.reports;
CREATE TRIGGER trg_prepare_report
BEFORE INSERT ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.prepare_report();

REVOKE ALL ON FUNCTION public.prepare_report() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 3. JOURNAL DES ACTIONS D'ADMINISTRATION
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    admin_label TEXT,
    action TEXT NOT NULL,
    -- Pas de clé étrangère : l'historique reste lisible après la suppression d'un compte
    target_user_id UUID,
    target_label TEXT,
    reason TEXT,
    details JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON public.admin_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_logs_target ON public.admin_logs(target_user_id, created_at DESC);

ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_logs FROM anon, authenticated;
GRANT SELECT ON public.admin_logs TO authenticated;

DROP POLICY IF EXISTS "Journal : lecture par les admins" ON public.admin_logs;
CREATE POLICY "Journal : lecture par les admins"
ON public.admin_logs FOR SELECT TO authenticated
USING (public.is_admin());

-- « Pseudo <e-mail> » d'un compte, figé dans le journal
CREATE OR REPLACE FUNCTION public._account_label(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT NULLIF(btrim(concat_ws(' ', NULLIF(p.first_name, ''), '<' || u.email || '>')), '')
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE u.id = p_user_id;
$$;

CREATE OR REPLACE FUNCTION public._admin_log(p_action TEXT, p_target UUID, p_reason TEXT, p_details JSONB DEFAULT '{}'::JSONB)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    VALUES (auth.uid(), public._account_label(auth.uid()), p_action, p_target, public._account_label(p_target),
            NULLIF(btrim(COALESCE(p_reason, '')), ''), COALESCE(p_details, '{}'::JSONB));
$$;

REVOKE ALL ON FUNCTION public._account_label(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._admin_log(TEXT, UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. FICHIERS : LES ADMINS PEUVENT CONSULTER ET RETIRER LES PHOTOS ET SELFIES
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admin : lecture des fichiers de profil" ON storage.objects;
CREATE POLICY "Admin : lecture des fichiers de profil"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id IN ('profile-photos', 'avatars', 'verification-selfies') AND public.is_admin());

DROP POLICY IF EXISTS "Admin : suppression des fichiers de profil" ON storage.objects;
CREATE POLICY "Admin : suppression des fichiers de profil"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id IN ('profile-photos', 'avatars', 'verification-selfies') AND public.is_admin());

-- ------------------------------------------------------------------------------
-- 5. COMPTES BLOQUÉS : NI APPEL, NI MESSAGE, NI HASARD
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_call_account_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE'
       AND NOT (NEW.status = 'in_progress' AND OLD.status IS DISTINCT FROM 'in_progress') THEN
        RETURN NEW;
    END IF;
    IF public.is_account_restricted(NEW.caller_id) OR public.is_account_restricted(NEW.receiver_id) THEN
        RAISE EXCEPTION 'KAREA_ACCOUNT_RESTRICTED';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_call_account_status ON public.call_sessions;
CREATE TRIGGER trg_enforce_call_account_status
BEFORE INSERT OR UPDATE OF status ON public.call_sessions
FOR EACH ROW EXECUTE FUNCTION public.enforce_call_account_status();

CREATE OR REPLACE FUNCTION public.enforce_message_account_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.is_account_restricted(NEW.sender_id) THEN
        RAISE EXCEPTION 'KAREA_ACCOUNT_RESTRICTED';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_message_account_status ON public.messages;
CREATE TRIGGER trg_enforce_message_account_status
BEFORE INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.enforce_message_account_status();

REVOKE ALL ON FUNCTION public.enforce_call_account_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_message_account_status() FROM PUBLIC, anon, authenticated;

-- HASARD : find_random_match() identique à la version 20261126120000 (elle-même basée sur la
-- version en production), avec en plus : refus pour un compte bloqué + exclusion des comptes bloqués.
CREATE OR REPLACE FUNCTION public.find_random_match()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_caller public.profiles;
    v_target_gender TEXT;
    v_last_hasard_partner_id UUID;
    v_matched_user public.profiles;
    v_session_id UUID := gen_random_uuid();
    v_session public.call_sessions;
    v_online_count INT := 0;
    v_channel_name TEXT;
    v_intro_price INT := 3;
    v_payer_id UUID;
BEGIN
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_caller FROM public.profiles WHERE id = v_caller_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil appelant introuvable.';
    END IF;

    IF v_caller.gender = 'male' THEN
        v_target_gender := 'female';
    ELSIF v_caller.gender = 'female' THEN
        v_target_gender := 'male';
    ELSE
        RETURN jsonb_build_object('success', false, 'reason', 'gender_unknown');
    END IF;

    -- Compte suspendu ou banni
    IF public.is_account_restricted(v_caller_id) THEN
        RETURN jsonb_build_object('success', false, 'reason', 'account_restricted');
    END IF;

    -- Vérification du profil obligatoire pour les femmes
    IF v_caller.gender = 'female' AND NOT v_caller.is_verified THEN
        RETURN jsonb_build_object('success', false, 'reason', 'verification_required');
    END IF;

    -- Si c'est l'homme qui lance, il doit avoir au moins 3 tokens
    IF v_caller.gender = 'male' AND COALESCE(v_caller.token_balance, 0) < v_intro_price THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'insufficient_balance',
            'required_tokens', v_intro_price,
            'current_balance', COALESCE(v_caller.token_balance, 0)
        );
    END IF;

    UPDATE public.profiles
    SET last_seen_at = NOW(), status = 'online', in_call = FALSE
    WHERE id = v_caller_id;

    -- Nettoyage des sessions fantômes
    UPDATE public.call_sessions
    SET status = 'missed', ended_at = NOW()
    WHERE status = 'ringing' AND created_at < (NOW() - INTERVAL '15 seconds');

    UPDATE public.call_sessions
    SET status = 'cancelled', ended_at = NOW()
    WHERE (caller_id = v_caller_id OR receiver_id = v_caller_id) AND status = 'ringing';

    UPDATE public.call_sessions
    SET status = 'ended', ended_at = NOW()
    WHERE status = 'in_progress' AND created_at < (NOW() - INTERVAL '5 minutes');

    UPDATE public.profiles p
    SET in_call = FALSE
    WHERE p.in_call = TRUE
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.caller_id = p.id OR cs.receiver_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      );

    -- Compteur (un homme n'est proposé que s'il a au moins 3 tokens)
    SELECT COUNT(*) INTO v_online_count
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND p.gender = v_target_gender
      AND p.last_seen_at >= (NOW() - INTERVAL '60 seconds')
      AND p.is_available_for_random IS NOT FALSE
      AND (p.gender <> 'female' OR p.is_verified)
      AND NOT (p.account_status = 'banned' OR (p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW())))
      AND p.in_call = FALSE
      AND (v_target_gender = 'female' OR COALESCE(p.token_balance, 0) >= v_intro_price)
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      );

    -- Dernier partenaire Hasard
    SELECT CASE WHEN caller_id = v_caller_id THEN receiver_id ELSE caller_id END
    INTO v_last_hasard_partner_id
    FROM public.call_sessions
    WHERE call_type = 'random'
      AND (caller_id = v_caller_id OR receiver_id = v_caller_id)
      AND status IN ('in_progress', 'ended')
    ORDER BY created_at DESC
    LIMIT 1;

    -- Sélection au hasard, avec verrou
    SELECT * INTO v_matched_user
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND p.gender = v_target_gender
      AND p.last_seen_at >= (NOW() - INTERVAL '60 seconds')
      AND p.is_available_for_random IS NOT FALSE
      AND (p.gender <> 'female' OR p.is_verified)
      AND NOT (p.account_status = 'banned' OR (p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW())))
      AND p.in_call = FALSE
      AND (v_target_gender = 'female' OR COALESCE(p.token_balance, 0) >= v_intro_price)
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      )
    ORDER BY
      (CASE WHEN v_last_hasard_partner_id IS NOT NULL AND p.id = v_last_hasard_partner_id THEN 2 ELSE 1 END),
      RANDOM()
    LIMIT 1
    FOR UPDATE OF p SKIP LOCKED;

    IF v_matched_user.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'no_user_available',
            'online_count', v_online_count,
            'target_gender', v_target_gender
        );
    END IF;

    -- L'homme paie toujours
    IF v_caller.gender = 'male' THEN
        v_payer_id := v_caller_id;
    ELSE
        v_payer_id := v_matched_user.id;
    END IF;

    v_channel_name := 'karea_' || v_session_id::text;

    INSERT INTO public.call_sessions (
        id, caller_id, receiver_id, status, call_type,
        price_per_minute, channel_name, created_at
    )
    VALUES (
        v_session_id, v_caller_id, v_matched_user.id, 'ringing', 'random',
        15, v_channel_name, NOW()
    )
    RETURNING * INTO v_session;

    UPDATE public.profiles
    SET in_call = TRUE, updated_at = NOW()
    WHERE id IN (v_caller_id, v_matched_user.id);

    RETURN jsonb_build_object(
        'success', true,
        'online_count', v_online_count,
        'target_gender', v_target_gender,
        'payer_id', v_payer_id,
        'session', to_jsonb(v_session),
        'partner', jsonb_build_object(
            'id', v_matched_user.id,
            'first_name', v_matched_user.first_name,
            'avatar_url', v_matched_user.avatar_url,
            'city', v_matched_user.city,
            'gender', v_matched_user.gender
        )
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. RPC MEMBRE
-- ------------------------------------------------------------------------------
-- Statut de mon compte : actif / suspendu (jusqu'à) / banni, motif, avertissement non lu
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

    SELECT * INTO v_warning FROM public.account_sanctions
    WHERE user_id = v_uid AND kind = 'warning' AND acknowledged_at IS NULL
    ORDER BY created_at DESC LIMIT 1;

    RETURN jsonb_build_object(
        'status', v_status,
        'until', CASE WHEN v_status = 'suspended' THEN v_profile.suspended_until END,
        'reason', v_sanction.reason,
        'warning', CASE WHEN v_warning.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', v_warning.id, 'reason', v_warning.reason, 'created_at', v_warning.created_at) END
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.acknowledge_account_warning(p_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.account_sanctions
    SET acknowledged_at = NOW()
    WHERE id = p_id AND user_id = auth.uid() AND kind = 'warning' AND acknowledged_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.get_my_account_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.acknowledge_account_warning(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_account_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.acknowledge_account_warning(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. RPC ADMINISTRATEUR
-- ------------------------------------------------------------------------------
-- 7.1 Vue d'ensemble. Les tables absentes (achats de crédits, retraits…) sont signalées
--     dans « missing_tables » au lieu de faire échouer la fonction.
CREATE OR REPLACE FUNCTION public.admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today TIMESTAMPTZ := date_trunc('day', NOW());
    v_week TIMESTAMPTZ := date_trunc('week', NOW());
    v_month TIMESTAMPTZ := date_trunc('month', NOW());
    v_start TIMESTAMPTZ := date_trunc('day', NOW()) - INTERVAL '29 days';
    v_users JSONB;
    v_countries JSONB;
    v_calls JSONB := jsonb_build_object('available', false);
    v_money JSONB := jsonb_build_object('available', false);
    v_purchases JSONB := jsonb_build_object('available', false);
    v_withdrawals JSONB := jsonb_build_object('available', false);
    v_verifications JSONB;
    v_reports JSONB;
    v_series JSONB;
    v_missing TEXT[] := ARRAY[]::TEXT[];
    v_has_calls BOOLEAN := to_regclass('public.call_sessions') IS NOT NULL;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT jsonb_build_object(
        'total', count(*),
        'male', count(*) FILTER (WHERE gender = 'male'),
        'female', count(*) FILTER (WHERE gender = 'female'),
        'today', count(*) FILTER (WHERE created_at >= v_today),
        'week', count(*) FILTER (WHERE created_at >= v_week),
        'month', count(*) FILTER (WHERE created_at >= v_month),
        'online', count(*) FILTER (WHERE status <> 'offline' AND last_seen_at >= NOW() - INTERVAL '60 seconds'),
        'suspended', count(*) FILTER (WHERE account_status = 'suspended' AND (suspended_until IS NULL OR suspended_until > NOW())),
        'banned', count(*) FILTER (WHERE account_status = 'banned')
    ) INTO v_users
    FROM public.profiles;

    SELECT COALESCE(jsonb_agg(jsonb_build_object('country', c, 'count', n) ORDER BY n DESC, c), '[]'::JSONB)
    INTO v_countries
    FROM (
        SELECT COALESCE(NULLIF(upper(btrim(country)), ''), '?') AS c, count(*) AS n
        FROM public.profiles
        GROUP BY 1
        ORDER BY 2 DESC, 1
        LIMIT 12
    ) t;

    IF v_has_calls THEN
        SELECT jsonb_build_object(
            'available', true,
            'today', count(*) FILTER (WHERE started_at >= v_today),
            'week', count(*) FILTER (WHERE started_at >= v_week),
            'month', count(*) FILTER (WHERE started_at >= v_month),
            'attempts_today', count(*) FILTER (WHERE created_at >= v_today),
            'avg_duration_seconds', COALESCE(round(avg(duration_seconds) FILTER (
                WHERE duration_seconds > 0 AND started_at >= v_start)), 0),
            'in_progress', count(*) FILTER (WHERE status = 'in_progress'
                AND COALESCE(started_at, created_at) >= NOW() - INTERVAL '3 hours')
        ) INTO v_calls
        FROM public.call_sessions;
    ELSE
        v_missing := array_append(v_missing, 'call_sessions (appels)');
    END IF;

    IF to_regclass('public.transactions') IS NOT NULL THEN
        -- Chaque cadeau crée deux lignes (gift_sent / gift_received) : une seule est comptée
        SELECT jsonb_build_object(
            'available', true,
            'revenue_month', COALESCE(sum(platform_fee) FILTER (WHERE created_at >= v_month), 0),
            'revenue_total', COALESCE(sum(platform_fee), 0),
            'spent_month', COALESCE(sum(amount) FILTER (WHERE created_at >= v_month), 0),
            'earnings_month', COALESCE(sum(payee_earnings) FILTER (WHERE created_at >= v_month), 0)
        ) INTO v_money
        FROM public.transactions
        WHERE type NOT IN ('gift_received', 'admin_credit', 'admin_debit');
    ELSE
        v_missing := array_append(v_missing, 'transactions (mouvements de crédits)');
    END IF;

    -- Achats de crédits : aucune table d'achats n'existe encore dans Karea
    IF to_regclass('public.token_purchases') IS NOT NULL THEN
        BEGIN
            EXECUTE 'SELECT jsonb_build_object(''available'', true, ''count_month'', count(*), ''tokens_month'', COALESCE(sum(tokens), 0))
                     FROM public.token_purchases WHERE created_at >= $1'
            INTO v_purchases USING v_month;
        EXCEPTION WHEN undefined_column THEN
            v_purchases := jsonb_build_object('available', false);
        END;
    ELSE
        v_missing := array_append(v_missing, 'token_purchases (achats de crédits)');
    END IF;

    -- Retraits des femmes : aucune table de retraits n'existe encore dans Karea
    IF to_regclass('public.withdrawals') IS NOT NULL THEN
        BEGIN
            EXECUTE 'SELECT jsonb_build_object(''available'', true, ''pending_count'', count(*), ''pending_amount'', COALESCE(sum(amount), 0))
                     FROM public.withdrawals WHERE status = ''pending'''
            INTO v_withdrawals;
        EXCEPTION WHEN undefined_column THEN
            v_withdrawals := jsonb_build_object('available', false);
        END;
    ELSE
        v_missing := array_append(v_missing, 'withdrawals (retraits des femmes)');
    END IF;

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE v.status = 'pending'),
        'verified', (SELECT count(*) FROM public.profiles WHERE gender = 'female' AND is_verified),
        'rejected', count(*) FILTER (WHERE v.status = 'rejected')
    ) INTO v_verifications
    FROM public.profile_verifications v;

    SELECT jsonb_build_object(
        'open', count(*) FILTER (WHERE status = 'open'),
        'open_minor', count(*) FILTER (WHERE status = 'open' AND reason = 'minor'),
        'flagged_profiles', (SELECT count(*) FROM (
            SELECT reported_id FROM public.reports WHERE status = 'open'
            GROUP BY reported_id HAVING count(*) >= 3) f)
    ) INTO v_reports
    FROM public.reports;

    SELECT jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'signups', (SELECT count(*) FROM public.profiles p WHERE p.created_at >= d AND p.created_at < d + INTERVAL '1 day'),
        'calls', CASE WHEN v_has_calls THEN (SELECT count(*) FROM public.call_sessions cs
                      WHERE cs.started_at >= d AND cs.started_at < d + INTERVAL '1 day') END
    ) ORDER BY d)
    INTO v_series
    FROM generate_series(v_start, v_today, INTERVAL '1 day') AS d;

    RETURN jsonb_build_object(
        'generated_at', NOW(),
        'users', v_users || jsonb_build_object('by_country', v_countries),
        'calls', v_calls,
        'money', v_money,
        'purchases', v_purchases,
        'withdrawals', v_withdrawals,
        'verifications', v_verifications,
        'reports', v_reports,
        'series', COALESCE(v_series, '[]'::JSONB),
        'missing_tables', to_jsonb(v_missing)
    );
END;
$$;

-- 7.2 Liste paginée des utilisateurs (recherche par pseudo ou e-mail, filtres, tri)
CREATE OR REPLACE FUNCTION public.admin_list_users(
    p_search TEXT DEFAULT NULL,
    p_gender TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL,
    p_verification TEXT DEFAULT NULL,
    p_account_status TEXT DEFAULT NULL,
    p_sort TEXT DEFAULT 'newest',
    p_limit INTEGER DEFAULT 25,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    first_name TEXT,
    email TEXT,
    gender TEXT,
    country TEXT,
    city TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ,
    status TEXT,
    in_call BOOLEAN,
    is_verified BOOLEAN,
    verification_status TEXT,
    account_status TEXT,
    suspended_until TIMESTAMPTZ,
    token_balance NUMERIC,
    earned_tokens NUMERIC,
    open_reports BIGINT,
    is_admin BOOLEAN,
    total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_search TEXT := lower(NULLIF(btrim(COALESCE(p_search, '')), ''));
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT
            p.id, p.first_name, u.email::TEXT AS email, p.gender, p.country, p.city, p.avatar_url,
            p.created_at, p.last_seen_at, p.status, p.in_call, p.is_verified,
            CASE
                WHEN p.gender <> 'female' THEN NULL
                WHEN p.is_verified THEN 'verified'
                WHEN v.status IN ('pending', 'rejected') THEN v.status
                ELSE 'not_submitted'
            END AS verification_status,
            CASE
                WHEN p.account_status = 'banned' THEN 'banned'
                WHEN p.account_status = 'suspended' AND (p.suspended_until IS NULL OR p.suspended_until > NOW()) THEN 'suspended'
                ELSE 'active'
            END AS account_status,
            p.suspended_until,
            p.token_balance::NUMERIC AS token_balance,
            p.earned_tokens::NUMERIC AS earned_tokens,
            (SELECT count(*) FROM public.reports r WHERE r.reported_id = p.id AND r.status = 'open') AS open_reports,
            EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p.id) AS is_admin
        FROM public.profiles p
        LEFT JOIN auth.users u ON u.id = p.id
        LEFT JOIN public.profile_verifications v ON v.user_id = p.id
    )
    SELECT b.*, count(*) OVER () AS total_count
    FROM base b
    WHERE (v_search IS NULL
           OR strpos(lower(COALESCE(b.first_name, '')), v_search) > 0
           OR strpos(lower(COALESCE(b.email, '')), v_search) > 0)
      AND (p_gender IS NULL OR b.gender = p_gender)
      AND (p_country IS NULL OR upper(b.country) = upper(p_country))
      AND (p_verification IS NULL OR b.verification_status = p_verification)
      AND (p_account_status IS NULL OR b.account_status = p_account_status)
    ORDER BY
        CASE WHEN p_sort = 'oldest' THEN b.created_at END ASC,
        CASE WHEN p_sort = 'reports' THEN b.open_reports END DESC,
        b.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

-- 7.3 Fiche complète d'un utilisateur
CREATE OR REPLACE FUNCTION public.admin_get_user(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_user auth.users;
    v_result JSONB;
    v_calls JSONB := '[]'::JSONB;
    v_transactions JSONB := '[]'::JSONB;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF v_profile.id IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_user FROM auth.users WHERE id = p_user_id;

    IF to_regclass('public.call_sessions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(c ORDER BY c->>'created_at' DESC), '[]'::JSONB) INTO v_calls
        FROM (
            SELECT jsonb_build_object(
                'id', cs.id,
                'created_at', cs.created_at,
                'started_at', cs.started_at,
                'ended_at', cs.ended_at,
                'status', cs.status,
                'call_type', cs.call_type,
                'duration_seconds', COALESCE(cs.duration_seconds, 0),
                'total_cost', COALESCE(cs.total_cost, 0),
                'is_caller', cs.caller_id = p_user_id,
                'partner_id', CASE WHEN cs.caller_id = p_user_id THEN cs.receiver_id ELSE cs.caller_id END,
                'partner_name', pp.first_name
            ) AS c
            FROM public.call_sessions cs
            LEFT JOIN public.profiles pp ON pp.id = CASE WHEN cs.caller_id = p_user_id THEN cs.receiver_id ELSE cs.caller_id END
            WHERE cs.caller_id = p_user_id OR cs.receiver_id = p_user_id
            ORDER BY cs.created_at DESC
            LIMIT 50
        ) t;
    END IF;

    IF to_regclass('public.transactions') IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(x ORDER BY x->>'created_at' DESC), '[]'::JSONB) INTO v_transactions
        FROM (
            SELECT to_jsonb(t) || jsonb_build_object('is_payer', t.payer_id = p_user_id) AS x
            FROM public.transactions t
            WHERE (t.payer_id = p_user_id AND t.type <> 'gift_received')
               OR (t.payee_id = p_user_id AND t.type NOT IN ('gift_sent'))
            ORDER BY t.created_at DESC
            LIMIT 50
        ) t;
    END IF;

    SELECT jsonb_build_object(
        'profile', to_jsonb(v_profile),
        'email', v_user.email,
        'provider', v_user.raw_app_meta_data->>'provider',
        'signed_up_at', v_user.created_at,
        'last_sign_in_at', v_user.last_sign_in_at,
        'is_admin', EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p_user_id),
        'account_status', CASE
            WHEN v_profile.account_status = 'banned' THEN 'banned'
            WHEN v_profile.account_status = 'suspended' AND (v_profile.suspended_until IS NULL OR v_profile.suspended_until > NOW()) THEN 'suspended'
            ELSE 'active' END,
        'verification', (SELECT to_jsonb(v) FROM public.profile_verifications v WHERE v.user_id = p_user_id),
        'photos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', ph.id, 'storage_path', ph.storage_path, 'thumb_path', ph.thumb_path,
                'status', ph.status, 'position', ph.position, 'created_at', ph.created_at
            ) ORDER BY ph.position)
            FROM public.profile_photos ph WHERE ph.user_id = p_user_id AND ph.status = 'ready'), '[]'::JSONB),
        'sanctions', COALESCE((
            SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC)
            FROM (SELECT * FROM public.account_sanctions WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 30) s), '[]'::JSONB),
        'reports_received', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'resolution', r.resolution,
                'created_at', r.created_at, 'call_session_id', r.call_session_id,
                'reporter_id', r.reporter_id, 'reporter_name', rp.first_name
            ) ORDER BY r.created_at DESC)
            FROM public.reports r LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
            WHERE r.reported_id = p_user_id), '[]'::JSONB),
        'reports_made', (SELECT count(*) FROM public.reports r WHERE r.reporter_id = p_user_id),
        'calls', v_calls,
        'transactions', v_transactions,
        'credit_adjustments', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('created_at', l.created_at, 'reason', l.reason, 'details', l.details, 'admin', l.admin_label)
                   ORDER BY l.created_at DESC)
            FROM public.admin_logs l WHERE l.target_user_id = p_user_id AND l.action = 'adjust_credits'), '[]'::JSONB),
        'logs', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('created_at', l.created_at, 'action', l.action, 'reason', l.reason,
                   'details', l.details, 'admin', l.admin_label) ORDER BY l.created_at DESC)
            FROM (SELECT * FROM public.admin_logs WHERE target_user_id = p_user_id ORDER BY created_at DESC LIMIT 50) l), '[]'::JSONB)
    ) INTO v_result;

    RETURN v_result;
END;
$$;

-- 7.4 Avertir, suspendre (1, 7 ou 30 jours), bannir, réactiver
CREATE OR REPLACE FUNCTION public.admin_set_account_status(
    p_user_id UUID,
    p_action TEXT,
    p_reason TEXT,
    p_days INTEGER DEFAULT NULL,
    p_report_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_until TIMESTAMPTZ;
    v_kind TEXT;
    v_status TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF p_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_TARGET_IS_ADMIN';
    END IF;
    IF p_action NOT IN ('warn', 'suspend', 'ban', 'reactivate') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;
    IF p_action <> 'reactivate' AND v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    v_reason := left(COALESCE(v_reason, 'Réactivation du compte'), 1000);

    PERFORM set_config('karea.internal_admin', 'true', true);

    IF p_action = 'suspend' THEN
        IF p_days IS NULL OR p_days NOT IN (1, 7, 30) THEN
            RAISE EXCEPTION 'KAREA_INVALID_DURATION';
        END IF;
        v_until := NOW() + make_interval(days => p_days);
        UPDATE public.profiles SET account_status = 'suspended', suspended_until = v_until, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'suspension';
        v_status := 'suspended';
    ELSIF p_action = 'ban' THEN
        UPDATE public.profiles SET account_status = 'banned', suspended_until = NULL, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'ban';
        v_status := 'banned';
    ELSIF p_action = 'reactivate' THEN
        UPDATE public.profiles SET account_status = 'active', suspended_until = NULL, updated_at = NOW()
        WHERE id = p_user_id;
        v_kind := 'reactivation';
        v_status := 'active';
    ELSE
        v_kind := 'warning';
        v_status := CASE WHEN public.is_account_restricted(p_user_id) THEN NULL ELSE 'active' END;
    END IF;

    PERFORM set_config('karea.internal_admin', 'false', true);

    INSERT INTO public.account_sanctions (user_id, kind, reason, ends_at, report_id, created_by)
    VALUES (p_user_id, v_kind, v_reason, v_until, p_report_id, auth.uid());

    PERFORM public._admin_log(
        CASE p_action WHEN 'warn' THEN 'warn_user' WHEN 'suspend' THEN 'suspend_user'
                      WHEN 'ban' THEN 'ban_user' ELSE 'reactivate_user' END,
        p_user_id, v_reason,
        jsonb_strip_nulls(jsonb_build_object('days', p_days, 'until', v_until, 'report_id', p_report_id)));

    RETURN jsonb_build_object('status', v_status, 'until', v_until);
END;
$$;

-- 7.5 Modifier le pseudo et le pays
CREATE OR REPLACE FUNCTION public.admin_update_profile(
    p_user_id UUID,
    p_first_name TEXT,
    p_country TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old public.profiles;
    v_name TEXT := NULLIF(btrim(COALESCE(p_first_name, '')), '');
    v_country TEXT := upper(NULLIF(btrim(COALESCE(p_country, '')), ''));
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT * INTO v_old FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF v_old.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF v_name IS NULL OR char_length(v_name) > 40 THEN
        RAISE EXCEPTION 'KAREA_INVALID_NAME';
    END IF;
    IF v_country IS NOT NULL AND v_country !~ '^[A-Z]{2}$' THEN
        RAISE EXCEPTION 'KAREA_INVALID_COUNTRY';
    END IF;

    UPDATE public.profiles SET first_name = v_name, country = v_country, updated_at = NOW()
    WHERE id = p_user_id;

    PERFORM public._admin_log('update_profile', p_user_id, p_reason, jsonb_build_object(
        'before', jsonb_build_object('first_name', v_old.first_name, 'country', v_old.country),
        'after', jsonb_build_object('first_name', v_name, 'country', v_country)));

    RETURN jsonb_build_object('first_name', v_name, 'country', v_country);
END;
$$;

-- 7.6 Photo de profil : en choisir une dans la galerie (p_photo_id) ou la retirer (NULL).
--     Renvoie le fichier importé à supprimer du bucket `avatars`, s'il y en avait un.
CREATE OR REPLACE FUNCTION public.admin_set_profile_photo(
    p_user_id UUID,
    p_photo_id UUID,
    p_public_url TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old TEXT;
    v_photo public.profile_photos;
    v_new TEXT;
    v_old_path TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    SELECT avatar_url INTO v_old FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;

    IF p_photo_id IS NOT NULL THEN
        SELECT * INTO v_photo FROM public.profile_photos
        WHERE id = p_photo_id AND user_id = p_user_id AND status = 'ready';
        IF v_photo.id IS NULL THEN
            RAISE EXCEPTION 'PHOTO_NOT_FOUND';
        END IF;
        v_new := split_part(COALESCE(p_public_url, ''), '?', 1);
        IF (v_new !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-photos/'
            AND v_new !~ '^http://(127\.0\.0\.1|localhost)(:[0-9]+)?/storage/v1/object/public/profile-photos/')
           OR right(v_new, length('/profile-photos/' || v_photo.storage_path)) <> '/profile-photos/' || v_photo.storage_path THEN
            RAISE EXCEPTION 'INVALID_AVATAR_URL';
        END IF;
    END IF;

    UPDATE public.profiles SET avatar_url = v_new, updated_at = NOW() WHERE id = p_user_id;

    -- Ancienne photo importée (bucket avatars) de ce compte : fichier à supprimer
    v_old_path := substring(split_part(COALESCE(v_old, ''), '?', 1) FROM '/storage/v1/object/public/avatars/(.+)$');
    IF v_old_path IS NOT NULL AND (split_part(v_old_path, '/', 1) <> p_user_id::TEXT OR v_old_path LIKE '%..%') THEN
        v_old_path := NULL;
    END IF;

    PERFORM public._admin_log(CASE WHEN v_new IS NULL THEN 'remove_profile_photo' ELSE 'set_profile_photo' END,
        p_user_id, p_reason, jsonb_strip_nulls(jsonb_build_object('before', v_old, 'after', v_new)));

    RETURN jsonb_build_object('avatar_url', v_new, 'remove_avatar_paths',
        CASE WHEN v_old_path IS NULL THEN '[]'::JSONB ELSE jsonb_build_array(v_old_path) END);
END;
$$;

-- 7.7 Retirer une photo de galerie inappropriée. Renvoie les fichiers à supprimer.
CREATE OR REPLACE FUNCTION public.admin_remove_photo(p_photo_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_photo public.profile_photos;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    SELECT * INTO v_photo FROM public.profile_photos WHERE id = p_photo_id;
    IF v_photo.id IS NULL THEN
        RAISE EXCEPTION 'PHOTO_NOT_FOUND';
    END IF;

    -- La base désigne une autre photo de profil si celle-ci l'était (trigger de la migration 20261126150000)
    DELETE FROM public.profile_photos WHERE id = p_photo_id;

    PERFORM public._admin_log('remove_photo', v_photo.user_id, v_reason,
        jsonb_build_object('photo_id', v_photo.id, 'storage_path', v_photo.storage_path));

    RETURN jsonb_build_object('paths', to_jsonb(array_remove(ARRAY[
        v_photo.storage_path, v_photo.thumb_path, v_photo.pending_storage_path, v_photo.pending_thumb_path], NULL)));
END;
$$;

-- 7.8 Ajuster les crédits (tokens des hommes, gains des femmes) avec un motif.
--     Le mouvement est tracé dans le journal admin ; la facturation des appels n'est pas modifiée.
CREATE OR REPLACE FUNCTION public.admin_adjust_credits(
    p_user_id UUID,
    p_amount INTEGER,
    p_reason TEXT,
    p_wallet TEXT DEFAULT 'tokens'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_before NUMERIC;
    v_after NUMERIC;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF p_amount IS NULL OR p_amount = 0 OR abs(p_amount) > 1000000 THEN
        RAISE EXCEPTION 'KAREA_INVALID_AMOUNT';
    END IF;
    IF p_wallet NOT IN ('tokens', 'earnings') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
    IF v_profile.id IS NULL THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;

    v_before := CASE WHEN p_wallet = 'tokens' THEN v_profile.token_balance ELSE v_profile.earned_tokens END;
    v_after := COALESCE(v_before, 0) + p_amount;
    IF v_after < 0 THEN
        RAISE EXCEPTION 'KAREA_BALANCE_NEGATIVE';
    END IF;

    -- Drapeau du trigger de protection des soldes (migration 20261009180000)
    PERFORM set_config('karea.internal_billing', 'true', true);
    IF p_wallet = 'tokens' THEN
        UPDATE public.profiles SET token_balance = v_after, updated_at = NOW() WHERE id = p_user_id;
    ELSE
        UPDATE public.profiles SET earned_tokens = v_after, updated_at = NOW() WHERE id = p_user_id;
    END IF;
    PERFORM set_config('karea.internal_billing', 'false', true);

    PERFORM public._admin_log('adjust_credits', p_user_id, left(v_reason, 1000), jsonb_build_object(
        'wallet', p_wallet, 'amount', p_amount, 'before', v_before, 'after', v_after));

    RETURN jsonb_build_object('wallet', p_wallet, 'before', v_before, 'after', v_after);
END;
$$;

-- 7.9 Supprimer définitivement un compte et ses données. Renvoie les fichiers à retirer du
--     stockage (photos, photo importée, selfies), que l'interface supprime ensuite.
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_label TEXT;
    v_photos TEXT[];
    v_avatars TEXT[];
    v_selfies TEXT[];
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_USER_NOT_FOUND';
    END IF;
    IF p_user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = p_user_id) THEN
        RAISE EXCEPTION 'KAREA_TARGET_IS_ADMIN';
    END IF;

    v_label := public._account_label(p_user_id);

    SELECT COALESCE(array_agg(DISTINCT path), ARRAY[]::TEXT[]) INTO v_photos FROM (
        SELECT unnest(ARRAY[storage_path, thumb_path, pending_storage_path, pending_thumb_path]) AS path
        FROM public.profile_photos WHERE user_id = p_user_id
        UNION
        SELECT name FROM storage.objects WHERE bucket_id = 'profile-photos' AND name LIKE p_user_id::TEXT || '/%'
    ) t WHERE path IS NOT NULL;

    SELECT COALESCE(array_agg(name), ARRAY[]::TEXT[]) INTO v_avatars
    FROM storage.objects WHERE bucket_id = 'avatars' AND name LIKE p_user_id::TEXT || '/%';

    SELECT COALESCE(array_agg(name), ARRAY[]::TEXT[]) INTO v_selfies
    FROM storage.objects WHERE bucket_id = 'verification-selfies' AND name LIKE p_user_id::TEXT || '/%';

    -- Anciennes versions de Storage : propriétaire des fichiers lié au compte
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'storage.objects'::regclass AND confrelid = 'auth.users'::regclass AND contype = 'f'
    ) THEN
        UPDATE storage.objects SET owner = NULL WHERE owner = p_user_id;
    END IF;

    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    VALUES (auth.uid(), public._account_label(auth.uid()), 'delete_user', p_user_id, v_label, left(v_reason, 1000),
            jsonb_build_object('photos', cardinality(v_photos), 'avatars', cardinality(v_avatars), 'selfies', cardinality(v_selfies)));

    -- Profil, photos, vérification, appels, messages, abonnements, signalements reçus… (ON DELETE CASCADE)
    DELETE FROM auth.users WHERE id = p_user_id;

    -- Les fichiers sont retirés par l'interface d'administration : rien ne reste en file pour ce compte
    DELETE FROM public.profile_photo_storage_cleanup WHERE user_id = p_user_id;
    DELETE FROM public.profile_photo_upload_events WHERE user_id = p_user_id;

    RETURN jsonb_build_object(
        'profile_photos', to_jsonb(v_photos),
        'avatars', to_jsonb(v_avatars),
        'selfies', to_jsonb(v_selfies)
    );
END;
$$;

-- 7.10 Vérifications : liste par statut + validation / refus tracés dans le journal
CREATE OR REPLACE FUNCTION public.admin_list_verifications(p_status TEXT DEFAULT 'pending')
RETURNS TABLE (
    user_id UUID,
    first_name TEXT,
    avatar_url TEXT,
    city TEXT,
    country TEXT,
    birthdate DATE,
    selfie_path TEXT,
    submitted_at TIMESTAMPTZ,
    status TEXT,
    rejection_reason TEXT,
    reviewed_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    SELECT v.user_id, p.first_name, p.avatar_url, p.city, p.country, p.birthdate, v.selfie_path, v.submitted_at,
           v.status, v.rejection_reason, v.reviewed_at
    FROM public.profile_verifications v
    JOIN public.profiles p ON p.id = v.user_id
    WHERE p.gender = 'female' AND v.status = COALESCE(p_status, 'pending')
    ORDER BY CASE WHEN COALESCE(p_status, 'pending') = 'pending' THEN v.submitted_at END ASC,
             v.reviewed_at DESC NULLS LAST, v.submitted_at DESC
    LIMIT 200;
END;
$$;

-- Identique à la version 20261126120000, avec en plus l'écriture dans le journal
CREATE OR REPLACE FUNCTION public.admin_review_verification(
    p_user_id UUID,
    p_approve BOOLEAN,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row public.profile_verifications;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
    v_status TEXT := CASE WHEN p_approve THEN 'verified' ELSE 'rejected' END;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = p_user_id FOR UPDATE;

    IF v_row.user_id IS NULL OR v_row.status <> 'pending' THEN
        RAISE EXCEPTION 'KAREA_NOT_PENDING';
    END IF;

    IF NOT p_approve AND v_reason IS NULL THEN
        RAISE EXCEPTION 'KAREA_REASON_REQUIRED';
    END IF;

    UPDATE public.profile_verifications
    SET status = v_status,
        rejection_reason = CASE WHEN p_approve THEN NULL ELSE left(v_reason, 500) END,
        reviewed_at = NOW(),
        reviewed_by = auth.uid()
    WHERE user_id = p_user_id;

    PERFORM set_config('karea.internal_verification', 'true', true);
    UPDATE public.profiles
    SET is_verified = p_approve, updated_at = NOW()
    WHERE id = p_user_id AND gender = 'female';
    PERFORM set_config('karea.internal_verification', 'false', true);

    PERFORM public._admin_log(CASE WHEN p_approve THEN 'approve_verification' ELSE 'reject_verification' END,
        p_user_id, CASE WHEN p_approve THEN NULL ELSE left(v_reason, 500) END, '{}'::JSONB);

    RETURN jsonb_build_object('user_id', p_user_id, 'status', v_status);
END;
$$;

-- 7.11 Signalements : « mineur » ouverts d'abord, puis les plus récents
CREATE OR REPLACE FUNCTION public.admin_list_reports(
    p_status TEXT DEFAULT 'open',
    p_limit INTEGER DEFAULT 30,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    reason TEXT,
    details TEXT,
    status TEXT,
    resolution TEXT,
    created_at TIMESTAMPTZ,
    handled_at TIMESTAMPTZ,
    call_session_id UUID,
    reporter_id UUID,
    reporter_name TEXT,
    reported_id UUID,
    reported_name TEXT,
    reported_avatar TEXT,
    reported_gender TEXT,
    reported_account_status TEXT,
    reported_open_reports BIGINT,
    total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    SELECT r.id, r.reason, r.details, r.status, r.resolution, r.created_at, r.handled_at, r.call_session_id,
           r.reporter_id, rp.first_name, r.reported_id, tp.first_name, tp.avatar_url, tp.gender,
           CASE
               WHEN tp.account_status = 'banned' THEN 'banned'
               WHEN tp.account_status = 'suspended' AND (tp.suspended_until IS NULL OR tp.suspended_until > NOW()) THEN 'suspended'
               ELSE 'active'
           END,
           (SELECT count(*) FROM public.reports o WHERE o.reported_id = r.reported_id AND o.status = 'open'),
           count(*) OVER ()
    FROM public.reports r
    LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
    JOIN public.profiles tp ON tp.id = r.reported_id
    WHERE COALESCE(p_status, 'open') = 'all' OR r.status = COALESCE(p_status, 'open')
    ORDER BY (r.status = 'open' AND r.reason = 'minor') DESC, r.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

-- Traiter un signalement : rejeter, classer, avertir, suspendre ou bannir la personne signalée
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
    IF p_action NOT IN ('dismiss', 'resolve', 'warn', 'suspend', 'ban') THEN
        RAISE EXCEPTION 'KAREA_INVALID_ACTION';
    END IF;

    IF p_action IN ('warn', 'suspend', 'ban') THEN
        v_result := public.admin_set_account_status(v_report.reported_id, p_action, p_reason, p_days, p_report_id);
    END IF;

    UPDATE public.reports
    SET status = CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END,
        resolution = p_action,
        handled_by = auth.uid(),
        handled_at = NOW()
    WHERE id = p_report_id;

    PERFORM public._admin_log(CASE WHEN p_action = 'dismiss' THEN 'dismiss_report' ELSE 'resolve_report' END,
        v_report.reported_id, p_reason,
        jsonb_build_object('report_id', p_report_id, 'report_reason', v_report.reason, 'action', p_action));

    RETURN v_result || jsonb_build_object('report_status', CASE WHEN p_action = 'dismiss' THEN 'dismissed' ELSE 'resolved' END);
END;
$$;

-- 7.12 Journal
CREATE OR REPLACE FUNCTION public.admin_list_logs(
    p_action TEXT DEFAULT NULL,
    p_target UUID DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    created_at TIMESTAMPTZ,
    admin_label TEXT,
    action TEXT,
    target_user_id UUID,
    target_label TEXT,
    reason TEXT,
    details JSONB,
    total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'KAREA_ADMIN_ONLY';
    END IF;

    RETURN QUERY
    SELECT l.id, l.created_at, l.admin_label, l.action, l.target_user_id, l.target_label, l.reason, l.details,
           count(*) OVER ()
    FROM public.admin_logs l
    WHERE (p_action IS NULL OR l.action = p_action)
      AND (p_target IS NULL OR l.target_user_id = p_target)
    ORDER BY l.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

-- Droits : appelables par les membres connectés, mais chaque fonction refuse les non-admins
DO $$
DECLARE
    v_fn TEXT;
BEGIN
    FOREACH v_fn IN ARRAY ARRAY[
        'public.admin_dashboard_stats()',
        'public.admin_list_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER)',
        'public.admin_get_user(UUID)',
        'public.admin_set_account_status(UUID, TEXT, TEXT, INTEGER, UUID)',
        'public.admin_update_profile(UUID, TEXT, TEXT, TEXT)',
        'public.admin_set_profile_photo(UUID, UUID, TEXT, TEXT)',
        'public.admin_remove_photo(UUID, TEXT)',
        'public.admin_adjust_credits(UUID, INTEGER, TEXT, TEXT)',
        'public.admin_delete_user(UUID, TEXT)',
        'public.admin_list_verifications(TEXT)',
        'public.admin_review_verification(UUID, BOOLEAN, TEXT)',
        'public.admin_list_reports(TEXT, INTEGER, INTEGER)',
        'public.admin_handle_report(UUID, TEXT, TEXT, INTEGER)',
        'public.admin_list_logs(TEXT, UUID, INTEGER, INTEGER)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_fn);
    END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 8. CONTRÔLES FINAUX
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.reports') IS NULL OR to_regclass('public.admin_logs') IS NULL
       OR to_regclass('public.account_sanctions') IS NULL THEN
        RAISE EXCEPTION 'ERREUR : tables reports / admin_logs / account_sanctions absentes.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'account_status'
    ) THEN
        RAISE EXCEPTION 'ERREUR : la colonne profiles.account_status est absente.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_enforce_call_account_status')
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_protect_profile_account_status') THEN
        RAISE EXCEPTION 'ERREUR : triggers de statut du compte absents.';
    END IF;
    IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'verification-selfies' AND public = true) THEN
        RAISE EXCEPTION 'ERREUR : le bucket des selfies de vérification doit rester privé.';
    END IF;
    RAISE NOTICE 'CONFIRMATION : tableau de bord admin installé (signalements, sanctions, journal).';
END $$;

NOTIFY pgrst, 'reload schema';
