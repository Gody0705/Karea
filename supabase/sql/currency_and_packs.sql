-- ==============================================================================
-- KAREA - MIGRATION : DEVISES LOCALES & NOUVEAUX PACKS DE TOKENS
-- Fichier : supabase/sql/currency_and_packs.sql
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- ÉTAPE 1 — COLONNE PAYS DANS PROFILES
-- La colonne existante est 'country' (TEXT, facultative).
-- On s'assure qu'elle est bien présente dans la table public.profiles.
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS country TEXT;

-- ------------------------------------------------------------------------------
-- ÉTAPE 2 — TABLE DES MONNAIES LOCALES (country_currencies)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.country_currencies (
    country_code TEXT PRIMARY KEY,
    country_name TEXT NOT NULL,
    currency_code TEXT NOT NULL,
    currency_symbol TEXT NOT NULL,
    usd_rate NUMERIC NOT NULL CHECK (usd_rate > 0),
    rounding_step INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Activation de la Row Level Security (RLS)
ALTER TABLE public.country_currencies ENABLE ROW LEVEL SECURITY;

-- Lecture autorisée pour les utilisateurs connectés et anonymes, aucune écriture client
DROP POLICY IF EXISTS "Lecture publique des devises" ON public.country_currencies;
CREATE POLICY "Lecture publique des devises"
ON public.country_currencies FOR SELECT
TO authenticated, anon
USING (true);

-- Insertion / mise à jour des deux pays initiaux
INSERT INTO public.country_currencies (country_code, country_name, currency_code, currency_symbol, usd_rate, rounding_step)
VALUES
    ('CD', 'RD Congo', 'CDF', 'CDF', 2300, 100),
    ('US', 'États-Unis', 'USD', '$', 1, 0)
ON CONFLICT (country_code) DO UPDATE SET
    country_name = EXCLUDED.country_name,
    currency_code = EXCLUDED.currency_code,
    currency_symbol = EXCLUDED.currency_symbol,
    usd_rate = EXCLUDED.usd_rate,
    rounding_step = EXCLUDED.rounding_step,
    updated_at = NOW();

-- ------------------------------------------------------------------------------
-- ÉTAPE 3 — NOUVEAUX PACKS DE TOKENS (token_packs)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.token_packs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tokens INTEGER UNIQUE NOT NULL CHECK (tokens > 0),
    price NUMERIC(10, 2) NOT NULL CHECK (price > 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    is_popular BOOLEAN NOT NULL DEFAULT FALSE,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- S'assurer que les colonnes nécessaires existent
ALTER TABLE public.token_packs ADD COLUMN IF NOT EXISTS is_popular BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.token_packs ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.token_packs ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Activation de la RLS sur token_packs
ALTER TABLE public.token_packs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture publique des packs actifs" ON public.token_packs;
CREATE POLICY "Lecture publique des packs actifs"
ON public.token_packs FOR SELECT
TO authenticated, anon
USING (is_active = TRUE);

-- Remplacement propre des packs avec les 7 nouveaux paliers
TRUNCATE TABLE public.token_packs;

INSERT INTO public.token_packs (tokens, price, currency, is_popular, display_order, is_active)
VALUES
    (120, 1.75, 'USD', FALSE, 1, TRUE),
    (180, 2.49, 'USD', FALSE, 2, TRUE),
    (400, 4.79, 'USD', FALSE, 3, TRUE),
    (700, 7.79, 'USD', TRUE, 4, TRUE),
    (1440, 15.39, 'USD', FALSE, 5, TRUE),
    (3680, 38.19, 'USD', FALSE, 6, TRUE),
    (8000, 76.09, 'USD', FALSE, 7, TRUE);
