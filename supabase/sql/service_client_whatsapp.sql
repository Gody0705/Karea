-- ==============================================================================
-- KAREA - SERVICE CLIENT : NUMÉRO WHATSAPP RÉGLABLE DANS L'ADMIN
-- Fichier : supabase/sql/service_client_whatsapp.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
-- Prérequis : admin_etape3_signalements_finances_reglages.sql (déjà exécuté : Admin › Réglages).
--
-- Ajoute UN réglage dans app_config : support_whatsapp (texte, vide au départ).
-- Ensuite, vous saisissez votre numéro dans Admin › Réglages › Autres réglages
-- (format international, chiffres seulement, par exemple 243812345678).
-- Le bouton « Service client » du profil ouvrira WhatsApp vers ce numéro.
--
-- Ce qui ne change pas :
--   - aucun réglage existant n'est modifié (si la clé existe déjà, sa valeur est gardée) ;
--   - aucun prix, aucun token, aucun paiement, aucune autre table, aucune règle de sécurité.
--   La table app_config est déjà lisible par les membres connectés : le numéro du service
--   client sera visible par eux, ce qui est voulu.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 0. PRÉREQUIS : le script s'arrête (sans rien modifier) si quelque chose manque.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.app_config') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : la table public.app_config n''existe pas.';
    END IF;
    IF to_regprocedure('public.admin_set_config(text, jsonb, text, boolean)') IS NULL THEN
        RAISE EXCEPTION 'Prérequis manquant : exécutez d''abord admin_etape3_signalements_finances_reglages.sql (Admin › Réglages).';
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 1. LE RÉGLAGE (texte vide au départ ; une valeur déjà présente n'est jamais écrasée)
-- ------------------------------------------------------------------------------
INSERT INTO public.app_config (key, value, description)
VALUES (
    'support_whatsapp',
    '""'::JSONB,
    'Numéro WhatsApp du service client, au format international, chiffres seulement (ex. 243812345678). Vide : le bouton Service client indique qu''il arrive bientôt.'
)
ON CONFLICT (key) DO NOTHING;

COMMIT;

-- ------------------------------------------------------------------------------
-- 2. VÉRIFICATION (lecture seule) : une ligne, type « string ».
-- ------------------------------------------------------------------------------
SELECT key, jsonb_typeof(value) AS type_valeur, value AS valeur_actuelle, description
FROM public.app_config
WHERE key = 'support_whatsapp';
