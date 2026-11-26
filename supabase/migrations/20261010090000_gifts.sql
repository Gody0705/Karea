-- ==============================================================================
-- KAREA : MODULE CADEAUX (GIFTS) DANS LA MESSAGERIE
-- ==============================================================================

-- 1. Configuration dynamique du partage des cadeaux (40% femme)
INSERT INTO public.app_config (key, value, description)
VALUES ('gift_female_share_percent', '40'::jsonb, 'Pourcentage du prix des cadeaux reversé à la femme')
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value, description = EXCLUDED.description;

-- 2. Table des cadeaux
CREATE TABLE IF NOT EXISTS public.gifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    emoji TEXT NOT NULL,
    price BIGINT NOT NULL CHECK (price > 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index et RLS sur les cadeaux
CREATE INDEX IF NOT EXISTS idx_gifts_sort_order ON public.gifts(sort_order);
ALTER TABLE public.gifts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture publique des cadeaux actifs" ON public.gifts;
CREATE POLICY "Lecture publique des cadeaux actifs"
ON public.gifts FOR SELECT TO authenticated
USING (is_active = TRUE);

-- 3. Insertion des 24 cadeaux
DELETE FROM public.gifts;
INSERT INTO public.gifts (name, emoji, price, sort_order) VALUES
('Sucette', '🍭', 10, 1),
('Glace', '🍦', 20, 2),
('Bubble tea', '🧋', 20, 3),
('Cupcake', '🧁', 30, 4),
('Rose', '🌹', 50, 5),
('Gâteau', '🎂', 100, 6),
('Bisou', '💋', 100, 7),
('Champagne', '🥂', 150, 8),
('Nounours', '🧸', 200, 9),
('Love', '❤️', 300, 10),
('Feu d''artifice', '🎆', 400, 11),
('Bague', '💍', 500, 12),
('Carrousel', '🎠', 800, 13),
('Couple', '💑', 800, 14),
('Grande roue', '🎡', 1000, 15),
('Robe de soirée', '👗', 1500, 16),
('Voiture de sport', '🏎️', 2000, 17),
('Yacht', '🛥️', 3000, 18),
('Croisière', '🚢', 4000, 19),
('Couronne', '👑', 5000, 20),
('Château', '🏰', 6000, 21),
('Diamant', '💎', 8000, 22),
('Jet privé', '🛩️', 10000, 23),
('Île paradisiaque', '🏝️', 15000, 24);

-- 4. Évolution de la table messages (type de message et référence cadeau)
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text';
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS gift_id UUID REFERENCES public.gifts(id) ON DELETE SET NULL;

-- 5. Évolution de la table transactions (types gift_sent et gift_received)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'transactions_type_check'
    ) THEN
        ALTER TABLE public.transactions DROP CONSTRAINT transactions_type_check;
    END IF;
    ALTER TABLE public.transactions ADD CONSTRAINT transactions_type_check 
        CHECK (type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile', 'call_final', 'gift', 'gift_sent', 'gift_received', 'unlock', 'admin_credit'));
EXCEPTION
    WHEN undefined_table THEN
        NULL;
END $$;

-- 6. Fonction transactionnelle atomique d'envoi de cadeau
CREATE OR REPLACE FUNCTION public.send_gift(
    p_receiver_id UUID,
    p_gift_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sender_id UUID := auth.uid();
    v_sender public.profiles;
    v_receiver public.profiles;
    v_gift public.gifts;
    v_female_pct NUMERIC;
    v_female_share BIGINT;
    v_platform_share BIGINT;
    v_conversation_id UUID;
    v_new_sender_balance BIGINT;
    v_new_receiver_earnings BIGINT;
    v_inserted_message public.messages;
BEGIN
    IF v_sender_id IS NULL THEN
        RAISE EXCEPTION 'Authentification requise.';
    END IF;

    IF v_sender_id = p_receiver_id THEN
        RAISE EXCEPTION 'Impossible de s''envoyer un cadeau à soi-même.';
    END IF;

    -- Récupérer le cadeau actif
    SELECT * INTO v_gift
    FROM public.gifts
    WHERE id = p_gift_id AND is_active = TRUE;

    IF v_gift.id IS NULL THEN
        RAISE EXCEPTION 'Cadeau introuvable ou indisponible.';
    END IF;

    -- Verrouiller les deux profils
    SELECT * INTO v_sender FROM public.profiles WHERE id = v_sender_id FOR UPDATE;
    SELECT * INTO v_receiver FROM public.profiles WHERE id = p_receiver_id FOR UPDATE;

    IF v_sender.id IS NULL OR v_receiver.id IS NULL THEN
        RAISE EXCEPTION 'Profil introuvable.';
    END IF;

    -- Règle : Seul l'HOMME envoie, seule la FEMME reçoit
    IF v_sender.gender <> 'male' THEN
        RAISE EXCEPTION 'Seuls les hommes peuvent envoyer des cadeaux.';
    END IF;

    IF v_receiver.gender <> 'female' THEN
        RAISE EXCEPTION 'Les cadeaux ne peuvent être envoyés qu''à des femmes.';
    END IF;

    -- Vérification du solde de l'homme
    IF COALESCE(v_sender.token_balance, 0) < v_gift.price THEN
        RAISE EXCEPTION 'Solde insuffisant';
    END IF;

    -- Pourcentage de partage dynamique depuis app_config (défaut 40%)
    SELECT (value->>0)::NUMERIC INTO v_female_pct 
    FROM public.app_config 
    WHERE key = 'gift_female_share_percent';
    
    IF v_female_pct IS NULL THEN 
        v_female_pct := 40.0; 
    END IF;

    -- Calcul en entiers stricts
    v_female_share := ROUND(v_gift.price * (v_female_pct / 100.0))::BIGINT;
    v_platform_share := v_gift.price - v_female_share;

    -- Activer le drapeau interne pour autoriser la mise à jour des soldes sous verrou
    PERFORM set_config('karea.internal_billing', 'true', true);

    -- 1. Débiter l'homme
    UPDATE public.profiles
    SET token_balance = token_balance - v_gift.price,
        updated_at = NOW()
    WHERE id = v_sender.id
    RETURNING token_balance INTO v_new_sender_balance;

    -- 2. Créditer la femme
    UPDATE public.profiles
    SET earned_tokens = earned_tokens + v_female_share,
        updated_at = NOW()
    WHERE id = v_receiver.id
    RETURNING earned_tokens INTO v_new_receiver_earnings;

    -- 3. Enregistrer les deux transactions
    -- Transaction pour l'homme (gift_sent)
    INSERT INTO public.transactions (
        payer_id,
        payee_id,
        amount,
        payee_earnings,
        platform_fee,
        type,
        description
    )
    VALUES (
        v_sender.id,
        v_receiver.id,
        v_gift.price,
        v_female_share,
        v_platform_share,
        'gift_sent',
        'Cadeau envoyé : ' || v_gift.name || ' ' || v_gift.emoji
    );

    -- Transaction pour la femme (gift_received)
    INSERT INTO public.transactions (
        payer_id,
        payee_id,
        amount,
        payee_earnings,
        platform_fee,
        type,
        description
    )
    VALUES (
        v_sender.id,
        v_receiver.id,
        v_gift.price,
        v_female_share,
        v_platform_share,
        'gift_received',
        'Cadeau reçu : ' || v_gift.name || ' ' || v_gift.emoji
    );

    -- 4. Trouver ou créer la conversation
    SELECT id INTO v_conversation_id
    FROM public.conversations
    WHERE man_id = v_sender.id AND woman_id = v_receiver.id;

    IF v_conversation_id IS NULL THEN
        INSERT INTO public.conversations (man_id, woman_id, is_unlocked_by_man)
        VALUES (v_sender.id, v_receiver.id, FALSE)
        RETURNING id INTO v_conversation_id;
    END IF;

    UPDATE public.conversations
    SET updated_at = NOW()
    WHERE id = v_conversation_id;

    -- 5. Insérer le message cadeau dans la discussion
    INSERT INTO public.messages (
        conversation_id,
        sender_id,
        receiver_id,
        content,
        message_type,
        gift_id,
        is_read
    )
    VALUES (
        v_conversation_id,
        v_sender.id,
        v_receiver.id,
        v_gift.emoji || ' ' || v_gift.name,
        'gift',
        v_gift.id,
        FALSE
    )
    RETURNING * INTO v_inserted_message;

    RETURN jsonb_build_object(
        'success', true,
        'message', to_jsonb(v_inserted_message),
        'gift', jsonb_build_object(
            'id', v_gift.id,
            'name', v_gift.name,
            'emoji', v_gift.emoji,
            'price', v_gift.price
        ),
        'female_share', v_female_share,
        'new_balance', v_new_sender_balance
    );
END;
$$;

-- 7. Permissions de sécurité
REVOKE ALL ON FUNCTION public.send_gift(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_gift(UUID, UUID) TO authenticated;
