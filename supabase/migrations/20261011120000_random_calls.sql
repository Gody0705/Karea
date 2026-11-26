-- ==============================================================================
-- KAREA - MIGRATION 20261011120000 : APPELS VIDÉO HASARD (RANDOM MATCHING)
-- ==============================================================================
-- 1. Nettoyage et réinitialisation des sessions fantômes
-- 2. Fonction find_random_match() :
--    - Sélectionne en priorité un profil en ligne du genre opposé
--    - Fallback de secours sur tout autre utilisateur disponible pour les tests
--    - Évite le dernier partenaire Hasard
--    - Nom de canal karea_<UUID> conforme à l'Edge Function Agora
--    - Marque in_call = true sur les deux profils
-- ==============================================================================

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
