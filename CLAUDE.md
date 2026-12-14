# Notes pour plus tard

## Niveaux des femmes (pas encore codé)

- Le niveau d'une femme débloque un **tarif maximum**, de 25 jusqu'à 60 tokens/min selon le niveau.
- Elle **choisit elle-même** son tarif entre 25 et ce maximum, et peut le **changer quand elle veut**.
- L'idée : à petit prix, plus de monde l'appelle ; à prix élevé, moins d'appels mais mieux payés.

À prévoir le jour où on le code :

- Les bornes ne doivent pas être écrites en dur : les lire dans `app_config`
  (`min_call_price_per_minute`, `max_call_price_per_minute`, `call_price_step`, `default_call_price_per_minute`).
  Ces clés existent déjà et sont modifiables dans Admin › Réglages, mais aucun code ne les lit encore.
- Les règles de passage d'un niveau à l'autre restent à définir.
- La facturation des appels directs a aujourd'hui un plancher de 25 tokens/min écrit dans le code
  (`process_call_billing_tick` en production, voir Admin › Réglages › « Tarifs fixés dans le code ») :
  à reprendre dans l'étape « facturation ». Le Hasard, lui, lit déjà ses tarifs dans `app_config` (`hasard_*`).
