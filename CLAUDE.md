# Notes pour plus tard

## Niveaux des femmes

- Le niveau d'une femme débloque un **tarif maximum**, de 25 jusqu'à 60 tokens/min selon le niveau.
- Elle **choisit elle-même** son tarif parmi les prix des niveaux qu'elle a atteints, et peut le **changer quand elle veut**.
- L'idée : à petit prix, plus de monde l'appelle ; à prix élevé, moins d'appels mais mieux payés.

État (`supabase/sql/niveaux_femmes.sql`, exécuté en production le 2026-12-20) :

- Les 7 niveaux (crédits de la semaine, prix maximum) sont dans la table `female_levels`, modifiable
  par `admin_save_female_level` (motif obligatoire, journal admin). Rien n'est écrit en dur dans le code.
  Les anciennes clés `app_config` (`min_call_price_per_minute`, `max_call_price_per_minute`, `call_price_step`,
  `default_call_price_per_minute`) ne sont lues par aucun code : la table des niveaux les remplace.
- Niveau calculé par le serveur (`_refresh_female_level`) : meilleurs gains entre cette semaine et la semaine
  dernière (du lundi au dimanche, heure de Kinshasa), jamais plus d'un niveau de baisse par semaine.
- Le prix d'un appel direct est fixé par le serveur au début de l'appel (déclencheur `trg_prepare_direct_call`) ;
  `process_call_billing_tick` n'a plus de plancher de 25 écrit en dur. Le Hasard lit toujours ses tarifs
  dans `app_config` (`hasard_*`).
- Pages : `/niveau` (niveau, progression, gains des deux semaines, liste des niveaux) et `/parametres-chat`
  (prix choisi parmi `allowed_prices`, interrupteur des appels vidéo, tableau des prix). Elles affichent seulement
  ce que renvoient `get_my_female_level`, `set_my_call_price` et `set_my_video_calls` : aucun calcul dans le navigateur.
- Admin › Réglages : tableau « Niveaux des femmes » modifiable (motif obligatoire) ; le « 25 » a été retiré
  des « Tarifs fixés dans le code ». Un appel vers une femme qui a coupé ses appels affiche un message clair
  (`KAREA_CALLS_DISABLED`).

## Tâches des femmes

État (`supabase/sql/taches_femmes.sql`, exécuté en production le 2026-12-20) :

- Les 4 tâches (en ligne, appels, réponses, crédits de la semaine), leur objectif et leur récompense sont dans la
  table `female_tasks`, modifiable par `admin_save_female_task` (motif obligatoire, journal admin).
- Progression calculée par le serveur : temps en ligne mesuré par le déclencheur `trg_track_female_online_time`
  (battement de présence, trous de plus de 90 s ignorés), appels d'au moins `min_call_seconds`, réponses
  (message juste après celui de l'homme), crédits de la semaine (même calcul que les niveaux).
- Réclamation (`claim_my_female_task`, `claim_all_my_female_tasks`) : femmes vérifiées seulement, une fois par jour
  ou par semaine. Les bonus vont sur `earned_tokens` et sont enregistrés dans `female_task_claims`, jamais dans
  `transactions` : ils ne comptent ni pour les niveaux ni pour la tâche de la semaine.
- Page `/taches` (affiche `get_my_female_tasks`), case « Tâches » du profil, Admin › Réglages « Tâches des femmes »,
  Admin › Finances « Bonus tâches » (`admin_female_task_stats`).
