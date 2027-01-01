-- ==============================================================================
-- KAREA - SÉCURITÉ DES PROFILS : RETOUR EN ARRIÈRE DU VERROU (SQL N°2)
-- Fichier : supabase/sql/securite_profils_2_retour_arriere.sql
--
-- Seulement en cas de problème après securite_profils_2_verrou.sql : remet les droits de la table
-- profiles comme avant le verrou (relevé du 2027-01-01 : tous les droits pour anon et authenticated).
-- Les colonnes cachées redeviennent lisibles par tous les membres : à n'utiliser que le temps de
-- corriger, puis relancer le verrou.
-- Les règles en double retirées par le verrou ne sont pas recréées : leurs jumelles (noms de
-- supabase/schema.sql) donnent exactement les mêmes droits.
-- Les fonctions du SQL n°1 (get_my_profile, get_profile_age) restent : l'appli s'en sert.
--
-- À exécuter dans Supabase > SQL Editor, en entier. La dernière requête doit afficher true.
-- ==============================================================================

BEGIN;
-- REVOKE sur la table retire aussi les droits par colonne du verrou ; GRANT ALL remet tout
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT ALL ON public.profiles TO anon, authenticated;
COMMIT;

NOTIFY pgrst, 'reload schema';

SELECT (has_table_privilege('authenticated', 'public.profiles', 'SELECT, INSERT, UPDATE')
        AND has_table_privilege('anon', 'public.profiles', 'SELECT')) AS droits_d_avant_le_verrou_remis;
