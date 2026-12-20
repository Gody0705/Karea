# Notes pour plus tard

## Niveaux des femmes (base de données en place, pages à faire)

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
- Reste à faire : pages « Niveau » et « Paramètres du chat » (prix, interrupteur des appels vidéo),
  éditeur des niveaux dans Admin › Réglages, retirer le « 25 » de « Tarifs fixés dans le code ».
