-- ==============================================================================
-- KAREA - BOUTIQUE : NOUVELLE GRILLE DE PRIX, BADGES FIXES ET MONNAIES DES MARCHÉS
-- Fichier : supabase/sql/boutique_prix_et_devises.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- 1. token_packs : nouvelle colonne discount_percent = badge fixe affiché sur la carte du pack
--    (10 = « -10 % », vide = pas de badge). Puis la grille validée le 19/12/2026. Les prix sont
--    enregistrés en dollars et donnent exactement les prix voulus en CDF au taux de la RD Congo
--    (2 300 CDF pour 1 $, arrondi à 100 CDF) :
--        120 tokens = 4 200 CDF       180 = 6 000 CDF          400 = 11 600 CDF (-10 %)
--        700 = 18 900 CDF (-15 %)     1 440 = 37 300 CDF (-20 %)
--        3 680 = 92 500 CDF (-25 %)   8 000 = 184 400 CDF (-30 %)
--    Tout autre pack encore actif est désactivé : la boutique en montre exactement 7.
--    Le pack « Populaire » n'est pas modifié.
-- 2. country_currencies : les pays des marchés (liste du formulaire d'inscription, plus Madagascar).
--    Taux = unités locales pour 1 dollar, cours du 18/12/2026, modifiables dans Admin › Réglages.
--    RD Congo et États-Unis ne sont pas modifiés.
-- Chaque modification est inscrite dans Admin › Journal (auteur « Système (script SQL) »).
--
-- Le script s'arrête sans rien modifier si :
--   - un prérequis manque ;
--   - au taux actuel de la RD Congo, un pack ne s'afficherait pas à son prix exact en CDF ;
--   - la nouvelle grille ferait perdre de l'argent (même contrôle que dans Réglages).
-- Aucune fonction de facturation, aucun solde et aucun réglage d'app_config n'est modifié.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_missing TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF to_regclass('public.token_packs') IS NULL THEN v_missing := array_append(v_missing, 'table token_packs'); END IF;
    IF to_regclass('public.country_currencies') IS NULL THEN v_missing := array_append(v_missing, 'table country_currencies'); END IF;
    IF to_regclass('public.admin_logs') IS NULL THEN v_missing := array_append(v_missing, 'table admin_logs'); END IF;
    IF to_regprocedure('public._current_pricing_safety()') IS NULL THEN v_missing := array_append(v_missing, '_current_pricing_safety()'); END IF;
    IF cardinality(v_missing) > 0 THEN
        RAISE EXCEPTION 'Prérequis manquants : %. Rien n''a été modifié.', array_to_string(v_missing, ', ');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.country_currencies WHERE country_code = 'CD') THEN
        RAISE EXCEPTION 'La RD Congo (CD) est absente de country_currencies : rien n''a été modifié.';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. BADGE FIXE DE CHAQUE PACK
-- ------------------------------------------------------------------------------
ALTER TABLE public.token_packs ADD COLUMN IF NOT EXISTS discount_percent INTEGER;

ALTER TABLE public.token_packs DROP CONSTRAINT IF EXISTS token_packs_discount_percent_check;
ALTER TABLE public.token_packs ADD CONSTRAINT token_packs_discount_percent_check
    CHECK (discount_percent IS NULL OR discount_percent BETWEEN 1 AND 99);

COMMENT ON COLUMN public.token_packs.discount_percent IS
    'Réduction affichée sur la carte du pack (10 = badge « -10 % ») ; vide = pas de badge.';

-- ------------------------------------------------------------------------------
-- 2. GRILLE DE PRIX (prix en dollars ; prix en CDF vérifiés au taux de la RD Congo)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_reason CONSTANT TEXT := 'Nouvelle grille de prix de la boutique (supabase/sql/boutique_prix_et_devises.sql)';
    v_cd public.country_currencies;
    v_pack RECORD;
    v_old public.token_packs;
    v_new public.token_packs;
    v_cdf NUMERIC;
    v_tokens INTEGER[] := ARRAY[]::INTEGER[];
    v_before JSONB;
    v_after JSONB;
    v_safety JSONB;
BEGIN
    SELECT * INTO v_cd FROM public.country_currencies WHERE country_code = 'CD';

    FOR v_pack IN
        SELECT * FROM (VALUES
            (120,  1.83::NUMERIC,   4200::NUMERIC, NULL::INTEGER, 1),
            (180,  2.60,            6000,          NULL,          2),
            (400,  5.05,           11600,          10,            3),
            (700,  8.20,           18900,          15,            4),
            (1440, 16.20,          37300,          20,            5),
            (3680, 40.20,          92500,          25,            6),
            (8000, 80.19,         184400,          30,            7)
        ) AS t(tokens, price, cdf, badge, ordre)
    LOOP
        -- Même calcul que la boutique : prix en dollars × taux, arrondi au pas de la monnaie
        v_cdf := CASE WHEN v_cd.rounding_step > 0
                      THEN round(v_pack.price * v_cd.usd_rate / v_cd.rounding_step) * v_cd.rounding_step
                      ELSE round(v_pack.price * v_cd.usd_rate, 2) END;
        IF v_cdf IS DISTINCT FROM v_pack.cdf THEN
            RAISE EXCEPTION 'Au taux actuel de la RD Congo (% CDF pour 1 $, arrondi %), le pack de % tokens s''afficherait % CDF au lieu de % CDF : rien n''a été modifié.',
                v_cd.usd_rate, v_cd.rounding_step, v_pack.tokens, v_cdf, v_pack.cdf;
        END IF;

        v_tokens := array_append(v_tokens, v_pack.tokens);

        SELECT * INTO v_old FROM public.token_packs WHERE tokens = v_pack.tokens FOR UPDATE;
        v_before := CASE WHEN v_old.id IS NULL THEN NULL ELSE jsonb_build_object(
            'tokens', v_old.tokens, 'price', v_old.price, 'currency', v_old.currency,
            'discount_percent', v_old.discount_percent, 'is_popular', v_old.is_popular,
            'display_order', v_old.display_order, 'is_active', v_old.is_active) END;
        v_after := jsonb_build_object(
            'tokens', v_pack.tokens, 'price', v_pack.price, 'currency', 'USD',
            'discount_percent', v_pack.badge, 'is_popular', COALESCE(v_old.is_popular, FALSE),
            'display_order', v_pack.ordre, 'is_active', TRUE);
        CONTINUE WHEN v_before IS NOT DISTINCT FROM v_after;

        IF v_old.id IS NULL THEN
            INSERT INTO public.token_packs (tokens, price, currency, discount_percent, is_popular, display_order, is_active)
            VALUES (v_pack.tokens, v_pack.price, 'USD', v_pack.badge, FALSE, v_pack.ordre, TRUE)
            RETURNING * INTO v_new;
        ELSE
            UPDATE public.token_packs
            SET price = v_pack.price, currency = 'USD', discount_percent = v_pack.badge,
                display_order = v_pack.ordre, is_active = TRUE
            WHERE id = v_old.id
            RETURNING * INTO v_new;
        END IF;

        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'save_token_pack', NULL, NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
            'table', 'token_packs', 'id', v_new.id, 'created', v_old.id IS NULL, 'before', v_before, 'after', v_after)));
    END LOOP;

    -- Les packs hors de la grille ne sont plus proposés (désactivés, pas supprimés)
    FOR v_old IN
        SELECT * FROM public.token_packs WHERE is_active AND tokens <> ALL (v_tokens) FOR UPDATE
    LOOP
        UPDATE public.token_packs SET is_active = FALSE WHERE id = v_old.id;
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'save_token_pack', NULL, NULL, v_reason, jsonb_build_object(
            'table', 'token_packs', 'id', v_old.id, 'created', FALSE,
            'before', jsonb_build_object('tokens', v_old.tokens, 'is_active', TRUE),
            'after', jsonb_build_object('tokens', v_old.tokens, 'is_active', FALSE)));
    END LOOP;

    -- Même contrôle anti-perte que dans Réglages : la part des femmes doit rester sous le prix d'un token
    v_safety := public._current_pricing_safety();
    IF NOT COALESCE((v_safety->>'safe')::BOOLEAN, FALSE) THEN
        RAISE EXCEPTION 'La nouvelle grille ferait perdre de l''argent : rien n''a été modifié. Détail : %', v_safety;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. MONNAIES DES MARCHÉS (taux = unités locales pour 1 dollar ; arrondi = pas d'affichage,
--    0 = au centime). FCFA : 655,957 FCFA = 1 € et 1 € ≈ 1,072 $ au 18/12/2026.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_reason CONSTANT TEXT := 'Monnaies des marchés pour la boutique (supabase/sql/boutique_prix_et_devises.sql)';
    v_c RECORD;
    v_old public.country_currencies;
    v_before JSONB;
    v_after JSONB;
BEGIN
    FOR v_c IN
        SELECT * FROM (VALUES
            ('CI', 'Côte d’Ivoire',     'XOF', 'FCFA',  612::NUMERIC, 100),
            ('SN', 'Sénégal',           'XOF', 'FCFA',  612,          100),
            ('BJ', 'Bénin',             'XOF', 'FCFA',  612,          100),
            ('TG', 'Togo',              'XOF', 'FCFA',  612,          100),
            ('ML', 'Mali',              'XOF', 'FCFA',  612,          100),
            ('BF', 'Burkina Faso',      'XOF', 'FCFA',  612,          100),
            ('CM', 'Cameroun',          'XAF', 'FCFA',  612,          100),
            ('CG', 'Congo-Brazzaville', 'XAF', 'FCFA',  612,          100),
            ('GA', 'Gabon',             'XAF', 'FCFA',  612,          100),
            ('FR', 'France',            'EUR', '€',     0.933,        0),
            ('BE', 'Belgique',          'EUR', '€',     0.933,        0),
            ('CA', 'Canada',            'CAD', '$ CA',  1.44,         0),
            ('GN', 'Guinée',            'GNF', 'GNF',   8900,         1000),
            ('MG', 'Madagascar',        'MGA', 'Ar',    4620,         500)
        ) AS t(code, name, currency, symbol, rate, step)
    LOOP
        SELECT * INTO v_old FROM public.country_currencies WHERE country_code = v_c.code FOR UPDATE;
        v_before := CASE WHEN v_old.country_code IS NULL THEN NULL ELSE jsonb_build_object(
            'country_name', v_old.country_name, 'currency_code', v_old.currency_code, 'currency_symbol', v_old.currency_symbol,
            'usd_rate', v_old.usd_rate, 'rounding_step', v_old.rounding_step) END;
        v_after := jsonb_build_object(
            'country_name', v_c.name, 'currency_code', v_c.currency, 'currency_symbol', v_c.symbol,
            'usd_rate', v_c.rate, 'rounding_step', v_c.step);
        CONTINUE WHEN v_before IS NOT DISTINCT FROM v_after;

        INSERT INTO public.country_currencies (country_code, country_name, currency_code, currency_symbol, usd_rate, rounding_step, updated_at)
        VALUES (v_c.code, v_c.name, v_c.currency, v_c.symbol, v_c.rate, v_c.step, NOW())
        ON CONFLICT (country_code) DO UPDATE SET
            country_name = EXCLUDED.country_name,
            currency_code = EXCLUDED.currency_code,
            currency_symbol = EXCLUDED.currency_symbol,
            usd_rate = EXCLUDED.usd_rate,
            rounding_step = EXCLUDED.rounding_step,
            updated_at = NOW();

        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'save_currency', NULL, NULL, v_reason, jsonb_strip_nulls(jsonb_build_object(
            'table', 'country_currencies', 'key', v_c.code, 'created', v_old.country_code IS NULL,
            'before', v_before, 'after', v_after)));
    END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- VÉRIFICATION : une ligne par pack actif (7 lignes), avec le prix affiché dans chaque monnaie.
-- Attendu : les prix CDF de la grille, pays = 16, sans_perte = true.
-- ------------------------------------------------------------------------------
SELECT
    p.display_order AS ordre,
    p.tokens,
    CASE WHEN p.discount_percent IS NULL THEN '' ELSE '-' || p.discount_percent || ' %' END AS badge,
    p.price AS usd,
    max(l.v) FILTER (WHERE l.country_code = 'CD') AS cdf,
    max(l.v) FILTER (WHERE l.country_code = 'CI') AS fcfa,
    max(l.v) FILTER (WHERE l.country_code = 'FR') AS eur,
    max(l.v) FILTER (WHERE l.country_code = 'CA') AS cad,
    max(l.v) FILTER (WHERE l.country_code = 'GN') AS gnf,
    max(l.v) FILTER (WHERE l.country_code = 'MG') AS ariary,
    (SELECT count(*) FROM public.country_currencies) AS pays,
    (public._current_pricing_safety()->>'safe')::BOOLEAN AS sans_perte
FROM public.token_packs p
LEFT JOIN LATERAL (
    SELECT c.country_code,
           CASE WHEN c.rounding_step > 0 THEN round(p.price * c.usd_rate / c.rounding_step) * c.rounding_step
                ELSE round(p.price * c.usd_rate, 2) END AS v
    FROM public.country_currencies c
) l ON TRUE
WHERE p.is_active
GROUP BY p.id
ORDER BY p.display_order, p.tokens;
