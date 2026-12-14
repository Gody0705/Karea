-- ==============================================================================
-- KAREA - SUPPRESSION DE L'ANCIENNE CLÉ withdrawal_rate_usd_per_token
-- Fichier : supabase/sql/supprimer_ancien_taux_retrait.sql
--
-- À exécuter EN UNE FOIS dans Supabase > SQL Editor. Script ré-exécutable sans risque.
--
-- Pourquoi : app_config contient deux taux de retrait.
--   - withdrawal_rate_usd            : le vrai taux (créé à l'étape 1), affiché dans Admin › Réglages.
--   - withdrawal_rate_usd_per_token  : ancienne clé, lue par AUCUNE fonction SQL ni AUCUN code de l'app.
-- On supprime l'ancienne pour éviter toute confusion.
--
-- Ce script ne touche à rien d'autre : ni facturation, ni tokens, ni cadeaux, ni soldes.
-- La suppression est notée dans le Journal admin (auteur « Système (script SQL) »).
-- ==============================================================================

BEGIN;

DO $$
DECLARE
    v_old JSONB;
BEGIN
    -- Garde-fou : on ne supprime l'ancienne clé que si la nouvelle existe bien.
    IF NOT EXISTS (SELECT 1 FROM public.app_config WHERE key = 'withdrawal_rate_usd') THEN
        RAISE EXCEPTION 'withdrawal_rate_usd est absente de app_config : suppression annulée (appliquez d''abord admin_etape1_vue_ensemble.sql).';
    END IF;

    DELETE FROM public.app_config
    WHERE key = 'withdrawal_rate_usd_per_token'
    RETURNING value INTO v_old;

    IF FOUND THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, 'Système (script SQL)', 'update_setting', NULL, NULL,
                'Suppression de l''ancienne clé withdrawal_rate_usd_per_token, lue par aucun code (le taux utilisé est withdrawal_rate_usd)',
                jsonb_build_object('key', 'withdrawal_rate_usd_per_token', 'before', v_old, 'after', NULL));
        RAISE NOTICE 'Clé withdrawal_rate_usd_per_token supprimée (ancienne valeur : %).', v_old;
    ELSE
        RAISE NOTICE 'Clé withdrawal_rate_usd_per_token déjà absente : rien à faire.';
    END IF;
END $$;

COMMIT;

-- ------------------------------------------------------------------------------
-- VÉRIFICATION : doit afficher une seule ligne, withdrawal_rate_usd (0.0038).
-- ------------------------------------------------------------------------------
SELECT key, value, updated_at
FROM public.app_config
WHERE key LIKE 'withdrawal_rate%'
ORDER BY key;
