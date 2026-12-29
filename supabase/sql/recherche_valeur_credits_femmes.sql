-- =============================================================================
-- KAREA - RECHERCHE EN LECTURE SEULE : VALEUR DES CRÉDITS DES FEMMES
-- =============================================================================
-- Ce fichier ne modifie RIEN : il contient seulement deux requêtes SELECT.
-- Lance-les UNE PAR UNE dans le SQL Editor de Supabase : sélectionne le texte d'une
-- requête (du « WITH » jusqu'au point-virgule), puis « Run ».
--
-- Valeurs proposées, écrites au début de chaque requête (bloc « proposition ») :
--   part des femmes sur les appels : 47,5 %
--   valeur d'un crédit au retrait  : 0,01 $
-- Les valeurs ACTUELLES sont lues dans app_config.
--
-- REQUÊTE 1 : une ligne par femme (la première ligne est le TOTAL)
--   solde_credits          son solde aujourd'hui
--   valeur_usd             ce solde au taux actuel (withdrawal_rate_usd)
--   tokens_appels          tokens payés par les hommes pendant ses appels (directs et Hasard), depuis toujours
--   credits_appels         crédits qu'elle a reçus pour ces appels
--   credits_cadeaux        crédits reçus pour les cadeaux (pour information : pas recalculés)
--   retraits_attente_usd   demandes de retrait en attente (déjà retirées du solde)
--   retraits_payes_usd     retraits déjà payés
--   a_usd                  option A : même nombre de crédits, chaque crédit vaut 0,01 $
--                          (un bonus de bienvenue encore dans le solde vaudrait alors plus de 5 $)
--   b_credits, b_usd       option B : même valeur en dollars (donc moins de crédits)
--   c_credits, c_usd       option C : comme si elle avait reçu 47,5 % de ses appels à 0,01 $ depuis le début
--                          = valeur actuelle − crédits d'appels × taux actuel + tokens d'appels × 47,5 % × 0,01 $
--                          Bonus de bienvenue, tâches, parrainage, cadeaux et retraits gardent leur valeur en dollars.
--   c_gain_usd             ce que l'option C ajoute, en dollars (sur la ligne TOTAL : ce que ça coûte à Karea)
--   baisse_usd             vrai si une des trois options ferait baisser son solde en dollars (doit être faux partout)
-- Les crédits des options B et C sont arrondis au crédit supérieur : aucun solde ne baisse, même d'un centime.
--
-- REQUÊTE 2 : les réglages actuels et ce qu'ils deviennent (prix par minute, Hasard, cadeaux,
-- niveaux, tâches, bonus de bienvenue, retraits en attente, parrainage, contrôle anti-perte).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- REQUÊTE 1 : une ligne par femme
-- -----------------------------------------------------------------------------
WITH proposition AS (
    SELECT 47.5::NUMERIC AS nouvelle_part,   -- % des tokens d'un appel donnés à la femme
           0.01::NUMERIC AS nouveau_taux     -- dollars par crédit au retrait
),
actuel AS (
    SELECT (SELECT CASE WHEN (value #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (value #>> '{}')::NUMERIC END
            FROM public.app_config WHERE key = 'withdrawal_rate_usd') AS taux
),
gains AS (
    SELECT t.payee_id AS user_id,
           COALESCE(sum(t.amount) FILTER (WHERE t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile',
                                                           'call_final', 'hasard_intro', 'hasard_minute')), 0) AS tokens_appels,
           COALESCE(sum(t.payee_earnings) FILTER (WHERE t.type IN ('call_minute', 'call_per_second', 'call_pickup', 'call_final_reconcile',
                                                                   'call_final', 'hasard_intro', 'hasard_minute')), 0) AS credits_appels,
           COALESCE(sum(t.payee_earnings) FILTER (WHERE t.type IN ('gift', 'gift_received')), 0) AS credits_cadeaux
    FROM public.transactions t
    WHERE t.payee_id IS NOT NULL
      AND t.payer_id IS DISTINCT FROM t.payee_id
    GROUP BY t.payee_id
),
retraits AS (
    SELECT w.user_id,
           COALESCE(sum(w.amount) FILTER (WHERE w.status = 'pending'), 0) AS attente_usd,
           COALESCE(sum(w.amount) FILTER (WHERE w.status = 'paid'), 0) AS payes_usd
    FROM public.withdrawals w
    WHERE w.user_id IS NOT NULL
    GROUP BY w.user_id
),
femmes AS (
    SELECT p.id, p.first_name, p.is_verified, p.account_status,
           COALESCE(p.earned_tokens, 0) AS solde,
           COALESCE(g.tokens_appels, 0) AS tokens_appels,
           COALESCE(g.credits_appels, 0) AS credits_appels,
           COALESCE(g.credits_cadeaux, 0) AS credits_cadeaux,
           COALESCE(r.attente_usd, 0) AS attente_usd,
           COALESCE(r.payes_usd, 0) AS payes_usd
    FROM public.profiles p
    LEFT JOIN gains g ON g.user_id = p.id
    LEFT JOIN retraits r ON r.user_id = p.id
    WHERE p.gender = 'female'
      AND (COALESCE(p.earned_tokens, 0) > 0 OR COALESCE(g.tokens_appels, 0) > 0 OR COALESCE(r.attente_usd, 0) > 0)
),
calcul AS (
    SELECT f.*,
           f.solde * a.taux AS valeur_exacte,
           f.solde * x.nouveau_taux AS a_exacte,
           ceil(f.solde * a.taux / x.nouveau_taux) AS b_credits,
           ceil((f.solde * a.taux - f.credits_appels * a.taux
                 + f.tokens_appels * x.nouvelle_part / 100 * x.nouveau_taux) / x.nouveau_taux) AS c_credits,
           x.nouveau_taux
    FROM femmes f
    CROSS JOIN proposition x
    CROSS JOIN actuel a
),
lignes AS (
    SELECT 1 AS ordre, first_name AS prenom, left(id::TEXT, 8) AS id_court, is_verified AS verifiee, account_status AS compte,
           solde, valeur_exacte, tokens_appels, credits_appels, credits_cadeaux, attente_usd, payes_usd,
           a_exacte, b_credits, b_credits * nouveau_taux AS b_exacte, c_credits, c_credits * nouveau_taux AS c_exacte,
           (a_exacte < valeur_exacte OR b_credits * nouveau_taux < valeur_exacte OR c_credits * nouveau_taux < valeur_exacte) AS baisse
    FROM calcul
)
SELECT r.prenom, r.id_court, r.verifiee, r.compte,
       r.solde AS solde_credits,
       round(r.valeur_exacte, 2) AS valeur_usd,
       r.tokens_appels, r.credits_appels, r.credits_cadeaux,
       round(r.attente_usd, 2) AS retraits_attente_usd,
       round(r.payes_usd, 2) AS retraits_payes_usd,
       round(r.a_exacte, 2) AS a_usd,
       r.b_credits, round(r.b_exacte, 2) AS b_usd,
       r.c_credits, round(r.c_exacte, 2) AS c_usd,
       round(r.c_exacte - r.valeur_exacte, 2) AS c_gain_usd,
       r.baisse AS baisse_usd
FROM (
    SELECT 0 AS ordre, 'TOTAL : ' || count(*) || ' femmes' AS prenom, NULL::TEXT AS id_court, NULL::BOOLEAN AS verifiee, NULL::TEXT AS compte,
           sum(solde) AS solde, sum(valeur_exacte) AS valeur_exacte, sum(tokens_appels) AS tokens_appels,
           sum(credits_appels) AS credits_appels, sum(credits_cadeaux) AS credits_cadeaux,
           sum(attente_usd) AS attente_usd, sum(payes_usd) AS payes_usd,
           sum(a_exacte) AS a_exacte, sum(b_credits) AS b_credits, sum(b_exacte) AS b_exacte,
           sum(c_credits) AS c_credits, sum(c_exacte) AS c_exacte, COALESCE(bool_or(baisse), FALSE) AS baisse
    FROM lignes
    UNION ALL
    SELECT ordre, prenom, id_court, verifiee, compte, solde, valeur_exacte, tokens_appels, credits_appels, credits_cadeaux,
           attente_usd, payes_usd, a_exacte, b_credits, b_exacte, c_credits, c_exacte, baisse
    FROM lignes
) r
ORDER BY r.ordre, r.c_exacte DESC, r.prenom;


-- -----------------------------------------------------------------------------
-- REQUÊTE 2 : réglages actuels et ce qu'ils deviennent
-- -----------------------------------------------------------------------------
WITH proposition AS (
    SELECT 47.5::NUMERIC AS nouvelle_part,   -- % des tokens d'un appel donnés à la femme
           0.01::NUMERIC AS nouveau_taux     -- dollars par crédit au retrait
),
cfg AS (
    SELECT key, CASE WHEN (value #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (value #>> '{}')::NUMERIC END AS v
    FROM public.app_config
),
n AS (
    SELECT (SELECT v FROM cfg WHERE key = 'withdrawal_rate_usd') AS taux,
           (SELECT v FROM cfg WHERE key = 'female_share_percentage') AS part_appels,
           (SELECT v FROM cfg WHERE key = 'hasard_female_share_percentage') AS part_hasard,
           (SELECT v FROM cfg WHERE key = 'gift_female_share_percent') AS part_cadeaux,
           (SELECT v FROM cfg WHERE key = 'withdrawal_min_usd') AS min_usd,
           (SELECT v FROM cfg WHERE key = 'welcome_bonus_usd') AS bonus_usd,
           (SELECT v FROM cfg WHERE key = 'welcome_bonus_remaining') AS bonus_places,
           (SELECT v FROM cfg WHERE key = 'referral_bonus_percent') AS parrainage_pct,
           (SELECT v FROM cfg WHERE key = 'hasard_intro_price') AS hasard_intro,
           (SELECT v FROM cfg WHERE key = 'hasard_price_per_minute') AS hasard_minute,
           (SELECT min(price / tokens) FROM public.token_packs
            WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD') AS token_min,
           (SELECT max(price / tokens) FROM public.token_packs
            WHERE is_active AND tokens > 0 AND price > 0 AND upper(currency) = 'USD') AS token_max
),
k AS (
    SELECT n.*, x.nouvelle_part, x.nouveau_taux,
           GREATEST(n.part_appels, n.part_hasard, n.part_cadeaux) / 100 * n.taux AS femme_token_actuel,
           GREATEST(x.nouvelle_part, n.part_cadeaux) / 100 * x.nouveau_taux AS femme_token_nouveau
    FROM n CROSS JOIN proposition x
)
SELECT t.rubrique, t.element, t.aujourdhui, t.propose, t.remarque
FROM (
    -- Réglages
    SELECT 100 AS ordre, 'Réglages' AS rubrique, 'Part des femmes : appels directs' AS element,
           COALESCE(trim_scale(part_appels)::TEXT || ' %', 'absent') AS aujourdhui,
           trim_scale(nouvelle_part)::TEXT || ' %' AS propose,
           'female_share_percentage' AS remarque
    FROM k
    UNION ALL
    SELECT 101, 'Réglages', 'Part des femmes : Hasard',
           COALESCE(trim_scale(part_hasard)::TEXT || ' %', 'absent'),
           trim_scale(nouvelle_part)::TEXT || ' % si la même règle vaut pour le Hasard',
           'hasard_female_share_percentage'
    FROM k
    UNION ALL
    SELECT 102, 'Réglages', 'Part des femmes : cadeaux',
           COALESCE(trim_scale(part_cadeaux)::TEXT || ' %', 'absent'),
           'à décider (voir « Cadeaux » plus bas)',
           'gift_female_share_percent'
    FROM k
    UNION ALL
    SELECT 103, 'Réglages', 'Valeur d’un crédit au retrait',
           COALESCE(trim_scale(taux)::TEXT || ' $', 'absent'),
           trim_scale(nouveau_taux)::TEXT || ' $',
           'withdrawal_rate_usd'
    FROM k
    UNION ALL
    SELECT 104, 'Réglages', '100 crédits valent',
           round(100 * taux, 2)::TEXT || ' $',
           round(100 * nouveau_taux, 2)::TEXT || ' $',
           ''
    FROM k
    UNION ALL
    SELECT 105, 'Réglages', '1 token dépensé dans un appel direct rapporte à la femme',
           round(part_appels / 100 * taux, 5)::TEXT || ' $',
           round(nouvelle_part / 100 * nouveau_taux, 5)::TEXT || ' $',
           format('soit %s fois plus', round(nouvelle_part * nouveau_taux / NULLIF(part_appels * taux, 0), 2))
    FROM k
    UNION ALL
    SELECT 106, 'Réglages', 'Retrait minimum',
           format('%s $ = %s crédits', trim_scale(min_usd), ceil(min_usd / NULLIF(taux, 0))),
           format('%s $ = %s crédits', trim_scale(min_usd), ceil(min_usd / nouveau_taux)),
           'withdrawal_min_usd (en dollars, ne change pas)'
    FROM k
    UNION ALL
    SELECT 107, 'Réglages', 'Bonus de bienvenue (nouvelles femmes)',
           format('%s $ = %s crédits', trim_scale(bonus_usd), round(bonus_usd / NULLIF(taux, 0))),
           format('%s $ = %s crédits', trim_scale(bonus_usd), round(bonus_usd / nouveau_taux)),
           format('welcome_bonus_usd ; places restantes : %s', trim_scale(bonus_places))
    FROM k
    UNION ALL
    SELECT 108, 'Réglages', format('Parrainage (%s %%) : pour 1 000 tokens d’appels de la filleule', trim_scale(parrainage_pct)),
           format('filleule %s crédits (%s $) ; marraine %s crédits (%s $)',
                  round(1000 * part_appels / 100, 2), round(1000 * part_appels / 100 * taux, 2),
                  round(1000 * part_appels / 100 * parrainage_pct / 100, 2), round(1000 * part_appels / 100 * parrainage_pct / 100 * taux, 4)),
           format('filleule %s crédits (%s $) ; marraine %s crédits (%s $)',
                  round(1000 * nouvelle_part / 100, 2), round(1000 * nouvelle_part / 100 * nouveau_taux, 2),
                  round(1000 * nouvelle_part / 100 * parrainage_pct / 100, 2), round(1000 * nouvelle_part / 100 * parrainage_pct / 100 * nouveau_taux, 4)),
           'payé par Karea, en plus de la part de la filleule'
    FROM k
    UNION ALL
    SELECT 109, 'Contrôle anti-perte', format('Plus gros pack (token à %s $)', round(token_min, 5)),
           format('femme %s $ par token ; Karea garde %s $ (%s %%)', round(femme_token_actuel, 5),
                  round(token_min - femme_token_actuel, 5), round((token_min - femme_token_actuel) / NULLIF(token_min, 0) * 100, 1)),
           format('femme %s $ par token ; Karea garde %s $ (%s %%)', round(femme_token_nouveau, 5),
                  round(token_min - femme_token_nouveau, 5), round((token_min - femme_token_nouveau) / NULLIF(token_min, 0) * 100, 1)),
           'avant les frais SasPay, Agora et les bonus (bienvenue, tâches, parrainage)'
    FROM k
    UNION ALL
    SELECT 110, 'Contrôle anti-perte', format('Plus petit pack (token à %s $)', round(token_max, 5)),
           format('femme %s $ par token ; Karea garde %s $ (%s %%)', round(femme_token_actuel, 5),
                  round(token_max - femme_token_actuel, 5), round((token_max - femme_token_actuel) / NULLIF(token_max, 0) * 100, 1)),
           format('femme %s $ par token ; Karea garde %s $ (%s %%)', round(femme_token_nouveau, 5),
                  round(token_max - femme_token_nouveau, 5), round((token_max - femme_token_nouveau) / NULLIF(token_max, 0) * 100, 1)),
           'packs en dollars (token_packs)'
    FROM k

    -- Prix par minute (appels directs) : un nombre entier de crédits par minute, arrondi comme aujourd'hui
    UNION ALL
    SELECT 200 + l.level, 'Prix par minute', format('Niveau %s : %s tokens/min', l.level, l.max_price_per_minute),
           format('%s crédits = %s $', round(l.max_price_per_minute * k.part_appels / 100),
                  round(round(l.max_price_per_minute * k.part_appels / 100) * k.taux, 3)),
           format('%s crédits = %s $', round(l.max_price_per_minute * k.nouvelle_part / 100),
                  round(round(l.max_price_per_minute * k.nouvelle_part / 100) * k.nouveau_taux, 2)),
           format('part réelle %s %% (exactement %s crédits) ; arrondi au crédit le plus proche, comme aujourd’hui',
                  round(round(l.max_price_per_minute * k.nouvelle_part / 100) * 100 / l.max_price_per_minute, 1),
                  trim_scale(l.max_price_per_minute * k.nouvelle_part / 100))
    FROM public.female_levels l CROSS JOIN k

    -- Hasard : arrondi vers le bas, comme aujourd'hui
    UNION ALL
    SELECT 300, 'Hasard', format('Forfait du début : %s tokens', trim_scale(hasard_intro)),
           format('%s crédits', floor(hasard_intro * part_hasard / 100)),
           format('%s crédits à %s %%', floor(hasard_intro * nouvelle_part / 100), trim_scale(nouvelle_part)),
           'arrondi vers le bas, comme aujourd’hui'
    FROM k
    UNION ALL
    SELECT 301, 'Hasard', format('Chaque minute : %s tokens', trim_scale(hasard_minute)),
           format('%s crédits', floor(hasard_minute * part_hasard / 100)),
           format('%s crédits à %s %%', floor(hasard_minute * nouvelle_part / 100), trim_scale(nouvelle_part)),
           'arrondi vers le bas, comme aujourd’hui'
    FROM k

    -- Cadeaux actifs
    UNION ALL
    SELECT 400 + row_number() OVER (ORDER BY g.price, g.name), 'Cadeaux', format('%s : %s tokens', g.name, g.price),
           format('%s crédits = %s $', round(g.price * k.part_cadeaux / 100), round(round(g.price * k.part_cadeaux / 100) * k.taux, 3)),
           format('à %s %% : %s crédits = %s $ ; à %s %% : %s crédits = %s $',
                  trim_scale(k.part_cadeaux), round(g.price * k.part_cadeaux / 100), round(round(g.price * k.part_cadeaux / 100) * k.nouveau_taux, 2),
                  trim_scale(k.nouvelle_part), round(g.price * k.nouvelle_part / 100), round(round(g.price * k.nouvelle_part / 100) * k.nouveau_taux, 2)),
           'gift_female_share_percent'
    FROM public.gifts g CROSS JOIN k
    WHERE g.is_active

    -- Niveaux : crédits de la semaine
    UNION ALL
    SELECT 600 + l.level, 'Niveaux (crédits de la semaine)', format('Niveau %s', l.level),
           format('%s crédits = %s $', l.min_weekly_credits, round(l.min_weekly_credits * k.taux, 2)),
           format('%s crédits = %s $', l.min_weekly_credits, round(l.min_weekly_credits * k.nouveau_taux, 2)),
           format('pour le même nombre de minutes qu’aujourd’hui : %s crédits',
                  ceil(l.min_weekly_credits * k.nouvelle_part / NULLIF(k.part_appels, 0)))
    FROM public.female_levels l CROSS JOIN k

    -- Tâches
    UNION ALL
    SELECT 700 + row_number() OVER (ORDER BY ft.sort_order, ft.task_key), 'Tâches',
           ft.task_key || CASE WHEN ft.period = 'day' THEN ' (chaque jour)' ELSE ' (chaque semaine)' END
                       || CASE WHEN ft.is_active THEN '' ELSE ' : désactivée' END,
           format('récompense %s crédits = %s $', ft.reward_credits, round(ft.reward_credits * k.taux, 3)),
           format('récompense %s crédits = %s $', ft.reward_credits, round(ft.reward_credits * k.nouveau_taux, 2)),
           format('même valeur en dollars : %s crédit(s)', GREATEST(1, round(ft.reward_credits * k.taux / k.nouveau_taux)))
             || CASE WHEN ft.task_key = 'weekly_credits' THEN format(' ; objectif : %s crédits de la semaine', ft.target) ELSE '' END
    FROM public.female_tasks ft CROSS JOIN k

    -- Bonus de bienvenue déjà enregistrés
    UNION ALL
    SELECT 800 + CASE b.status WHEN 'pending' THEN 1 WHEN 'blocked' THEN 2 WHEN 'refused' THEN 3 WHEN 'granted' THEN 4 ELSE 5 END,
           'Bonus de bienvenue',
           CASE b.status WHEN 'pending' THEN 'En attente' WHEN 'blocked' THEN 'Bloqués (doublon, l’admin peut encore verser)'
                         WHEN 'refused' THEN 'Refusés (l’admin peut encore verser)' WHEN 'granted' THEN 'Versés'
                         ELSE 'Pas concernées' END,
           format('%s bonus ; %s crédits enregistrés ; %s $', count(*), COALESCE(sum(b.tokens), 0), COALESCE(sum(b.usd_value), 0)),
           CASE WHEN b.status IN ('pending', 'blocked', 'refused')
                THEN format('%s crédits = %s $ (même valeur en dollars)',
                            COALESCE(sum(round(b.usd_value / (SELECT nouveau_taux FROM proposition))), 0), COALESCE(sum(b.usd_value), 0))
                WHEN b.status = 'granted' THEN 'déjà dans les soldes : voir la requête 1'
                ELSE '' END,
           CASE WHEN b.status IN ('pending', 'blocked', 'refused')
                THEN format('sans conversion, un versement donnerait %s crédits = %s $', COALESCE(sum(b.tokens), 0),
                            round(COALESCE(sum(b.tokens), 0) * (SELECT nouveau_taux FROM proposition), 2))
                ELSE '' END
    FROM public.welcome_bonuses b
    GROUP BY b.status

    -- Retraits en attente
    UNION ALL
    SELECT 900, 'Retraits en attente', 'Demandes pas encore payées',
           format('%s demande(s) ; %s crédits ; %s $ à payer', count(*), COALESCE(sum(w.tokens), 0), COALESCE(sum(w.amount), 0)),
           format('payées au même montant : %s $', COALESCE(sum(w.amount), 0)),
           format('refusées sans conversion, elles rendraient %s crédits = %s $ (au lieu de %s $)', COALESCE(sum(w.tokens), 0),
                  round(COALESCE(sum(w.tokens), 0) * (SELECT nouveau_taux FROM proposition), 2), COALESCE(sum(w.amount), 0))
    FROM public.withdrawals w
    WHERE w.status = 'pending'

    -- Parrainage : fractions de crédit pas encore versées
    UNION ALL
    SELECT 950, 'Parrainage', 'Fractions de crédit pas encore versées (moins d’un crédit par filleule)',
           format('%s crédits = %s $', round(COALESCE(sum(r.bonus_accrued - r.bonus_credited), 0), 2),
                  round(COALESCE(sum(r.bonus_accrued - r.bonus_credited), 0) * (SELECT taux FROM n), 4)),
           format('%s $ si on n’y touche pas', round(COALESCE(sum(r.bonus_accrued - r.bonus_credited), 0) * (SELECT nouveau_taux FROM proposition), 4)),
           'négligeable'
    FROM public.referrals r
) t
ORDER BY t.ordre;
