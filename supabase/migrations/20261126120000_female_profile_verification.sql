-- ==============================================================================
-- KAREA - MIGRATION 20261126120000 : VÉRIFICATION DES PROFILS FEMMES
-- ==============================================================================
-- Concerne UNIQUEMENT les profils femmes (les hommes n'ont aucune vérification).
--  1. Rôle administrateur : table admin_users + fonction is_admin()
--  2. profiles.is_verified (public, pour le badge) protégé contre toute auto-modification
--  3. Table privée profile_verifications (statut, selfie, motif de refus)
--  4. Bucket PRIVÉ verification-selfies + politiques storage
--  5. RPC utilisatrice : get_my_verification(), submit_verification_selfie()
--  6. RPC admin : admin_list_pending_verifications(), admin_review_verification()
--  7. Blocage des appels (création / acceptation) impliquant une femme non vérifiée
--  8. Blocage de tout gain (earned_tokens) pour une femme non vérifiée
--  9. find_random_match() : exclusion des femmes non vérifiées
--
-- Nommer un administrateur (SQL editor) :
--   INSERT INTO public.admin_users (user_id)
--   SELECT id FROM auth.users WHERE email = 'adresse@exemple.com';
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. ADMINISTRATEURS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
-- Aucune politique : la table n'est lisible / modifiable que via le SQL editor ou la clé service.
REVOKE ALL ON public.admin_users FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. INDICATEUR PUBLIC profiles.is_verified (badge « Profil vérifié »)
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE;

-- Seules les fonctions internes (drapeau karea.internal_verification) peuvent le modifier.
CREATE OR REPLACE FUNCTION public.protect_profile_verification_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_setting('karea.internal_verification', true) = 'true' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.is_verified := FALSE;
    ELSIF NEW.is_verified IS DISTINCT FROM OLD.is_verified THEN
        RAISE EXCEPTION 'Modification directe du statut de vérification non autorisée.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_verification_flag ON public.profiles;
CREATE TRIGGER trg_protect_profile_verification_flag
BEFORE INSERT OR UPDATE OF is_verified ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_profile_verification_flag();

-- ------------------------------------------------------------------------------
-- 3. DEMANDES DE VÉRIFICATION (PRIVÉES)
--    Absence de ligne = « non soumis ».
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_verifications (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'rejected')),
    selfie_path TEXT NOT NULL,
    rejection_reason TEXT CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_profile_verifications_pending
ON public.profile_verifications(submitted_at)
WHERE status = 'pending';

ALTER TABLE public.profile_verifications ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.profile_verifications FROM anon, authenticated;
GRANT SELECT ON public.profile_verifications TO authenticated;

DROP POLICY IF EXISTS "Vérification : lecture par la titulaire ou un admin" ON public.profile_verifications;
CREATE POLICY "Vérification : lecture par la titulaire ou un admin"
ON public.profile_verifications FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

-- ------------------------------------------------------------------------------
-- 4. BUCKET PRIVÉ DES SELFIES
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('verification-selfies', 'verification-selfies', false, 5242880, ARRAY['image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Le selfie actuellement soumis (en attente, validé ou refusé) ne peut pas être supprimé.
CREATE OR REPLACE FUNCTION public.is_current_verification_selfie(p_path TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (SELECT 1 FROM public.profile_verifications WHERE selfie_path = p_path);
$$;

REVOKE ALL ON FUNCTION public.is_current_verification_selfie(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_verification_selfie(TEXT) TO authenticated;

DROP POLICY IF EXISTS "Selfies de vérification : envoi par la titulaire" ON storage.objects;
CREATE POLICY "Selfies de vérification : envoi par la titulaire"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'verification-selfies'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.gender = 'female')
);

-- Lecture : la titulaire (ses propres fichiers) et les administrateurs uniquement.
DROP POLICY IF EXISTS "Selfies de vérification : lecture titulaire et admins" ON storage.objects;
CREATE POLICY "Selfies de vérification : lecture titulaire et admins"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'verification-selfies'
    AND (split_part(name, '/', 1) = auth.uid()::TEXT OR public.is_admin())
);

-- Suppression : seulement les anciens selfies de la titulaire (jamais celui en cours d'examen).
DROP POLICY IF EXISTS "Selfies de vérification : suppression des anciens fichiers" ON storage.objects;
CREATE POLICY "Selfies de vérification : suppression des anciens fichiers"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'verification-selfies'
    AND split_part(name, '/', 1) = auth.uid()::TEXT
    AND NOT public.is_current_verification_selfie(name)
);

-- ------------------------------------------------------------------------------
-- 5. RPC UTILISATRICE
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_profile_photo(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = p_user_id AND COALESCE(btrim(p.avatar_url), '') <> ''
    )
    OR EXISTS (
        SELECT 1 FROM public.profile_photos ph
        WHERE ph.user_id = p_user_id AND ph.status = 'ready'
    );
$$;

REVOKE ALL ON FUNCTION public.has_profile_photo(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_verification()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_row public.profile_verifications;
    v_status TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

    IF v_profile.id IS NULL OR v_profile.gender <> 'female' THEN
        RETURN jsonb_build_object('applicable', false, 'status', 'not_submitted', 'has_photo', false);
    END IF;

    SELECT * INTO v_row FROM public.profile_verifications WHERE user_id = v_uid;

    -- profiles.is_verified fait foi pour le statut « vérifié »
    v_status := CASE
        WHEN v_profile.is_verified THEN 'verified'
        WHEN v_row.user_id IS NULL OR v_row.status = 'verified' THEN 'not_submitted'
        ELSE v_row.status
    END;

    RETURN jsonb_build_object(
        'applicable', true,
        'status', v_status,
        'rejection_reason', CASE WHEN v_status = 'rejected' THEN v_row.rejection_reason END,
        'submitted_at', v_row.submitted_at,
        'reviewed_at', v_row.reviewed_at,
        'has_photo', public.has_profile_photo(v_uid)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_verification_selfie(p_path TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_profile public.profiles;
    v_existing public.profile_verifications;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

    IF v_profile.id IS NULL OR v_profile.gender <> 'female' THEN
        RAISE EXCEPTION 'KAREA_VERIFICATION_NOT_APPLICABLE';
    END IF;

    IF v_profile.is_verified THEN
        RAISE EXCEPTION 'KAREA_ALREADY_VERIFIED';
    END IF;

    IF NOT public.has_profile_photo(v_uid) THEN
        RAISE EXCEPTION 'KAREA_PHOTO_REQUIRED';
    END IF;

    IF p_path IS NULL
       OR split_part(p_path, '/', 1) <> v_uid::TEXT
       OR p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$' THEN
        RAISE EXCEPTION 'KAREA_INVALID_SELFIE';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM storage.objects o
        WHERE o.bucket_id = 'verification-selfies'
          AND o.name = p_path
          AND COALESCE(o.metadata->>'mimetype', '') IN ('image/jpeg', 'image/webp')
          AND COALESCE((o.metadata->>'size')::BIGINT, 0) BETWEEN 1 AND 5242880
    ) THEN
        RAISE EXCEPTION 'KAREA_INVALID_SELFIE';
    END IF;

    SELECT * INTO v_existing FROM public.profile_verifications WHERE user_id = v_uid FOR UPDATE;

    IF v_existing.status = 'pending' THEN
        RAISE EXCEPTION 'KAREA_VERIFICATION_PENDING';
    END IF;

    INSERT INTO public.profile_verifications (user_id, status, selfie_path, submitted_at)
    VALUES (v_uid, 'pending', p_path, NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET status = 'pending',
        selfie_path = EXCLUDED.selfie_path,
        rejection_reason = NULL,
        submitted_at = NOW(),
        reviewed_at = NULL,
        reviewed_by = NULL;

    RETURN jsonb_build_object('status', 'pending', 'previous_path', v_existing.selfie_path);
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_verification() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_verification_selfie(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_verification() TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_verification_selfie(TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. RPC ADMINISTRATEUR
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_pending_verifications()
RETURNS TABLE (
    user_id UUID,
    first_name TEXT,
    avatar_url TEXT,
    city TEXT,
    country TEXT,
    birthdate DATE,
    selfie_path TEXT,
    submitted_at TIMESTAMPTZ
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
    SELECT v.user_id, p.first_name, p.avatar_url, p.city, p.country, p.birthdate, v.selfie_path, v.submitted_at
    FROM public.profile_verifications v
    JOIN public.profiles p ON p.id = v.user_id
    WHERE v.status = 'pending'
      AND p.gender = 'female'
    ORDER BY v.submitted_at ASC;
END;
$$;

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

    RETURN jsonb_build_object('user_id', p_user_id, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_pending_verifications() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_verification(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_pending_verifications() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_verification(UUID, BOOLEAN, TEXT) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. APPELS : aucune session ne peut être créée ni acceptée avec une femme non vérifiée
--    (s'applique à tous les chemins : galerie, Hasard, requêtes directes)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_call_verification()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_blocked_id UUID;
BEGIN
    IF TG_OP = 'UPDATE'
       AND NOT (NEW.status = 'in_progress' AND OLD.status IS DISTINCT FROM 'in_progress') THEN
        RETURN NEW;
    END IF;

    SELECT p.id INTO v_blocked_id
    FROM public.profiles p
    WHERE p.id IN (NEW.caller_id, NEW.receiver_id)
      AND p.gender = 'female'
      AND NOT p.is_verified
    LIMIT 1;

    IF v_blocked_id IS NOT NULL THEN
        IF v_blocked_id = auth.uid() THEN
            RAISE EXCEPTION 'KAREA_VERIFICATION_REQUIRED';
        END IF;
        RAISE EXCEPTION 'KAREA_PARTNER_NOT_VERIFIED';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_call_verification ON public.call_sessions;
CREATE TRIGGER trg_enforce_call_verification
BEFORE INSERT OR UPDATE OF status ON public.call_sessions
FOR EACH ROW
EXECUTE FUNCTION public.enforce_call_verification();

-- ------------------------------------------------------------------------------
-- 8. GAINS : une femme non vérifiée ne peut recevoir aucun crédit (appels, cadeaux…)
--    L'exception annule toute l'opération : l'expéditeur n'est pas débité.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.block_unverified_female_earnings()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.gender = 'female'
       AND NOT NEW.is_verified
       AND COALESCE(NEW.earned_tokens, 0) > COALESCE(OLD.earned_tokens, 0) THEN
        RAISE EXCEPTION 'KAREA_PARTNER_NOT_VERIFIED';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_unverified_female_earnings ON public.profiles;
CREATE TRIGGER trg_block_unverified_female_earnings
BEFORE UPDATE OF earned_tokens ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.block_unverified_female_earnings();

-- ------------------------------------------------------------------------------
-- 9. HASARD : find_random_match() identique à la version 20261011120000,
--    avec en plus : refus pour une appelante non vérifiée + exclusion des femmes non vérifiées.
-- ------------------------------------------------------------------------------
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
BEGIN
    -- 1. Vérification de l'authentification
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    -- 2. Profil de l'appelant
    SELECT * INTO v_caller
    FROM public.profiles
    WHERE id = v_caller_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profil appelant introuvable.';
    END IF;

    -- 2.b Vérification du profil obligatoire pour les femmes
    IF v_caller.gender = 'female' AND NOT v_caller.is_verified THEN
        RETURN jsonb_build_object('success', false, 'reason', 'verification_required');
    END IF;

    -- Actualiser la présence et libérer le statut de l'appelant
    UPDATE public.profiles
    SET last_seen_at = NOW(),
        status = 'online',
        in_call = FALSE
    WHERE id = v_caller_id;

    -- 3. Déterminer le genre opposé
    IF v_caller.gender = 'female' THEN
        v_target_gender := 'male';
    ELSE
        v_target_gender := 'female';
    END IF;

    -- 4. Si l'appelant est un homme, vérifier le solde (au moins 3 tokens)
    IF v_caller.gender = 'male' AND COALESCE(v_caller.token_balance, 0) < v_intro_price THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'insufficient_balance',
            'required_tokens', v_intro_price,
            'current_balance', COALESCE(v_caller.token_balance, 0)
        );
    END IF;

    -- 5. Nettoyage préventif des sessions fantômes / interrompues
    -- Clore les sonneries de plus de 20 secondes
    UPDATE public.call_sessions
    SET status = 'missed', ended_at = NOW()
    WHERE status = 'ringing'
      AND created_at < (NOW() - INTERVAL '20 seconds');

    -- Annuler les anciennes sonneries bloquées de l'appelant
    UPDATE public.call_sessions
    SET status = 'cancelled', ended_at = NOW()
    WHERE (caller_id = v_caller_id OR receiver_id = v_caller_id)
      AND status = 'ringing';

    -- Clore les appels bloqués en in_progress depuis plus de 15 minutes
    UPDATE public.call_sessions
    SET status = 'ended', ended_at = NOW()
    WHERE status = 'in_progress'
      AND created_at < (NOW() - INTERVAL '15 minutes');

    -- Réinitialiser in_call = FALSE pour tous les profils n'ayant pas d'appel actif
    UPDATE public.profiles p
    SET in_call = FALSE
    WHERE p.in_call = TRUE
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.caller_id = p.id OR cs.receiver_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      );

    -- 6. Compter les profils du genre opposé disponibles
    SELECT COUNT(*) INTO v_online_count
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND (p.gender <> 'female' OR p.is_verified)
      AND (
          p.gender = v_target_gender
          OR p.gender != v_caller.gender
          OR v_caller.gender IS NULL
          OR p.gender IS NULL
      );

    -- 7. Éviter le dernier partenaire Hasard si possible
    SELECT CASE
             WHEN caller_id = v_caller_id THEN receiver_id
             ELSE caller_id
           END INTO v_last_hasard_partner_id
    FROM public.call_sessions
    WHERE call_type = 'random'
      AND (caller_id = v_caller_id OR receiver_id = v_caller_id)
      AND status IN ('in_progress', 'ended')
    ORDER BY created_at DESC
    LIMIT 1;

    -- 8. ÉTAPE A : Rechercher en priorité un profil du GENRE OPPOSÉ
    SELECT * INTO v_matched_user
    FROM public.profiles p
    WHERE p.id != v_caller_id
      AND (p.gender = v_target_gender OR p.gender != v_caller.gender)
      AND (p.gender <> 'female' OR p.is_verified)
      AND p.is_available_for_random IS NOT FALSE
      AND NOT EXISTS (
          SELECT 1 FROM public.call_sessions cs
          WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
            AND cs.status IN ('ringing', 'in_progress')
      )
    ORDER BY
      -- Privilégier ceux actifs dans les 30 dernières minutes
      (CASE WHEN p.last_seen_at >= (NOW() - INTERVAL '30 minutes') THEN 1 ELSE 2 END),
      -- Éviter le dernier partenaire s'il y a d'autres profils
      (CASE WHEN v_last_hasard_partner_id IS NOT NULL AND p.id = v_last_hasard_partner_id THEN 2 ELSE 1 END),
      RANDOM()
    LIMIT 1;

    -- 8. ÉTAPE B : FALLBACK DE SÉCURITÉ POUR LES TESTS
    -- Si aucun profil strict du genre opposé n'est trouvé, prendre n'importe quel autre profil libre
    IF v_matched_user.id IS NULL THEN
        SELECT * INTO v_matched_user
        FROM public.profiles p
        WHERE p.id != v_caller_id
          AND (p.gender <> 'female' OR p.is_verified)
          AND p.is_available_for_random IS NOT FALSE
          AND NOT EXISTS (
              SELECT 1 FROM public.call_sessions cs
              WHERE (cs.receiver_id = p.id OR cs.caller_id = p.id)
                AND cs.status IN ('ringing', 'in_progress')
          )
        ORDER BY
          (CASE WHEN p.last_seen_at >= (NOW() - INTERVAL '30 minutes') THEN 1 ELSE 2 END),
          RANDOM()
        LIMIT 1;
    END IF;

    -- 9. Si absolument aucun autre utilisateur n'existe
    IF v_matched_user.id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'reason', 'no_user_available',
            'online_count', v_online_count,
            'target_gender', v_target_gender
        );
    END IF;

    -- 10. Créer la session avec le canal officiel Agora (karea_<session_id>)
    v_channel_name := 'karea_' || v_session_id::text;

    INSERT INTO public.call_sessions (
        id,
        caller_id,
        receiver_id,
        status,
        call_type,
        price_per_minute,
        channel_name,
        created_at
    )
    VALUES (
        v_session_id,
        v_caller_id,
        v_matched_user.id,
        'ringing',
        'random',
        15,
        v_channel_name,
        NOW()
    )
    RETURNING * INTO v_session;

    -- Marquer les deux utilisateurs comme étant en appel
    UPDATE public.profiles
    SET in_call = TRUE, updated_at = NOW()
    WHERE id IN (v_caller_id, v_matched_user.id);

    -- 11. Retourner les données complètes
    RETURN jsonb_build_object(
        'success', true,
        'online_count', GREATEST(1, v_online_count),
        'target_gender', v_target_gender,
        'session', to_jsonb(v_session),
        'partner', jsonb_build_object(
            'id', v_matched_user.id,
            'first_name', v_matched_user.first_name,
            'avatar_url', v_matched_user.avatar_url,
            'city', v_matched_user.city,
            'age', v_matched_user.age,
            'gender', v_matched_user.gender
        )
    );
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. CONTRÔLES FINAUX
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'verification-selfies' AND public = false) THEN
        RAISE EXCEPTION 'ERREUR : le bucket verification-selfies doit être privé.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_enforce_call_verification') THEN
        RAISE EXCEPTION 'ERREUR : le trigger trg_enforce_call_verification est absent.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_block_unverified_female_earnings') THEN
        RAISE EXCEPTION 'ERREUR : le trigger trg_block_unverified_female_earnings est absent.';
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
