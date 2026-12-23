-- ==============================================================================
-- KAREA - SERVICE CLIENT : NUMÉRO WHATSAPP +1 629 675 4179
-- Fichier : supabase/sql/service_client_numero_whatsapp.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- Met le numéro WhatsApp du service client dans app_config, clé support_whatsapp.
-- Il est écrit en chiffres seulement (16296754179), comme le demande Admin › Réglages :
-- les boutons « Service client » (Profil, Messages, page Crédits) ouvrent alors
-- https://wa.me/16296754179, c'est-à-dire la discussion WhatsApp avec +1 629 675 4179.
-- Le même réglage reste modifiable ensuite dans Admin › Réglages › Autres réglages.
--
-- Ce qui ne change pas : aucun autre réglage, aucun prix, aucun token, aucune table,
-- aucune fonction, aucune règle de sécurité.
-- ==============================================================================

BEGIN;

-- Si la clé existe déjà (vide), seule sa valeur change ; sinon elle est créée.
-- La valeur reste un texte (type « string ») : Admin › Réglages pourra toujours la modifier.
INSERT INTO public.app_config (key, value, description)
VALUES (
    'support_whatsapp',
    '"16296754179"'::JSONB,
    'Numéro WhatsApp du service client, au format international, chiffres seulement (ex. 243812345678). Vide : le bouton Service client indique qu''il arrive bientôt.'
)
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value,
    updated_at = NOW();

COMMIT;

-- ------------------------------------------------------------------------------
-- VÉRIFICATION (lecture seule) : une ligne, type « string », valeur 16296754179,
-- lien https://wa.me/16296754179.
-- ------------------------------------------------------------------------------
SELECT
    key,
    jsonb_typeof(value) AS type_valeur,
    value #>> '{}' AS numero,
    'https://wa.me/' || regexp_replace(value #>> '{}', '\D', '', 'g') AS lien_whatsapp,
    updated_at
FROM public.app_config
WHERE key = 'support_whatsapp';
