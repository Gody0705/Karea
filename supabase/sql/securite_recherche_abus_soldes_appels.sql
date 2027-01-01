-- ==============================================================================
-- KAREA - RECHERCHE : LES FAILLES G1 ET G2 ONT-ELLES DÉJÀ SERVI ?
-- Fichier : supabase/sql/securite_recherche_abus_soldes_appels.sql
-- LECTURE SEULE : ce script ne modifie rien (un seul SELECT).
-- À exécuter dans le SQL Editor de Supabase, avant ou après securite_soldes_et_ecritures_directes.sql,
-- mais APRÈS parrainage_hommes.sql (le script lit la table man_referrals) et APRÈS minute_offerte_hommes.sql
-- (il lit la table free_call_minutes).
--
-- Résultat : pour chaque vérification, une ligne « RÉSUMÉ » (nombre de cas), puis au plus 30 cas,
-- les plus gros d'abord. Un cas n'est PAS une preuve : c'est un compte ou un appel à regarder dans
-- l'admin (un crédit donné à la main par SQL, un test, une panne peuvent aussi l'expliquer).
-- Les comptes admin sont marqués « admin ».
--
--  1. G1 tokens : solde actuel + tokens dépensés > tokens reçus (achats SasPay crédités, crédits admin,
--     bonus de parrainage des hommes, minute d'appel offerte par Karea, tout ce qui a été versé au compte).
--     Impossible sans un solde écrit à la création du profil.
--  2. G1 crédits gagnés : crédits actuels + retraits (en attente ou payés) > crédits reçus (part des
--     appels, du Hasard et des cadeaux, tâches, parrainage, bonus de bienvenue, ajouts admin).
--  3. G2 appel direct pas créé par le serveur : un appel direct normal a toujours le canal
--     « karea_<identifiant de l'appel> ».
--  4. G2 prix hors grille : minute d'appel direct facturée moins cher que le plus petit prix des
--     niveaux, ou plus cher que le plus grand.
--  5. G2/G3 facturé plus longtemps que l'appel : plus de minutes facturées que la durée réelle
--     (début → fin) + 2, ou minutes facturées sans heure de début.
--  6. G2 appel d'au moins une minute jamais facturé (faux appel pour la tâche « appels », ou appli
--     modifiée qui n'envoie pas la facturation).
--  7. G2 conversation détournée : l'homme n'est pas un homme, la femme pas une femme, ou des
--     messages écrits par quelqu'un qui n'est plus dans la conversation.
-- ==============================================================================
WITH
checks (n, verification) AS (
    VALUES
        (1, 'G1 : plus de tokens que reçus'),
        (2, 'G1 : plus de crédits gagnés que reçus'),
        (3, 'G2 : appel direct pas créé par le serveur'),
        (4, 'G2 : minute facturée hors de la grille des prix'),
        (5, 'G2/G3 : facturé plus longtemps que l''appel'),
        (6, 'G2 : appel d''au moins 1 minute jamais facturé'),
        (7, 'G2 : conversation détournée')
),
num AS (
    SELECT p.id, p.first_name, p.gender, p.created_at,
           COALESCE(p.token_balance, 0)::NUMERIC AS token_balance,
           COALESCE(p.earned_tokens, 0)::NUMERIC AS earned_tokens,
           EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p.id) AS is_admin
    FROM public.profiles p
),
label AS (
    SELECT id, COALESCE(first_name, '?') || ' · ' || left(id::TEXT, 8)
               || CASE WHEN is_admin THEN ' · admin' ELSE '' END
               || ' · inscrit le ' || to_char(created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY') AS qui
    FROM num
),
-- Tokens reçus et dépensés
bought AS (
    SELECT user_id AS id, SUM(tokens)::NUMERIC AS t
    FROM public.saspay_payments
    WHERE credited_at IS NOT NULL
    GROUP BY user_id
),
tx_in AS (
    SELECT payee_id AS id, SUM(amount)::NUMERIC AS t
    FROM public.transactions
    WHERE payee_id IS NOT NULL AND payer_id IS NOT DISTINCT FROM payee_id   -- crédits admin (admin_credit)
    GROUP BY payee_id
),
-- Bonus de parrainage des hommes (versés sur le solde du parrain, jamais dans transactions)
man_ref AS (
    SELECT referrer_id AS id, SUM(tokens)::NUMERIC AS t FROM public.man_referrals WHERE status = 'rewarded' GROUP BY referrer_id
),
-- Minute d'appel offerte aux nouveaux hommes : la ligne de la minute est dans transactions (payée par
-- Karea), le solde de l'homme n'a pas bougé
free_min AS (
    SELECT f.man_id AS id, SUM(t.amount)::NUMERIC AS t
    FROM public.free_call_minutes f
    JOIN public.transactions t ON t.session_id = f.session_id AND t.type = 'call_minute'
                               AND t.minute_number <= f.minutes AND t.payer_id = f.man_id
    GROUP BY f.man_id
),
tx_out AS (
    SELECT payer_id AS id, SUM(amount)::NUMERIC AS t
    FROM public.transactions
    WHERE payer_id IS NOT NULL AND payer_id IS DISTINCT FROM payee_id
    GROUP BY payer_id
),
-- Crédits gagnés reçus
earned_tx AS (
    SELECT payee_id AS id, SUM(payee_earnings)::NUMERIC AS t
    FROM public.transactions
    WHERE payee_id IS NOT NULL AND payer_id IS DISTINCT FROM payee_id
    GROUP BY payee_id
),
tasks AS (
    SELECT user_id AS id, SUM(reward_credits)::NUMERIC AS t FROM public.female_task_claims GROUP BY user_id
),
referral AS (
    SELECT referrer_id AS id, SUM(credited_tokens)::NUMERIC AS t FROM public.referral_bonuses GROUP BY referrer_id
),
welcome AS (
    SELECT user_id AS id, SUM(tokens)::NUMERIC AS t FROM public.welcome_bonuses WHERE status = 'granted' GROUP BY user_id
),
admin_earnings AS (
    SELECT target_user_id AS id, SUM((details->>'amount')::NUMERIC) AS t
    FROM public.admin_logs
    WHERE action = 'adjust_credits'
      AND details->>'wallet' = 'earnings'
      AND details->>'amount' ~ '^[0-9]+(\.[0-9]+)?$'
    GROUP BY target_user_id
),
withdrawn AS (
    SELECT user_id AS id, SUM(tokens)::NUMERIC AS t FROM public.withdrawals WHERE status IN ('pending', 'paid') GROUP BY user_id
),
-- Appels
price_grid AS (
    SELECT MIN(max_price_per_minute) AS lo, MAX(max_price_per_minute) AS hi FROM public.female_levels
),
billed AS (
    SELECT t.session_id,
           COUNT(*) AS minutes,
           MAX(t.minute_number) AS last_minute,
           MIN(t.amount) AS min_price,
           MAX(t.amount) AS max_price,
           SUM(t.amount) AS total,
           MAX(t.created_at) AS last_billed_at
    FROM public.transactions t
    WHERE t.type = 'call_minute' AND t.session_id IS NOT NULL
    GROUP BY t.session_id
),
findings AS (
    -- 1. G1 tokens
    SELECT 1 AS n, l.qui,
           'solde ' || p.token_balance || ' + dépensé ' || COALESCE(o.t, 0) || ' > reçu '
               || (COALESCE(b.t, 0) + COALESCE(i.t, 0) + COALESCE(mr.t, 0) + COALESCE(fm.t, 0)) || ' (achats ' || COALESCE(b.t, 0)
               || ', admin ' || COALESCE(i.t, 0) || ', parrainage ' || COALESCE(mr.t, 0)
               || ', minute offerte ' || COALESCE(fm.t, 0) || ')' AS detail,
           (p.token_balance + COALESCE(o.t, 0)) - (COALESCE(b.t, 0) + COALESCE(i.t, 0) + COALESCE(mr.t, 0) + COALESCE(fm.t, 0)) AS tri
    FROM num p
    JOIN label l ON l.id = p.id
    LEFT JOIN bought b ON b.id = p.id
    LEFT JOIN tx_in i ON i.id = p.id
    LEFT JOIN man_ref mr ON mr.id = p.id
    LEFT JOIN free_min fm ON fm.id = p.id
    LEFT JOIN tx_out o ON o.id = p.id
    WHERE (p.token_balance + COALESCE(o.t, 0)) > (COALESCE(b.t, 0) + COALESCE(i.t, 0) + COALESCE(mr.t, 0) + COALESCE(fm.t, 0)) + 1

    UNION ALL
    -- 2. G1 crédits gagnés
    SELECT 2, l.qui,
           'crédits ' || p.earned_tokens || ' + retirés ' || COALESCE(w.t, 0) || ' > reçus '
               || (COALESCE(e.t, 0) + COALESCE(tk.t, 0) + COALESCE(r.t, 0) + COALESCE(wb.t, 0) + COALESCE(ae.t, 0))
               || ' (appels/cadeaux ' || COALESCE(e.t, 0) || ', tâches ' || COALESCE(tk.t, 0)
               || ', parrainage ' || COALESCE(r.t, 0) || ', bienvenue ' || COALESCE(wb.t, 0)
               || ', admin ' || COALESCE(ae.t, 0) || ')',
           (p.earned_tokens + COALESCE(w.t, 0))
               - (COALESCE(e.t, 0) + COALESCE(tk.t, 0) + COALESCE(r.t, 0) + COALESCE(wb.t, 0) + COALESCE(ae.t, 0))
    FROM num p
    JOIN label l ON l.id = p.id
    LEFT JOIN earned_tx e ON e.id = p.id
    LEFT JOIN tasks tk ON tk.id = p.id
    LEFT JOIN referral r ON r.id = p.id
    LEFT JOIN welcome wb ON wb.id = p.id
    LEFT JOIN admin_earnings ae ON ae.id = p.id
    LEFT JOIN withdrawn w ON w.id = p.id
    WHERE (p.earned_tokens + COALESCE(w.t, 0))
          > (COALESCE(e.t, 0) + COALESCE(tk.t, 0) + COALESCE(r.t, 0) + COALESCE(wb.t, 0) + COALESCE(ae.t, 0)) + 1

    UNION ALL
    -- 3. G2 appel direct pas créé par le serveur
    SELECT 3,
           'appel ' || left(cs.id::TEXT, 8) || ' · de ' || COALESCE(lc.qui, '?') || ' vers ' || COALESCE(lr.qui, '?'),
           'statut ' || COALESCE(cs.status, '?') || ' · canal ' || COALESCE(cs.channel_name, 'aucun')
               || ' · facturé ' || COALESCE(bl.total, 0) || ' tokens · le '
               || to_char(cs.created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI'),
           COALESCE(bl.total, 0)
    FROM public.call_sessions cs
    LEFT JOIN label lc ON lc.id = cs.caller_id
    LEFT JOIN label lr ON lr.id = cs.receiver_id
    LEFT JOIN billed bl ON bl.session_id = cs.id
    WHERE COALESCE(cs.call_type, 'direct') = 'direct'
      AND cs.channel_name IS DISTINCT FROM ('karea_' || cs.id::TEXT)

    UNION ALL
    -- 4. G2 prix hors grille
    SELECT 4,
           'appel ' || left(cs.id::TEXT, 8) || ' · de ' || COALESCE(lc.qui, '?') || ' vers ' || COALESCE(lr.qui, '?'),
           'prix de la minute ' || bl.min_price || ' à ' || bl.max_price || ' (grille ' || g.lo || ' à ' || g.hi
               || ') · ' || bl.minutes || ' minute(s), ' || bl.total || ' tokens · le '
               || to_char(cs.created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI'),
           bl.total
    FROM billed bl
    JOIN public.call_sessions cs ON cs.id = bl.session_id
    CROSS JOIN price_grid g
    LEFT JOIN label lc ON lc.id = cs.caller_id
    LEFT JOIN label lr ON lr.id = cs.receiver_id
    WHERE g.lo IS NOT NULL AND (bl.min_price < g.lo OR bl.max_price > g.hi)

    UNION ALL
    -- 5. G2/G3 facturé plus longtemps que l'appel
    SELECT 5,
           'appel ' || left(cs.id::TEXT, 8) || ' · de ' || COALESCE(lc.qui, '?') || ' vers ' || COALESCE(lr.qui, '?'),
           bl.last_minute || ' minute(s) facturée(s) · durée réelle '
               || CASE WHEN cs.started_at IS NULL THEN 'inconnue (aucune heure de début)'
                       ELSE floor(extract(epoch FROM (COALESCE(cs.ended_at, bl.last_billed_at) - cs.started_at)) / 60)::TEXT || ' min' END
               || ' · ' || bl.total || ' tokens · le ' || to_char(cs.created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI'),
           bl.total
    FROM billed bl
    JOIN public.call_sessions cs ON cs.id = bl.session_id
    LEFT JOIN label lc ON lc.id = cs.caller_id
    LEFT JOIN label lr ON lr.id = cs.receiver_id
    WHERE cs.started_at IS NULL
       OR bl.last_minute > floor(GREATEST(0, extract(epoch FROM (COALESCE(cs.ended_at, bl.last_billed_at) - cs.started_at))) / 60) + 2

    UNION ALL
    -- 6. G2 appel d'au moins une minute jamais facturé
    SELECT 6,
           'appel ' || left(cs.id::TEXT, 8) || ' · de ' || COALESCE(lc.qui, '?') || ' vers ' || COALESCE(lr.qui, '?'),
           'durée ' || floor(extract(epoch FROM (cs.ended_at - cs.started_at)) / 60) || ' min · aucune facturation · le '
               || to_char(cs.created_at AT TIME ZONE 'Africa/Kinshasa', 'DD/MM/YYYY HH24:MI'),
           extract(epoch FROM (cs.ended_at - cs.started_at))::NUMERIC
    FROM public.call_sessions cs
    LEFT JOIN label lc ON lc.id = cs.caller_id
    LEFT JOIN label lr ON lr.id = cs.receiver_id
    WHERE COALESCE(cs.call_type, 'direct') = 'direct'
      AND cs.started_at IS NOT NULL AND cs.ended_at IS NOT NULL
      AND cs.ended_at - cs.started_at >= INTERVAL '60 seconds'
      AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.session_id = cs.id)

    UNION ALL
    -- 7. G2 conversation détournée
    SELECT 7,
           'conversation ' || left(c.id::TEXT, 8) || ' · homme ' || COALESCE(lm.qui, '?') || ' · femme ' || COALESCE(lw.qui, '?'),
           CASE
               WHEN c.man_id = c.woman_id THEN 'la même personne des deux côtés'
               WHEN m.gender IS DISTINCT FROM 'male' OR w.gender IS DISTINCT FROM 'female' THEN
                   'genres inattendus : ' || COALESCE(m.gender, '?') || ' / ' || COALESCE(w.gender, '?')
               ELSE 'messages écrits par quelqu''un qui n''est plus dans la conversation'
           END,
           NULL::NUMERIC
    FROM public.conversations c
    LEFT JOIN num m ON m.id = c.man_id
    LEFT JOIN num w ON w.id = c.woman_id
    LEFT JOIN label lm ON lm.id = c.man_id
    LEFT JOIN label lw ON lw.id = c.woman_id
    WHERE c.man_id = c.woman_id
       OR (m.id IS NOT NULL AND m.gender IS DISTINCT FROM 'male')
       OR (w.id IS NOT NULL AND w.gender IS DISTINCT FROM 'female')
       OR EXISTS (
           SELECT 1 FROM public.messages ms
           WHERE ms.conversation_id = c.id
             AND (ms.sender_id NOT IN (c.man_id, c.woman_id) OR ms.receiver_id NOT IN (c.man_id, c.woman_id))
       )
),
ranked AS (
    SELECT f.*, row_number() OVER (PARTITION BY f.n ORDER BY f.tri DESC NULLS LAST, f.qui) AS rn
    FROM findings f
)
SELECT r.n, r.verification, r.qui, r.detail
FROM (
    SELECT c.n, c.verification, 'RÉSUMÉ' AS qui,
           CASE WHEN COUNT(f.n) = 0 THEN 'rien trouvé' ELSE COUNT(f.n) || ' cas à regarder' END AS detail,
           0 AS ordre, NULL::NUMERIC AS tri, 0::BIGINT AS rn
    FROM checks c
    LEFT JOIN findings f ON f.n = c.n
    GROUP BY c.n, c.verification

    UNION ALL

    SELECT k.n, c.verification, k.qui, k.detail, 1, k.tri, k.rn
    FROM ranked k
    JOIN checks c ON c.n = k.n
    WHERE k.rn <= 30
) r
ORDER BY r.n, r.ordre, r.rn;
