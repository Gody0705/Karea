-- ==============================================================================
-- KAREA - BASCULE : NOUVELLE VALEUR DES CRÉDITS DES FEMMES
-- ------------------------------------------------------------------------------
-- Décisions du propriétaire du 2026-12-29, prises après la recherche en lecture seule
-- recherche_valeur_credits_femmes.sql (11 femmes : 37,48 $ aujourd'hui, 40,26 $ avec l'option C) :
--   - les tokens restent l'argent des hommes : prix des packs inchangés ;
--   - part des femmes : 47,5 % des tokens pour les appels directs, le Hasard ET les cadeaux (au lieu
--     de 40 %) ; la part de Karea passe à 52,5 % ;
--   - un crédit vaut 0,01 $ au retrait (au lieu de 0,0038 $). Calculés ensuite par la base, sans rien
--     changer d'autre : retrait minimum de 20 $ = 2 000 crédits, bonus de bienvenue de 5 $ = 500 crédits ;
--   - crédits entiers à chaque minute, arrondis comme aujourd'hui (aucune fonction de facturation touchée) ;
--   - soldes, option C : comme si chaque femme avait reçu 47,5 % de ses appels (directs et Hasard) à 0,01 $
--     depuis le début. Bonus de bienvenue, tâches, parrainage, cadeaux et retraits gardent leur valeur en
--     dollars. Arrondi au crédit supérieur : aucun solde ne baisse, même d'un centime ;
--   - bonus de bienvenue déjà enregistrés (en attente, bloqués, refusés, versés) : même valeur en dollars,
--     soit 500 crédits pour 5 $. Pour les bonus versés, c'est ce qui garde juste la règle du retrait
--     (« au moins 15 $ de vrais gains avec le bonus ») ; les crédits sont déjà dans le solde ;
--   - tâches : récompenses à la même valeur en dollars (5 → 2, 10 → 4, 5 → 2, 50 → 19) ;
--   - niveaux : seuils inchangés.
--
-- Ce que fait ce script, en UNE SEULE transaction (tout ou rien) :
--   1. Pendant la bascule (moins d'une seconde), plus personne n'écrit dans les profils, les appels, les
--      transactions et les retraits, et personne ne lit les réglages, les bonus de bienvenue ni les tâches.
--      Un appel, un cadeau ou une tâche réclamée à ce moment attend la fin, puis continue avec les nouvelles
--      valeurs.
--   2. Garde-fous : il s'arrête sans rien changer si un appel est en cours ou sonne (mêmes règles que
--      _female_in_active_call : un vieil appel abandonné ne compte pas), si la bascule a déjà été faite, si
--      les réglages ne sont plus ceux de la recherche (40 %, 40 %, 40 %, 0,0038 $), si le contrôle anti-perte
--      refuse les nouvelles valeurs, ou si la fonction des cadeaux ne lit plus sa part dans app_config.
--   3. Journal avant / après de chaque femme : nouvelle table credit_value_conversions (lue par l'équipe
--      seulement, rien pour les membres) et une ligne « credit_value_conversion » par femme dans le journal admin.
--   4. Nouveaux soldes (option C) ; nouvelles parts et nouvelle valeur du crédit (journal « update_setting »,
--      comme Admin › Réglages) ; bonus de bienvenue et retraits en attente convertis à la même valeur en
--      dollars ; récompenses des tâches (journal « update_female_task »).
--
-- Ce qui ne change pas : aucune fonction n'est créée ni modifiée (facturation, cadeaux, retraits, niveaux,
-- tâches, parrainage, bonus de bienvenue) ; les prix des packs et des appels ; les seuils des niveaux ;
-- l'historique des transactions (les anciennes lignes gardent leurs crédits d'avant) ; le minimum de retrait
-- en dollars ; welcome_bonus_usd (5 $). Le complément de l'option C n'est pas une transaction : il ne compte
-- ni pour les niveaux, ni pour les tâches, ni pour le parrainage, ni comme « vrais gains » pour le retrait.
--
-- Une seule exception technique : si une femme NON vérifiée voit son solde augmenter (option C), la règle
-- « une femme non vérifiée ne reçoit aucun crédit » (déclencheur trg_block_unverified_female_earnings) est
-- coupée le temps de cette mise à jour, puis remise dans la même transaction. La ligne de contrôle vérifie
-- qu'elle est bien remise (regle_non_verifiees_active).
--
-- Si le script s'arrête sur « lock timeout » ou « deadlock » : rien n'a changé, relance-le.
-- Après une bascule réussie, il refuse de tourner une deuxième fois (« déjà faite ») : rien n'est converti deux fois.
--
-- LIGNE DE CONTRÔLE (à la fin) : toutes les colonnes oui/non doivent être à true. total_avant_usd et
-- total_apres_usd doivent être proches de la recherche (37,48 $ et 40,26 $), sauf gains depuis.
-- ==============================================================================

BEGIN;

-- Ne pas attendre indéfiniment derrière une autre opération : au bout de 10 s, arrêt sans rien changer
SET LOCAL lock_timeout = '10s';

-- ------------------------------------------------------------------------------
-- 1. PERSONNE N'ÉCRIT PENDANT LA BASCULE (elle dure moins d'une seconde)
-- ------------------------------------------------------------------------------
LOCK TABLE public.profiles, public.call_sessions, public.transactions, public.withdrawals IN EXCLUSIVE MODE;
LOCK TABLE public.app_config, public.welcome_bonuses, public.female_tasks IN ACCESS EXCLUSIVE MODE;

-- ------------------------------------------------------------------------------
-- 2. JOURNAL AVANT / APRÈS (une ligne par femme ; lu par l'équipe seulement)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.credit_value_conversions (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    converted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Avant : solde, valeur d'un crédit, valeur en dollars
    balance_before NUMERIC(12, 4) NOT NULL,
    rate_before NUMERIC(14, 8) NOT NULL,
    usd_before NUMERIC(14, 4) NOT NULL,
    -- Ses appels depuis toujours (directs et Hasard) : tokens payés par les hommes, crédits reçus ;
    -- crédits reçus pour les cadeaux (gardent leur valeur en dollars)
    call_tokens NUMERIC(14, 4) NOT NULL,
    call_credits_before NUMERIC(14, 4) NOT NULL,
    gift_credits_before NUMERIC(14, 4) NOT NULL,
    -- Après : part des femmes (%), solde, valeur d'un crédit, valeur en dollars
    share_after NUMERIC(6, 3) NOT NULL,
    balance_after NUMERIC(12, 4) NOT NULL,
    rate_after NUMERIC(14, 8) NOT NULL,
    usd_after NUMERIC(14, 4) NOT NULL,
    method TEXT NOT NULL
);

ALTER TABLE public.credit_value_conversions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_value_conversions FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.credit_value_conversions IS
    'Bascule du 2026-12-29 (bascule_valeur_credits_femmes.sql) : solde de chaque femme avant et après le passage à 47,5 % des tokens et 1 crédit = 0,01 $. Écrite une seule fois par ce script.';

-- ------------------------------------------------------------------------------
-- 3. GARDE-FOUS, PUIS BASCULE
-- ------------------------------------------------------------------------------
DO $bascule$
DECLARE
    -- Valeurs décidées le 2026-12-29
    c_part CONSTANT NUMERIC := 47.5;     -- % des tokens pour la femme : appels directs, Hasard, cadeaux
    c_taux CONSTANT NUMERIC := 0.01;     -- dollars par crédit au retrait
    -- Valeurs vues dans la recherche : le script s'arrête si elles ont changé depuis
    c_part_avant CONSTANT NUMERIC := 40;
    c_taux_avant CONSTANT NUMERIC := 0.0038;
    c_motif CONSTANT TEXT := 'Nouvelle valeur des crédits des femmes (décision du 2026-12-29) : 47,5 % des tokens, 1 crédit = 0,01 $ au retrait';
    c_systeme CONSTANT TEXT := 'Système (script SQL)';
    v_missing TEXT;
    v_rate NUMERIC;
    v_call NUMERIC;
    v_hasard NUMERIC;
    v_gift NUMERIC;
    v_gift_read NUMERIC;
    v_safety JSONB;
    v_live INTEGER;
    v_women INTEGER;
    v_up_unverified INTEGER;
    v_trigger_mode "char";
    v_toggled BOOLEAN := FALSE;
    v_row RECORD;
    v_new NUMERIC;
    v_json JSONB;
    v_count INTEGER;
    v_details JSONB;
    v_bonus_count INTEGER := 0;
    v_withdrawal_count INTEGER := 0;
    v_task_count INTEGER := 0;
    v_usd_before NUMERIC;
    v_usd_after NUMERIC;
BEGIN
    -- 3.1 Tables, colonnes et fonctions utilisées
    SELECT string_agg(t || '.' || c, ', ') INTO v_missing
    FROM (VALUES ('profiles', 'id'), ('profiles', 'gender'), ('profiles', 'is_verified'), ('profiles', 'first_name'),
                 ('profiles', 'earned_tokens'), ('profiles', 'updated_at'),
                 ('transactions', 'payer_id'), ('transactions', 'payee_id'), ('transactions', 'amount'),
                 ('transactions', 'payee_earnings'), ('transactions', 'type'),
                 ('withdrawals', 'user_id'), ('withdrawals', 'tokens'), ('withdrawals', 'rate_usd'),
                 ('withdrawals', 'amount'), ('withdrawals', 'status'),
                 ('welcome_bonuses', 'user_id'), ('welcome_bonuses', 'status'), ('welcome_bonuses', 'tokens'),
                 ('welcome_bonuses', 'usd_value'), ('welcome_bonuses', 'rate_usd'), ('welcome_bonuses', 'updated_at'),
                 ('female_tasks', 'task_key'), ('female_tasks', 'reward_credits'), ('female_tasks', 'updated_at'),
                 ('app_config', 'key'), ('app_config', 'value'), ('app_config', 'updated_at'),
                 ('admin_logs', 'admin_label'), ('admin_logs', 'action'), ('admin_logs', 'target_user_id'),
                 ('admin_logs', 'target_label'), ('admin_logs', 'reason'), ('admin_logs', 'details')) AS x(t, c)
    WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = x.t AND column_name = x.c);
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Colonnes introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    SELECT string_agg(sig, ', ') INTO v_missing
    FROM unnest(ARRAY['public._female_in_active_call(uuid)', 'public._min_pack_price_per_token()',
                      'public._pricing_safety(numeric, numeric, numeric, numeric, numeric)',
                      'public._withdrawal_min_tokens(numeric)', 'public._welcome_bonus_amount()',
                      'public.send_gift(uuid, uuid)']) AS sig
    WHERE to_regprocedure(sig) IS NULL;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Fonctions introuvables : %. Script arrêté, rien n''a changé.', v_missing;
    END IF;

    -- 3.2 Une seule bascule
    IF EXISTS (SELECT 1 FROM public.credit_value_conversions) THEN
        RAISE EXCEPTION 'La bascule a déjà été faite le % : rien n''a changé (rien n''est converti deux fois).',
            (SELECT min(converted_at) FROM public.credit_value_conversions);
    END IF;

    -- 3.3 Les réglages sont ceux de la recherche
    SELECT max(n) FILTER (WHERE key = 'withdrawal_rate_usd'),
           max(n) FILTER (WHERE key = 'female_share_percentage'),
           max(n) FILTER (WHERE key = 'hasard_female_share_percentage'),
           max(n) FILTER (WHERE key = 'gift_female_share_percent')
    INTO v_rate, v_call, v_hasard, v_gift
    FROM (SELECT key,
                 CASE jsonb_typeof(value)
                     WHEN 'number' THEN (value #>> '{}')::NUMERIC
                     WHEN 'string' THEN CASE WHEN (value #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$'
                                             THEN btrim(value #>> '{}')::NUMERIC END
                 END AS n
          FROM public.app_config
          WHERE key IN ('withdrawal_rate_usd', 'female_share_percentage', 'hasard_female_share_percentage',
                        'gift_female_share_percent')) c;
    IF v_rate IS DISTINCT FROM c_taux_avant OR v_call IS DISTINCT FROM c_part_avant
       OR v_hasard IS DISTINCT FROM c_part_avant OR v_gift IS DISTINCT FROM c_part_avant THEN
        RAISE EXCEPTION 'Les réglages ne sont plus ceux de la recherche (appels %, Hasard %, cadeaux %, crédit % $ ; attendu 40, 40, 40, 0.0038). Script arrêté, rien n''a changé.',
            v_call, v_hasard, v_gift, v_rate;
    END IF;

    -- 3.4 La fonction des cadeaux lit bien sa part dans app_config (même lecture qu'elle : value->>0)
    SELECT (value ->> 0)::NUMERIC INTO v_gift_read FROM public.app_config WHERE key = 'gift_female_share_percent';
    IF position('gift_female_share_percent' IN (SELECT prosrc FROM pg_proc WHERE oid = 'public.send_gift(uuid, uuid)'::regprocedure)) = 0
       OR v_gift_read IS DISTINCT FROM v_gift THEN
        RAISE EXCEPTION 'La fonction des cadeaux (send_gift) ne lit plus sa part dans app_config : 47,5 %% ne s''appliquerait pas aux cadeaux. Script arrêté, rien n''a changé.';
    END IF;

    -- 3.5 Contrôle anti-perte avec les nouvelles valeurs (pack le moins cher par token)
    v_safety := public._pricing_safety(c_part, c_part, c_taux, public._min_pack_price_per_token(), c_part);
    IF NOT COALESCE((v_safety ->> 'evaluable')::BOOLEAN, FALSE) OR NOT COALESCE((v_safety ->> 'safe')::BOOLEAN, FALSE) THEN
        RAISE EXCEPTION 'Contrôle anti-perte refusé avec 47,5 %% et 0,01 $ (%). Script arrêté, rien n''a changé.', v_safety;
    END IF;

    -- 3.6 Aucun appel en cours ni qui sonne (tout appel a une femme d'un côté)
    SELECT count(*) INTO v_live
    FROM public.profiles p
    WHERE p.gender = 'female' AND public._female_in_active_call(p.id);
    IF v_live > 0 THEN
        RAISE EXCEPTION '% appel(s) en cours ou qui sonnent. Script arrêté, rien n''a changé : relance-le dans quelques minutes.', v_live;
    END IF;

    -- 3.7 Bonus de bienvenue : chaque bonus enregistré a sa valeur en dollars
    IF EXISTS (SELECT 1 FROM public.welcome_bonuses WHERE tokens IS NOT NULL AND (usd_value IS NULL OR usd_value <= 0)) THEN
        RAISE EXCEPTION 'Des bonus de bienvenue ont des crédits sans valeur en dollars. Script arrêté, rien n''a changé. Envoie le résultat de : SELECT user_id, status, tokens, usd_value FROM public.welcome_bonuses WHERE tokens IS NOT NULL AND (usd_value IS NULL OR usd_value <= 0);';
    END IF;

    -- Les soldes ne peuvent être changés que par le serveur (protect_profile_financial_columns)
    PERFORM set_config('karea.internal_billing', 'true', true);

    -- --------------------------------------------------------------------------
    -- 4. SOLDES : OPTION C, AVEC LE JOURNAL AVANT / APRÈS
    --    Mêmes femmes et même calcul que la requête 1 de recherche_valeur_credits_femmes.sql
    -- --------------------------------------------------------------------------
    INSERT INTO public.credit_value_conversions (user_id, balance_before, rate_before, usd_before, call_tokens,
        call_credits_before, gift_credits_before, share_after, balance_after, rate_after, usd_after, method)
    SELECT f.id, f.solde, v_rate, f.solde * v_rate, f.tokens_appels, f.credits_appels, f.credits_cadeaux,
           c_part, x.apres, c_taux, x.apres * c_taux,
           'C : appels (directs et Hasard) recalculés à 47,5 % et 0,01 $ ; le reste garde sa valeur en dollars'
    FROM (
        SELECT p.id,
               COALESCE(p.earned_tokens, 0) AS solde,
               COALESCE(g.tokens_appels, 0) AS tokens_appels,
               COALESCE(g.credits_appels, 0) AS credits_appels,
               COALESCE(g.credits_cadeaux, 0) AS credits_cadeaux
        FROM public.profiles p
        LEFT JOIN (
            SELECT t.payee_id AS user_id,
                   sum(t.amount) FILTER (WHERE t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile',
                                                          'call_final', 'hasard_intro', 'hasard_minute')) AS tokens_appels,
                   sum(t.payee_earnings) FILTER (WHERE t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile',
                                                                  'call_final', 'hasard_intro', 'hasard_minute')) AS credits_appels,
                   sum(t.payee_earnings) FILTER (WHERE t.type IN ('gift', 'gift_received')) AS credits_cadeaux
            FROM public.transactions t
            WHERE t.payee_id IS NOT NULL AND t.payer_id IS DISTINCT FROM t.payee_id
            GROUP BY t.payee_id
        ) g ON g.user_id = p.id
        LEFT JOIN (
            SELECT w.user_id, sum(w.amount) AS attente_usd
            FROM public.withdrawals w
            WHERE w.user_id IS NOT NULL AND w.status = 'pending'
            GROUP BY w.user_id
        ) r ON r.user_id = p.id
        WHERE p.gender = 'female'
          AND (COALESCE(p.earned_tokens, 0) > 0 OR COALESCE(g.tokens_appels, 0) > 0 OR COALESCE(r.attente_usd, 0) > 0)
    ) f
    CROSS JOIN LATERAL (
        SELECT GREATEST(0,
                        ceil(f.solde * v_rate / c_taux),
                        ceil((f.solde * v_rate - f.credits_appels * v_rate + f.tokens_appels * c_part / 100 * c_taux) / c_taux)) AS apres
    ) x;
    GET DIAGNOSTICS v_women = ROW_COUNT;

    -- Femme non vérifiée dont le solde augmente : la règle « aucun crédit sans vérification » est coupée
    -- seulement le temps de la mise à jour (même transaction)
    SELECT count(*) INTO v_up_unverified
    FROM public.credit_value_conversions j
    JOIN public.profiles p ON p.id = j.user_id
    WHERE p.is_verified IS NOT TRUE AND j.balance_after > j.balance_before;
    SELECT tgenabled INTO v_trigger_mode
    FROM pg_trigger
    WHERE tgrelid = 'public.profiles'::regclass AND tgname = 'trg_block_unverified_female_earnings' AND NOT tgisinternal;
    IF v_up_unverified > 0 AND v_trigger_mode IN ('O', 'A') THEN
        ALTER TABLE public.profiles DISABLE TRIGGER trg_block_unverified_female_earnings;
        v_toggled := TRUE;
    END IF;

    UPDATE public.profiles p
    SET earned_tokens = j.balance_after, updated_at = NOW()
    FROM public.credit_value_conversions j
    WHERE j.user_id = p.id AND p.earned_tokens IS DISTINCT FROM j.balance_after;

    IF v_toggled THEN
        IF v_trigger_mode = 'A' THEN
            ALTER TABLE public.profiles ENABLE ALWAYS TRIGGER trg_block_unverified_female_earnings;
        ELSE
            ALTER TABLE public.profiles ENABLE TRIGGER trg_block_unverified_female_earnings;
        END IF;
    END IF;

    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    SELECT NULL, c_systeme, 'credit_value_conversion', j.user_id, p.first_name, c_motif,
           jsonb_build_object(
               'method', 'C',
               'before', jsonb_build_object('credits', j.balance_before, 'rate_usd', j.rate_before, 'usd', round(j.usd_before, 4)),
               'after', jsonb_build_object('credits', j.balance_after, 'rate_usd', j.rate_after, 'usd', round(j.usd_after, 4)),
               'call_tokens', j.call_tokens, 'call_credits_before', j.call_credits_before,
               'gift_credits_before', j.gift_credits_before, 'share_after', j.share_after)
    FROM public.credit_value_conversions j
    JOIN public.profiles p ON p.id = j.user_id;

    SELECT COALESCE(sum(usd_before), 0), COALESCE(sum(usd_after), 0) INTO v_usd_before, v_usd_after
    FROM public.credit_value_conversions;

    -- --------------------------------------------------------------------------
    -- 5. RÉGLAGES : 47,5 % (appels directs, Hasard, cadeaux), part de Karea 52,5 %, crédit à 0,01 $
    --    Même type de valeur qu'avant (nombre ou texte), comme Admin › Réglages
    -- --------------------------------------------------------------------------
    FOR v_row IN
        SELECT key, value FROM public.app_config
        WHERE key IN ('female_share_percentage', 'hasard_female_share_percentage', 'gift_female_share_percent',
                      'platform_share_percentage', 'withdrawal_rate_usd')
        ORDER BY key
    LOOP
        v_new := CASE v_row.key WHEN 'withdrawal_rate_usd' THEN c_taux
                                WHEN 'platform_share_percentage' THEN 100 - c_part
                                ELSE c_part END;
        v_json := CASE WHEN jsonb_typeof(v_row.value) = 'string' THEN to_jsonb(v_new::TEXT) ELSE to_jsonb(v_new) END;
        UPDATE public.app_config SET value = v_json, updated_at = NOW() WHERE key = v_row.key;
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, c_systeme, 'update_setting', NULL, NULL, c_motif,
                jsonb_build_object('table', 'app_config', 'key', v_row.key, 'before', v_row.value, 'after', v_json));
    END LOOP;

    -- --------------------------------------------------------------------------
    -- 6. BONUS DE BIENVENUE ENREGISTRÉS : même valeur en dollars (5 $ = 500 crédits)
    -- --------------------------------------------------------------------------
    SELECT count(*), COALESCE(jsonb_agg(jsonb_build_object('user_id', user_id, 'status', status, 'before', tokens,
                                                           'after', round(usd_value / c_taux), 'usd', usd_value)
                                        ORDER BY created_at), '[]'::JSONB)
    INTO v_bonus_count, v_details
    FROM public.welcome_bonuses
    WHERE tokens IS NOT NULL AND tokens <> round(usd_value / c_taux);

    UPDATE public.welcome_bonuses
    SET tokens = round(usd_value / c_taux)::BIGINT, rate_usd = c_taux, updated_at = NOW()
    WHERE tokens IS NOT NULL AND (tokens <> round(usd_value / c_taux) OR rate_usd IS DISTINCT FROM c_taux);

    IF v_bonus_count > 0 THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, c_systeme, 'welcome_bonus_conversion', NULL, NULL, c_motif,
                jsonb_build_object('table', 'welcome_bonuses', 'count', v_bonus_count, 'rate_usd_after', c_taux, 'rows', v_details));
    END IF;

    -- --------------------------------------------------------------------------
    -- 7. RETRAITS EN ATTENTE : même valeur en dollars (montant à payer inchangé ; un refus rendrait
    --    des crédits qui valent ce qui avait été demandé, pas 2,6 fois plus)
    -- --------------------------------------------------------------------------
    SELECT count(*), COALESCE(jsonb_agg(jsonb_build_object('withdrawal_id', id, 'user_id', user_id, 'before', tokens,
                                                           'after', GREATEST(1, ceil(tokens * rate_usd / c_taux)),
                                                           'amount_usd', amount) ORDER BY created_at), '[]'::JSONB)
    INTO v_withdrawal_count, v_details
    FROM public.withdrawals
    WHERE status = 'pending' AND rate_usd <> c_taux;

    UPDATE public.withdrawals
    SET tokens = GREATEST(1, ceil(tokens * rate_usd / c_taux))::INTEGER, rate_usd = c_taux
    WHERE status = 'pending' AND rate_usd <> c_taux;

    IF v_withdrawal_count > 0 THEN
        INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
        VALUES (NULL, c_systeme, 'withdrawal_conversion', NULL, NULL, c_motif,
                jsonb_build_object('table', 'withdrawals', 'count', v_withdrawal_count, 'rate_usd_after', c_taux, 'rows', v_details));
    END IF;

    -- --------------------------------------------------------------------------
    -- 8. TÂCHES : récompenses à la même valeur en dollars (au moins 1 crédit)
    -- --------------------------------------------------------------------------
    FOR v_row IN SELECT * FROM public.female_tasks ORDER BY sort_order, task_key LOOP
        v_new := GREATEST(1, round(v_row.reward_credits * v_rate / c_taux));
        IF v_new <> v_row.reward_credits THEN
            UPDATE public.female_tasks SET reward_credits = v_new::INTEGER, updated_at = NOW() WHERE task_key = v_row.task_key;
            INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
            VALUES (NULL, c_systeme, 'update_female_task', NULL, NULL, c_motif, jsonb_build_object(
                'table', 'female_tasks', 'task_key', v_row.task_key,
                'before', jsonb_build_object('target', v_row.target, 'reward_credits', v_row.reward_credits,
                                             'is_active', v_row.is_active, 'min_call_seconds', v_row.min_call_seconds),
                'after', jsonb_build_object('target', v_row.target, 'reward_credits', v_new::INTEGER,
                                            'is_active', v_row.is_active, 'min_call_seconds', v_row.min_call_seconds)));
            v_task_count := v_task_count + 1;
        END IF;
    END LOOP;

    -- --------------------------------------------------------------------------
    -- 9. RÉSUMÉ DANS LE JOURNAL ADMIN
    -- --------------------------------------------------------------------------
    INSERT INTO public.admin_logs (admin_id, admin_label, action, target_user_id, target_label, reason, details)
    VALUES (NULL, c_systeme, 'credit_value_switch', NULL, NULL, c_motif, jsonb_build_object(
        'share_before', c_part_avant, 'share_after', c_part, 'rate_usd_before', v_rate, 'rate_usd_after', c_taux,
        'women', v_women, 'usd_before', round(v_usd_before, 2), 'usd_after', round(v_usd_after, 2),
        'welcome_bonuses', v_bonus_count, 'pending_withdrawals', v_withdrawal_count, 'tasks', v_task_count,
        'unverified_rule_paused', v_toggled, 'safety', v_safety));

    PERFORM set_config('karea.internal_billing', 'false', true);

    RAISE NOTICE 'Bascule faite : % femme(s), % $ → % $ ; % bonus de bienvenue, % retrait(s) en attente, % tâche(s).',
        v_women, round(v_usd_before, 2), round(v_usd_after, 2), v_bonus_count, v_withdrawal_count, v_task_count;
END
$bascule$;

COMMIT;

-- ==============================================================================
-- LIGNE DE CONTRÔLE : toutes les colonnes oui/non doivent être à true
-- ==============================================================================
WITH cfg AS (
    SELECT key,
           CASE jsonb_typeof(value)
               WHEN 'number' THEN (value #>> '{}')::NUMERIC
               WHEN 'string' THEN CASE WHEN (value #>> '{}') ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' THEN btrim(value #>> '{}')::NUMERIC END
           END AS v
    FROM public.app_config
)
SELECT
    ((SELECT v FROM cfg WHERE key = 'female_share_percentage') = 47.5
     AND (SELECT v FROM cfg WHERE key = 'hasard_female_share_percentage') = 47.5
     AND (SELECT v FROM cfg WHERE key = 'gift_female_share_percent') = 47.5) AS parts_femmes_47_5,
    COALESCE((SELECT v FROM cfg WHERE key = 'platform_share_percentage') = 52.5, TRUE) AS part_karea_52_5,
    -- Même lecture que la fonction des cadeaux
    COALESCE((SELECT (value ->> 0)::NUMERIC FROM public.app_config WHERE key = 'gift_female_share_percent') = 47.5, FALSE) AS cadeaux_lisent_47_5,
    (SELECT v FROM cfg WHERE key = 'withdrawal_rate_usd') = 0.01 AS credit_0_01_dollar,
    public._withdrawal_min_tokens((SELECT v FROM cfg WHERE key = 'withdrawal_rate_usd')) = 2000 AS minimum_2000_credits,
    COALESCE((SELECT tokens FROM public._welcome_bonus_amount()) = 500, FALSE) AS nouveau_bonus_500_credits,
    NOT EXISTS (SELECT 1 FROM public.welcome_bonuses
                WHERE tokens IS NOT NULL AND (rate_usd IS DISTINCT FROM 0.01 OR tokens <> round(usd_value / 0.01))) AS bonus_enregistres_meme_dollars,
    NOT EXISTS (SELECT 1 FROM public.withdrawals
                WHERE status = 'pending' AND (rate_usd <> 0.01 OR tokens * rate_usd < amount)) AS retraits_attente_meme_dollars,
    ((SELECT count(*) FROM public.credit_value_conversions) > 0
     AND NOT EXISTS (SELECT 1 FROM public.credit_value_conversions j JOIN public.profiles p ON p.id = j.user_id
                     WHERE p.earned_tokens IS DISTINCT FROM j.balance_after)) AS soldes_convertis,
    NOT EXISTS (SELECT 1 FROM public.credit_value_conversions WHERE usd_after < usd_before) AS aucun_solde_en_baisse,
    COALESCE((SELECT tgenabled IN ('O', 'A') FROM pg_trigger
              WHERE tgrelid = 'public.profiles'::regclass AND tgname = 'trg_block_unverified_female_earnings'
                AND NOT tgisinternal), FALSE) AS regle_non_verifiees_active,
    (SELECT string_agg(task_key || ' ' || reward_credits, ', ' ORDER BY sort_order, task_key) FROM public.female_tasks) AS recompenses_taches,
    (SELECT count(*) FROM public.credit_value_conversions) AS femmes_converties,
    (SELECT round(sum(usd_before), 2) FROM public.credit_value_conversions) AS total_avant_usd,
    (SELECT round(sum(usd_after), 2) FROM public.credit_value_conversions) AS total_apres_usd,
    (SELECT count(*) FROM public.welcome_bonuses WHERE tokens IS NOT NULL) AS bonus_enregistres,
    (SELECT min(converted_at) FROM public.credit_value_conversions) AS bascule_faite_le;
