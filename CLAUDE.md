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

## Notation des femmes

État (`supabase/sql/notation_femmes.sql`, exécuté en production le 2026-12-20) :

- Après un appel vidéo, l'homme note la femme de 1 à 5 étoiles sur 5 points (Vidéo, Messages, Comportement, Charme,
  Profil) et peut ajouter jusqu'à 3 badges positifs, ou passer. Une note par appel (`call_ratings`), jamais modifiable.
- Le serveur décide si un appel peut être noté (`get_call_rating_form`, `rate_call`) : homme qui a eu l'appel, appel
  terminé, d'au moins `rating_min_call_seconds` (même calcul de durée que les tâches), pas déjà noté.
- Badges dans la table `rating_badges` (noms en 7 langues), modifiables par `admin_save_rating_badge` (motif obligatoire,
  journal) ; jamais supprimés, seulement désactivés.
- Rien n'est montré (ni moyenne, ni badges, ni nombre de notes) avant `rating_min_count` notes. La femme ne voit jamais
  qui a noté : seule l'équipe lit `call_ratings`.
- Fenêtre `CallRatingPrompt` (montée dans `MainAppShell`, écoute `karea:call-ended`), page `/notation` (`get_my_rating`),
  case « Notation » du profil, 3 badges sur le profil public (`get_profile_top_badges`), section « Notation » de la fiche
  admin (`admin_get_user_ratings`), Admin › Réglages « Notation des femmes » et « Badges de notation ».

## Parrainage des femmes

État (`supabase/sql/parrainage_femmes.sql`, exécuté en production le 2026-12-20) :

- Chaque femme vérifiée a un code d'invitation (table `referral_codes`, créé par `get_my_invite` à l'ouverture de la page
  `/inviter`). Son lien : `/installer?code=XXXXXX`, qui garde le code dans le navigateur pour l'inscription.
- Le code n'est lu **qu'une fois**, à la création du profil : déclencheur `trg_referral_attach_on_signup` (femmes seulement)
  qui lit `invite_code` dans les métadonnées du compte. L'inscription par e-mail l'y met (champ facultatif de `/register`,
  vérifié par `check_invite_code`) ; pour Google, l'onboarding l'y met avec `auth.updateUser` juste avant de créer le profil.
  Une seule marraine par personne (`referrals`), jamais soi-même, code d'une femme vérifiée et non bannie.
- Le parrainage compte à la vérification de la filleule (`trg_referral_mark_verified`). Pendant `referral_bonus_days` jours,
  la marraine reçoit `referral_bonus_percent` % des gains de la filleule (mêmes types de transactions que les niveaux), payés
  par Karea : déclencheur `trg_referral_bonus_on_earning` sur `transactions`, qui ne modifie aucune fonction de facturation,
  ne bloque jamais un appel ou un cadeau et ajoute seulement des crédits entiers (fractions gardées dans `referrals`).
  Pas de bonus si la marraine est bannie ou n'est plus vérifiée.
- Bonus enregistrés dans `referral_bonuses`, jamais dans `transactions` : ils ne comptent ni pour les niveaux ni pour les tâches.
- Page `/inviter` (affiche `get_my_invite`), case « Inviter » du profil des femmes (les hommes gardent le simple partage du site),
  Admin › Réglages « Parrainage des femmes », Admin › Finances « Bonus parrainage » (`admin_referral_stats`).

## Parrainage dans l'Admin

État (`supabase/sql/parrainage_admin.sql`, exécuté en production le 2026-12-28 : contrôle tout à true). Le SQL ajoute des fonctions,
sans réécrire de fonction existante ni changer de table. Pourcentage, durée et facturation inchangés.

- Fiche d'une femme, section « Parrainage » (`AdminUserReferral`, lit `admin_get_user_referrals`) : son code, sa marraine (lien vers sa
  fiche, statut, bonus généré, « bonus suspendu » si la marraine est bannie ou plus vérifiée, « rattaché par l'équipe » avec le motif),
  ses filleules (date de vérification, jours restants, crédits) et le total de ses bonus (`referral_bonuses`).
- Admin › Finances « Parrainages » (`AdminReferrals`, `admin_list_referrals`) : marraine, filleule, date, code, statut (en attente de
  vérification, actif, terminé, calculé par le serveur), crédits versés ; recherche par prénom (marraine ou filleule) ou par code
  (3 lettres ou chiffres au moins) ; 50 par page. Téléphone : une carte par parrainage ; ordinateur : tableau.
- « Rattacher un code oublié » : bouton de la fiche seulement si elle n'a pas de marraine et s'est inscrite il y a 7 jours au plus
  (`_referral_admin_attach_window`, seul endroit où les 7 jours sont écrits). Le code est d'abord vérifié (`admin_preview_referral_code`,
  n'écrit rien), puis rattaché (`admin_attach_referral`) : rôle 'admin', motif de 3 caractères au moins (`reasonMinLength` de
  `ConfirmDialog`), journal `referral_attach`. Mêmes règles que l'inscription (`_invite_code_owner` : femme vérifiée et non bannie, pas son
  propre code) et pas la marraine de sa propre marraine (`KAREA_REFERRAL_CYCLE`).
- Jours de bonus : depuis sa VRAIE date de vérification (`_referral_real_verified_at` : selfie validé, ou vérification manuelle du
  journal), pas depuis le rattachement ; rien de rétroactif sur ses gains d'avant. Pas encore vérifiée : les jours partiront de sa
  vérification (déclencheur habituel).
- Lecture et rattachement : rôle 'admin' seulement (`is_admin` ne connaît que ce rôle ; les modérateurs n'ont pas l'Admin).

## Parrainage des hommes

État (`supabase/sql/parrainage_hommes.sql`, exécuté en production le 2026-12-28 : contrôle tout à true). Ré-exécuter ce fichier après
toute nouvelle exécution de `parrainage_admin.sql` (il remplace `_admin_referral_attach_check` et `admin_list_referrals`, gardés par
empreinte md5). Le script de recherche `securite_recherche_abus_soldes_appels.sql` lit `man_referrals` : il tourne après ce fichier.

- Chaque homme a un code (même table `referral_codes`, créé par `get_my_man_invite` à l'ouverture de `/inviter`) et le même lien
  `/installer?code=XXXXXX`. Il invite des hommes et des femmes. Le code n'est lu qu'une fois, à la création du profil
  (`trg_man_referral_attach_on_signup`, métadonnée `invite_code`) : table `man_referrals`, une ligne par personne invitée.
- Un seul parrainage par personne : une femme invitée par un homme n'a pas de marraine (ni à l'inscription, ni par « Rattacher un
  code oublié », `KAREA_HAS_MAN_REFERRER`), et l'inverse ; deux déclencheurs de garde.
- Bonus : `app_config.man_referral_bonus_tokens` (100), une seule fois par personne invitée, sur `token_balance` du parrain, jamais
  dans `transactions`. Filleul : premier achat réel (`token_purchases`, donc SasPay `live`) d'au moins
  `man_referral_min_purchase_tokens` (400) ; un crédit admin ou un paiement de test ne compte pas. Filleule : vérifiée (Face++ ou
  admin), puis contrôle des doublons de visage du bonus de bienvenue (`welcome_bonuses`) : même visage = pas de bonus ; contrôle
  impossible (pas de place de bonus de bienvenue, pas de selfie, pas de seuil Face++, bonus de bienvenue bloqué ou décidé à la main)
  = « À revoir » (`review`), l'admin verse ou refuse (`admin_decide_man_referral`, motif 3 caractères, journal `man_referral_grant` /
  `man_referral_refuse`). Pas de bonus si même appareil (`user_devices`), si l'un des deux est banni, ou si le bonus vaut 0.
  Décision définitive, prise par le serveur (`_man_referral_evaluate`) ; une erreur ne bloque jamais un achat ni une vérification.
- `/inviter` : femmes inchangées (`get_my_invite`), hommes `get_my_man_invite` (code, personnes invitées, tokens reçus, règle avec
  les réglages). Ligne « Inviter » du Profil des hommes → `/inviter`. `/register` : case du code pour tous, vérifiée par
  `check_signup_invite_code` (homme : code d'un homme ; femme : femme vérifiée ou homme). L'onboarding joint le code pour tous.
- Admin : fiche d'un homme, section « Parrainage » (`AdminUserManReferral`, `admin_get_user_man_referrals`) ; fiche d'une femme
  invitée par un homme : « Son parrain » à la place de « Sa marraine », sans « Rattacher ». Finances « Parrainages » : filtre
  Marraines / Parrains, statuts des parrains (en attente, à revoir, bonus versés, pas de bonus), Verser / Refuser. Réglages :
  groupe « Parrainage des hommes ».

## Niveau manuel et badge « Choisie par Karea »

État (`supabase/sql/niveau_manuel_et_choix_karea.sql`, exécuté en production le 2026-12-20) :

- Niveau manuel : table `female_level_overrides` (niveau, date de fin facultative, motif), lue seulement par l'équipe.
  `_refresh_female_level` prend le plus haut entre le niveau de ses gains et le niveau fixé tant qu'il est actif
  (dernier jour inclus, heure de Kinshasa). À la fin, elle revient tout de suite au niveau de ses gains.
  `previous_week_level` reste calculé sur les gains seulement.
- Badge : colonne `profiles.is_karea_pick`, protégée par `trg_protect_profile_karea_pick` (personne d'autre que le
  serveur ne peut la changer). Ce n'est pas une note : `call_ratings` et la moyenne ne sont pas touchés.
- Fonctions admin (rôle 'admin' seulement, motif obligatoire, journal admin) : `admin_get_female_level`,
  `admin_set_female_manual_level`, `admin_set_karea_pick`.
- Fiche admin : section « Niveau et badge » (`AdminUserLevel`) et case « Niveau ». Le badge s'affiche dans la galerie
  (`GalleryProfileCard`) et sur le profil public (`PublicProfileView`).

## Pages légales

- Pages publiques (lisibles sans compte) : `/legal/conditions`, `/legal/confidentialite`, `/legal/securite` et
  `/legal/charte-createurs` (voir « Charte des créatrices »).
  `/legal` est un sommaire ; les anciens liens `/legal#cgu`, `#confidentialite`, `#securite` y sont redirigés.
- Textes : `src/content/legal/<langue>.ts` (7 langues, `fr.ts` fait foi), forme dans `types.ts`, éditeur, e-mail,
  adresses et version dans `constants.ts`. Après une modification : mettre à jour `LEGAL_VERSION` et la date `ui.date`
  de chaque langue. Aucun prix, taux ni pourcentage dans les textes : ils renvoient aux pages de l'appli.
  Valeurs lues dans la base, côté serveur (`legalPage.tsx`) : `{{messageDays}}` (`app_config.message_retention_days`) et
  `{{supportWhatsapp}}` (`app_config.support_whatsapp`, écrit « +1 629 675 4179 » ; repli `ui.supportWhatsappUnknown`).
- Politique de confidentialité : articles 6 (vérification du visage, Face++), 7 (bonus de bienvenue, liste privée Face++)
  et 8 (paiements SasPay) ; numéro du service client à l'article 1. Les conditions de Face++ lui permettent d'utiliser les
  données reçues pour sa recherche interne : c'est écrit, ne pas promettre le contraire. Affichage (`LegalDocumentView`) :
  « Face++ » et le numéro isolés de gauche à droite (sinon « ++Face » en arabe), espaces insécables dans « ».
- Case obligatoire « J'accepte les Conditions d'utilisation et la Charte des créatrices » (`TermsCheckbox`) : sur `/register` (vaut pour Google
  et pour l'e-mail) et au début de l'onboarding pour un compte sans profil qui ne l'a jamais cochée (compte Google créé
  depuis `/login`). L'acceptation est gardée dans les métadonnées du compte : `terms_accepted_at`, `terms_version`,
  `creator_charter_version` (`src/lib/legal/consent.ts`). L'âge (18 ans) est dans les Conditions (article 2) et la date de naissance.
- Liens : bas de la page d'accueil, bas du Profil, page Réglages, écran d'information des femmes.

## Notifications (Web Push)

État (`supabase/sql/notifications_push.sql`, exécuté en production le 2026-12-21) :

- Chaîne : déclencheurs de la base → file `push_outbox` → `net.http_post` (pg_net) vers `app_config.push_dispatch_url`
  (`/api/push/dispatch`) → la route Vercel prend la file avec la clé service (`push_claim_outbox`), envoie avec `web-push`,
  puis `push_complete_outbox` (appareils disparus 404/410 retirés). Rien n'est envoyé depuis le navigateur.
- Types : `call` (appel direct qui sonne, priorité haute, 60 s), `call_missed` (même tag : remplace l'appel), `message`
  (seulement si la personne n'est pas en ligne depuis 45 s, 1 par conversation et par minute), `withdrawal_paid`,
  `level_up` (femmes). Limite acceptée : un appel direct n'est possible que vers une femme en ligne.
- Appareils : `push_subscriptions` (langue de l'appli, 10 appareils au plus) ; réglages par type :
  `notification_preferences` (`get_my_notification_settings`, `set_my_notification_setting`). Textes : espace `push`
  des 7 dictionnaires, choisis côté serveur selon la langue de l'appareil.
- Clés VAPID dans Vercel : `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (jamais dans Git ; absentes de `.env.local`,
  donc « pas encore disponibles » en local). Génération : `npx web-push generate-vapid-keys`.
- Navigateur (`src/lib/push/client.ts`) : la permission n'est demandée que dans le clic sur un bouton (`enablePush`).
  `PushBridge` (dans `MainAppShell`) réenregistre l'appareil à chaque ouverture et ouvre la bonne page quand on touche une
  notification. Fenêtre `NotificationPrompt` une fois par compte et par appareil ; sur iPhone hors appli installée :
  « Installe Karea pour recevoir les appels » avec le geste. Page `/notifications` (Profil et Réglages). Déconnexion :
  l'appareil est retiré du compte.
- `public/sw.js` : aucun cache de pages. Appli ouverte devant la personne (hors Apple) : pas de notification en double,
  l'ancienne du même sujet est retirée. Apple exige d'afficher chaque notification reçue.
- Un appel passe toujours au premier plan : `IncomingCallModal` (z-[1000]) et `VideoCallRoom` (z-[900]) sont rendus
  dans `document.body` (portail), au-dessus de toute fenêtre. Une fenêtre qui s'ouvre toute seule attend tant que
  `useCallOnScreen()` est vrai (comme `NotificationPrompt`).

## Messagerie

État (`supabase/sql/messagerie_filtre_coordonnees.sql` puis `supabase/sql/messagerie_photos_videos.sql`, exécutés en
production le 2026-12-21 ; si on ré-exécute le premier, ré-exécuter le second ensuite, sinon l'ancienne règle « seulement
du texte » revient et refuse les photos et vidéos : c'est arrivé, voir « Sécurité : messages, femmes non vérifiées ») :

- Filtre des coordonnées côté serveur : déclencheur `trg_messages_contact_guard` sur `messages` (numéros, même écrits en
  lettres ou avec des espaces, e-mails, liens, pseudos, noms d'applis seuls). Erreur `KAREA_CONTACT_BLOCKED` : l'appli
  affiche l'explication polie `chat.contactBlocked` et remet le texte dans la saisie. Mots dans `contact_filter_words`.
- Règle restrictive « Messages : les membres écrivent du texte, une photo ou une vidéo » : on écrit seulement en son nom,
  dans sa propre conversation (`_message_members_match`), sans champs de cadeau ni d'appel. Seul `is_read` est modifiable.
- Photos et vidéos : espace privé `message-media`, chemin `<conversation>/<expéditeur>/<uuid>.<ext>`. Seuls les deux
  personnes de la conversation (et l'équipe admin) lisent ; même règle d'envoi que le texte (la femme toujours, l'homme
  après déblocage). Limites dans `app_config` (`message_photo_max_mb`, `message_video_max_mb`, `message_video_max_seconds`
  (3 s minimum), `message_media_daily_limit`, `message_media_storage_max_mb` = total de tous les fichiers de Karea,
  `message_media_enabled`) ; l'appli les lit par `get_message_media_status`. Le déclencheur `_messages_media_guard` vérifie
  le fichier réellement stocké (type, poids) ; la durée de la vidéo est donnée par l'appli (le serveur ne peut pas la lire).
- Appli : bouton 📎 (`MediaComposer`, photo compressée dans le navigateur), bulle `MessageMedia` floutée chez la personne
  qui reçoit jusqu'à « Voir » (souvenir par appareil), bouton « Signaler » dans l'en-tête de la conversation (`ReportDialog`,
  le signalement est rattaché à la conversation par la base). Gratuit comme le texte : aucun token.
- Chat pendant l'appel (`VideoCallRoom`) : rien n'est diffusé avant l'enregistrement par `send_call_message` ; l'autre
  relit le message en base (`chat_message_saved`). Un message refusé n'apparaît jamais chez l'autre.
- Nettoyage : un message effacé met son fichier dans `message_media_trash` ; la base appelle (pg_net)
  `app_config.message_media_cleanup_url` (`/api/messages/media-cleanup`), qui efface avec la clé service. Fichiers jamais
  envoyés en message effacés après `message_media_orphan_hours`. Admin › Signalements montre photos et vidéos
  (`admin_get_report_media`).

## Vérification des selfies (Face++)

État (`supabase/sql/verification_facepp.sql`, exécuté en production le 2026-12-21) :

- Service utilisé : Face++ (`src/lib/faceVerification/facepp.ts`), appelé seulement par le serveur (route
  `/api/verification/auto` → `src/lib/autoVerification.ts`). Clés `FACEPP_API_KEY`, `FACEPP_API_SECRET` dans Vercel
  seulement (jamais dans Git ni dans `.env.local`, donc « clés absentes » en local : la demande reste manuelle).
- Deux appels par selfie : Detect (nombre de visages, genre « Male »/« Female » sans pourcentage), puis Compare (selfie
  et photo de profil, JPEG de moins de 2 Mo). Le serveur transmet la ressemblance et le seuil « 1e-4 » renvoyé par Face++
  pour CETTE comparaison ; la base décide (`finish_auto_verification` avec `p_provider`, `p_match_threshold`) : validée si
  la ressemblance atteint ce seuil (arrondi au centième supérieur), sinon en attente. « Male » ou genre absent : en
  attente. Les réglages `face_match_threshold` et `gender_male_block_threshold` ne servent qu'à Amazon.
- « Trop de requêtes » (CONCURRENCY_LIMIT_EXCEEDED, 429) : nouvel essai après 1, 2 puis 4 s, en 24 s au plus ; ensuite
  `service_error` et décision manuelle. Toute panne laisse la demande « En attente », le détail est dans l'admin.
- Amazon Rekognition est gardé, désactivé (`src/lib/faceVerification/rekognition.ts`) : pour le rebrancher, mettre
  `KAREA_FACE_PROVIDER=rekognition` dans Vercel (avec les clés AWS). Penser alors à remettre Amazon dans la politique de
  confidentialité (ligne « Face++ (Megvii) » des 7 langues) et à mettre à jour `LEGAL_VERSION`.

## Pays à l'inscription

- `/register` : champ « Pays de résidence » au-dessus du bouton Google (vaut pour Google et l'e-mail), panneau
  `CountryFilterSheet` (variante `signup`) : recherche, pays de la connexion en premier, pays principaux, puis tous les
  pays (`ALL_COUNTRY_CODES`). Pays de la connexion : `/api/country` (en-tête Vercel `x-vercel-ip-country`, rien
  d'enregistré ; null en local). Aucun SQL : `profiles.country` est un code libre.
- Pays du nouveau profil (`resolveSignupCountry`, `src/lib/auth/signupCountry.ts`) : métadonnée `country` (e-mail), sinon
  choix gardé dans le navigateur avant Google, sinon pays de la connexion, sinon `CD`.
- Pays sans ligne dans `country_currencies` : boutique en dollars (avec le nom du pays de la personne). Les retraits ne
  dépendent pas du pays du profil (Mobile Money : sa propre liste ; Binance et ePay : partout).

## Session sur iPhone (Safari)

- Safari limite à 7 jours les cookies écrits par la page (`document.cookie`) ; ceux envoyés par le serveur gardent
  400 jours. Le proxy (`src/lib/supabase/middleware.ts`) renvoie donc les mêmes cookies de session `sb-…-auth-token`,
  sans les changer, à l'ouverture d'une page (Sec-Fetch-Dest `document`), et quand l'appli le demande juste après avoir
  écrit la session (`SessionCookieKeeper` dans le layout racine → POST `/api/auth/session-cookie`). Pas de réécriture si la
  session expire dans moins de 5 minutes (`src/lib/auth/sessionCookies.ts`). Next.js retire l'en-tête `rsc` avant le proxy.
- Toute redirection du proxy garde les cookies écrits par Supabase (session renouvelée ou effacée).
- Limite d'Apple : Safari et l'appli installée ont chacun leurs cookies ; aucun code ne les relie.
- Réglages Supabase (Authentication › Sessions), pas dans le code : « une seule session par personne » désactivé,
  durée maximale et délai d'inactivité désactivés ou d'au moins 30 jours.

## Paiements SasPay (achat de tokens)

État (`supabase/sql/paiements_saspay.sql`, exécuté en production le 2026-12-22 ; essai réel réussi le même jour avec
un compte admin, puis ouverture à tous les hommes : version à ré-exécuter, qui retire le réglage provisoire
`saspay_open_to_all`) :

- Page de paiement hébergée par SasPay seulement (Checkout), encaissement seulement (pas de retraits). Frais « déduits »
  (réglage du tableau de bord SasPay, pas du code) : le client paie exactement le prix de la boutique.
- Variables Vercel seulement (jamais dans Git ni `.env.local`) : `SASPAY_API_KEY` (`sk_test_` = test, `sk_live_` = réel ;
  l'adresse de l'API suit le préfixe) et `SASPAY_WEBHOOK_SECRET`. `SASPAY_API_BASE_URL` n'est accepté que vers
  127.0.0.1 ou localhost (faux SasPay des tests).
- « Acheter » → `/api/payments/saspay/checkout` (le navigateur n'envoie que le pack) → `saspay_create_payment` (prix
  calculé par la base depuis `token_packs` et `country_currencies`, hommes seulement) → page SasPay (description avec la
  référence = 8 premiers caractères du paiement) → `saspay_attach_session`.
- Qui peut payer : en réel, tous les hommes (compte actif). En mode test, comptes admin seulement (vérifié par la route
  avec `is_admin` et par la base, `KAREA_PAYMENT_TEST_ADMIN_ONLY`). Clé absente ou refusée par SasPay : la boutique
  affiche « Paiement momentanément indisponible » (`shop.errors.not_available`).
- Tokens crédités seulement par le webhook `/api/payments/saspay/webhook` (public dans le proxy) : signature vérifiée
  (300 s), paiement revérifié chez SasPay (`/payments/{id}/verify/`), paiement retrouvé (le message ne contient ni la page
  ni nos métadonnées), puis `saspay_record_result` : une seule fois, et seulement si devise et montant sont identiques ;
  sinon « à vérifier » (crédit à la main). Réponse 503 = SasPay renverra le message.
- Achats réels crédités dans `token_purchases` (Vue d'ensemble, marge des Finances), jamais les paiements de test.
- Retour dans la boutique : `/recharge?paiement=<id>`, et souvenir sur l'appareil 2 h (`karea_saspay_payment`) ;
  `PaymentStatusCard` suit par `/api/payments/saspay/status`, qui rattache la transaction mais ne crédite jamais.
- Admin : Réglages « SasPay » (`/api/admin/saspay` : mode, qui peut payer, clés présentes, adresse du webhook, réseaux ;
  alerte orange `oldAdminLock` si la base a encore l'ancien verrou, c'est-à-dire si le SQL n'a pas été ré-exécuté),
  Réglages « Paiements SasPay » (`app_config`), Finances « Paiements SasPay » (`admin_list_saspay_payments`).
- Politique de confidentialité : SasPay dans les 7 langues (`LEGAL_VERSION` 2026-12-22).

## Bonus de bienvenue des femmes

État (`supabase/sql/bonus_bienvenue_femmes.sql`, exécuté en production le 2026-12-23) :

- Réglages `app_config` (Admin › Réglages « Bonus de bienvenue des femmes ») : `welcome_bonus_usd` (valeur en dollars,
  jamais montrée aux femmes) et `welcome_bonus_remaining` (places restantes). Crédits = dollars ÷ `withdrawal_rate_usd`,
  calculés par la base. Femmes déjà vérifiées avant le lancement : « pas concernées ».
- À la validation du visage (`trg_welcome_bonus_on_verified`) : place réservée (`pending`) ; même appareil qu'un compte qui
  a le bonus : `blocked`. Crédits sur `earned_tokens`, jamais dans `transactions` (ni niveaux, ni tâches, ni parrainage).
- Contrôle du visage : route `/api/welcome-bonus` (session de la femme, rien d'envoyé par le navigateur) →
  `src/lib/welcomeBonus.ts` (clé service) : `welcome_bonus_begin_check` (appareil revérifié, 5 min entre deux essais), puis
  Face++ (`createFaceppFaceList` dans `facepp.ts`) : Detect, Search dans la liste privée `karea_welcome_bonus` (seuil
  « 1e-5 », plus strict que la vérification car comparé à toute la liste). Visage d'un AUTRE compte au-dessus du seuil :
  bloqué, visage non ajouté. Sinon face/setuserid (compte Karea) puis faceset/create (force_merge=1, crée la liste au
  premier visage), et seulement ensuite `welcome_bonus_finish_check` verse. Panne : reste en attente (`last_error`).
  Réponse de Search sans seuil (2026-12-28, l'ancienne erreur « search : seuil absent » bloquait tout) : pas une panne.
  Seuil « 1e-5 » absent : le plus strict des autres seuils de la même réponse. Liste vide ou aucun visage d'un autre
  compte : aucun doublon, on verse. Visages d'autres comptes et AUCUN seuil : « à revoir par l'admin », rien n'est versé
  ni ajouté, plus de contrôle automatique ; gardé sans SQL dans `last_error` (`admin_review:no_threshold;confidence=…;
  match=…;faces=…`, `src/lib/welcomeBonusReview.ts`) ; Admin › Finances montre la plus forte ressemblance en %, l'admin
  décide avec « Verser » ou « Refuser ».
  Un bonus versé à la main par un admin n'ajoute pas le visage à la liste. Le `face_token` n'est pas gardé chez Karea :
  le visage reste chez Face++ après la suppression du compte (écrit dans la politique de confidentialité).
- Fenêtre `WelcomeBonusPrompt` (dans `MainAppShell`) : lit `get_my_welcome_bonus` ; en attente, appelle la route, à
  l'ouverture de l'appli, à l'événement `karea:verification-approved` (`announceVerificationApproved`, envoyé par
  `requestAutoVerification` et `VerificationApprovedNotice`) et au retour sur l'appli. Crédits seulement, une seule fois
  (`mark_my_welcome_bonus_seen`). Textes : espace `welcome` des 7 dictionnaires. Styles à la fin de `globals.css` :
  écrire `-webkit-backdrop-filter` AVANT `backdrop-filter`, sinon la compilation retire le flou pour Chrome et Android.
- Admin › Finances « Bonus de bienvenue » (`AdminWelcomeBonuses` : `admin_list_welcome_bonuses`, « Verser » / « Refuser »
  par `admin_decide_welcome_bonus`, motif obligatoire). Admin › Retraits : alerte quand le numéro Mobile Money a déjà servi
  à un autre compte qui a le bonus (`admin_welcome_bonus_withdrawal_flags`), l'admin décide.
- Politique de confidentialité (7 langues, `LEGAL_VERSION` 2026-12-23) : liste privée Face++, comparaison visage, appareil
  et numéro de retrait, conservation après suppression du compte.

## Charte des créatrices

État (`supabase/sql/charte_createurs.sql`, exécuté en production le 2026-12-23). **Aucun appel n'est bloqué.**

- La Charte est la **première partie des Conditions d'utilisation** : `/legal/conditions` affiche « Première partie : Charte
  des créatrices » (texte de la clé `charter`, ancre `#charte`), puis « Deuxième partie : Conditions générales » (articles de
  `terms`, ancre `#conditions-generales`) ; titres dans `ui.termsCharterPart` / `ui.termsGeneralPart`. La page à part
  `/legal/charte-createurs` est gardée. Valeurs lues côté serveur (`legalPage.tsx`) pour les deux pages : `{{callShare}}`
  (`female_share_percentage`), `{{hasardShare}}`, `{{giftShare}}`, `{{withdrawalMin}}`. Aucun montant du bonus de bienvenue.
- Inscription : une seule case pour tous, « J'accepte les Conditions d'utilisation et la Charte des créatrices » (`TermsCheckbox`,
  `common.acceptTerms`). Elle écrit aussi `creator_charter_version` dans les métadonnées du compte (`consent.ts`).
- Base : table `creator_charter_acceptances` (version, date, `source` 'signup' ou 'existing', `notice_seen_at`). Déclencheur
  `trg_creator_charter_on_profile` à la création du profil d'une femme ('signup' si la case porte la version, sinon 'existing') ;
  ne bloque jamais l'inscription. Toutes les femmes déjà inscrites sont marquées 'existing' par le SQL (avant le 21 décembre,
  l'inscription disait déjà « vous acceptez nos conditions d'utilisation »).
- Femmes 'existing' : petite fenêtre `CreatorCharterNotice` (dans `MainAppShell`) « Nos règles évoluent : découvrez la Charte des
  créatrices » + « J'ai compris », une seule fois par compte (`get_my_creator_charter` → `notice`,
  `mark_my_creator_charter_notice_seen`). Elle ne bloque rien et s'efface si une autre fenêtre s'ouvre (le bonus de bienvenue
  passe en premier).
- Version : `CREATOR_CHARTER_VERSION` (`constants.ts`) = `_creator_charter_version()` (SQL), date `charter.date` des 7 langues.
  Nouvelle version : changer les trois et ré-exécuter le SQL (les femmes sont marquées pour la nouvelle version et revoient la
  fenêtre d'information).
- L'ancienne version de ce SQL (qui bloquait les appels et modifiait le Hasard) n'a jamais tourné en production ; si elle avait
  tourné, le script actuel la retire et remet `find_random_match` exactement comme avant.
- Admin : case « Charte » de la fiche d'une femme (`admin_get_creator_charter` : acceptée, date, version, « case cochée à
  l'inscription » ou « déjà inscrite »). Liens : sommaire `/legal`, « À lire aussi », sitemap, bas du Profil des femmes, écran
  d'information des femmes.
- Messages d'erreur : appel (Galerie, connexion vidéo) et cadeau n'affichent jamais le message technique du serveur
  (`gallery.callFailed`, `gallery.joinFailed`, `call.connectFailed`, `chat.giftFailed`).

## Mot de passe oublié

État : poussé le 2026-12-24. **Aucun SQL.** Réglages Supabase faits par l'équipe le 2026-12-24 : Site URL, Redirect URL, SMTP Zoho.

- Pages ouvertes sans compte (proxy) : `/mot-de-passe-oublie` (lien « Mot de passe oublié ? » sous le mot de passe de `/login` ;
  l'e-mail déjà tapé est repris par `sessionStorage` `karea_reset_email`) et `/nouveau-mot-de-passe`. Code commun :
  `src/lib/auth/passwordReset.ts`. Textes : espace `password` et `login.forgotPassword` des 7 dictionnaires.
- Envoi : `resetPasswordForEmail` depuis le navigateur, retour vers `/nouveau-mot-de-passe`. Toujours le même message
  (compte inconnu, envoi trop rapproché, quota ou panne d'envoi) ; seule une panne de réseau est montrée. Bouton grisé
  60 s pour la même adresse (`PASSWORD_RESET_RESEND_SECONDS`) ; le vrai blocage est fait par Supabase, côté serveur
  (« Minimum interval between emails being sent », 60 s, réglages SMTP).
- E-mail : modèle `supabase/email-templates/reinitialisation-mot-de-passe.html`, à coller dans Supabase (Reset password).
  Lien `{{ .SiteURL }}/nouveau-mot-de-passe?token_hash={{ .TokenHash }}&type=recovery` : marche sur n'importe quel appareil,
  et n'est utilisé (`verifyOtp`) qu'au moment où la personne enregistre (une messagerie qui ouvre les liens toute seule ne
  peut pas le consommer). Avec le modèle de Supabase par défaut (lien `?code=`), seulement dans le même navigateur.
- Nouveau mot de passe : 8 caractères minimum (`NEW_PASSWORD_MIN_LENGTH` ; l'inscription et Supabase restent à 6), puis
  connectée et renvoyée vers `/discover` (ou `/onboarding` si le profil n'est pas terminé). Lien expiré ou déjà servi :
  message clair et bouton « Renvoyer un lien ». Jamais le texte technique de Supabase (`classifyNewPasswordError`).
- Réglages Supabase (pas dans le code) : SMTP personnalisé obligatoire (sans lui, Supabase n'écrit qu'aux membres de
  l'équipe, 2 e-mails par heure) ; Site URL `https://www.livekarea.app` ; Redirect URLs `/nouveau-mot-de-passe`.

## Minimum de retrait

État (`supabase/sql/retrait_minimum_dollars.sql`, exécuté en production le 2026-12-24 ; l'ancienne demande de 5 $ se refuse dans Admin › Retraits).

- Minimum en dollars : `app_config.withdrawal_min_usd` (20, Admin › Réglages « Minimum pour un retrait », contrôlé par
  `trg_validate_withdrawal_min_config`). Tokens = arrondi au token supérieur de (dollars ÷ `withdrawal_rate_usd`), calculé par
  la base (`_withdrawal_min_tokens`). L'ancienne clé `withdrawal_min_tokens` (1000 tokens, moins que le bonus de bienvenue) est
  supprimée par le SQL, ancienne valeur gardée dans le journal admin.
- Contrôle côté serveur : déclencheur `trg_withdrawal_minimum_guard` (BEFORE INSERT sur `withdrawals`) ; `request_withdrawal`
  n'est pas modifiée. Refus : `KAREA_WITHDRAWAL_BELOW_MIN` (DETAIL = minimum en tokens) et, si la femme a reçu le bonus de
  bienvenue, `KAREA_WITHDRAWAL_NEEDS_REAL_EARNINGS` : vrais gains depuis toujours (`_female_lifetime_real_credits`, mêmes
  transactions que les niveaux : appels directs, Hasard, cadeaux reçus ; ni tâches ni parrainage) + bonus ≥ minimum, avec au
  moins 1 token de vrais gains. Exemple : 5 $ de bonus + 15 $ d'appels.
- Pages : `/retrait` affiche « Retrait possible à partir de 20 $ » et la barre de progression, tout venant de
  `get_my_withdrawal_status` (progression, ce qui manque, règle du bonus) ; `/credits` et la Charte (`{{withdrawalMin}}`, en
  crédits) lisent `get_withdrawal_minimum`. Aucun calcul dans le navigateur.
- Une ancienne demande sous le minimum se refuse dans Admin › Retraits › « Refuser » (motif obligatoire) : les tokens sont rendus
  par `admin_process_withdrawal`, la demande reste dans l'historique « Refusée ».

## Sécurité : soldes et écritures directes

État (`supabase/sql/securite_soldes_et_ecritures_directes.sql`, exécuté en production le 2026-12-24 : contrôle tout à true).
Audit de sécurité du 2026-12-24, failles G1 et G2 ; aucune fonction de facturation n'est modifiée.

- G1 : déclencheur `trg_zz_profile_balances_zero_on_insert` (BEFORE INSERT sur `profiles`) : tout profil créé commence à
  0 token et 0 crédit gagné, même si la demande en contient. Un compte de test se crédite ensuite par Admin › Utilisateurs
  (ou une fonction du serveur), jamais à la création du profil.
- G2 : `call_sessions` et `conversations` sont en lecture seule pour les membres (anon, authenticated) : plus de règle
  d'écriture ni de droit INSERT, UPDATE, DELETE. Tout passe par les fonctions SECURITY DEFINER (`start_direct_call`,
  `accept_direct_call`, `end_direct_call`, `process_call_billing_tick`, `find_random_match`, `get_or_create_conversation`,
  `unlock_conversation`, `send_gift`, `log_call_in_conversation`). Une nouvelle fonction qui écrit dans ces tables doit être
  SECURITY DEFINER : le script refuse de tourner si une fonction INVOKER y écrit.
- Recherche en lecture seule : `supabase/sql/securite_recherche_abus_soldes_appels.sql` (soldes ou crédits plus grands que ce
  qui a été reçu, appels pas créés par le serveur, prix hors grille, facturation plus longue que l'appel, appels jamais
  facturés, conversations détournées). Un cas n'est pas une preuve : c'est un compte ou un appel à regarder.
- Reste à traiter (audit) : G3 en cours (voir « Sécurité : durée des appels comptée par le serveur (G3) »), puis les
  points moyens (colonnes de `profiles` lisibles par tous, routes `/api/push/dispatch` et `/api/messages/media-cleanup`
  sans secret, CAPTCHA, limite des messages, en-têtes de sécurité, dépôt GitHub public).

## Sécurité : messages, femmes non vérifiées et discussions

État (`supabase/sql/securite_messages_femmes_conversations.sql`, exécuté en production le 2026-12-26 : contrôle tout à true,
0 discussion entre personnes du même sexe). Fait suite aux contrôles de la production du 2026-12-26. Aucune facturation,
aucun token, aucun cadeau touché.

- Photos et vidéos : l'ancienne règle restrictive « Messages : les membres écrivent seulement du texte » était revenue
  (premier SQL de la messagerie relancé) et refusait tout média. Le script la retire ; il s'arrête si la règle
  « …du texte, une photo ou une vidéo » est absente.
- Femmes non vérifiées : la règle restrictive « Profils : femmes non vérifiées masquées » et `can_view_unverified_profile`
  avaient disparu de la production. Le script les remet (texte de `verification_femmes_obligatoire.sql`) ; il s'arrête si une
  fonction sans SECURITY DEFINER lit `profiles` (elle ne verrait plus ces femmes). Le déclencheur des cadeaux n'est pas remis :
  `trg_block_unverified_female_earnings` refuse déjà tout gain et annule le cadeau.
- Verrou des appels : `enforce_call_verification` avait perdu SECURITY DEFINER en production (première exécution arrêtée par le
  garde-fou). Le script le remet, avec `search_path = public` et sans droit EXECUTE pour les membres, par ALTER FUNCTION (contenu
  inchangé), seulement si son texte est celui de la migration 20261126120000 (empreinte md5) ; sinon il s'arrête. Une redéfinition
  de cette fonction doit garder SECURITY DEFINER.
- `get_or_create_conversation` : texte de production + connexion obligatoire, pas avec soi-même, un homme et une femme seulement
  (`KAREA_CONVERSATION_INVALID`), nouvelle discussion d'un homme seulement avec une femme vérifiée (`KAREA_PARTNER_NOT_VERIFIED`),
  `search_path` fixé, plus appelable sans compte. Le script s'arrête si la fonction a changé depuis le 2026-12-26 (empreinte md5).
- `unlock_conversation` : seulement `search_path = public`. En production, le déblocage est gratuit (bouton « Simulation »).
- Le contrôle final compte les discussions déjà ouvertes entre deux personnes du même sexe (à regarder s'il y en a).

## Sécurité : durée des appels comptée par le serveur (G3)

État (`supabase/sql/g3_facturation_serveur.sql`, exécuté en production le 2026-12-26 : contrôle tout à true, réglages 45 / 30 / 90).
Construit sur les textes de production des 4 fonctions (empreintes md5). Prix et parts inchangés.
Étapes : SQL (fait), appli (battements, messages de fin, jeton), puis `agora-token`, test sur deux téléphones, et seulement
ensuite l'interrupteur des jetons courts.

- Durée : `process_call_billing_tick` ne lit plus `p_elapsed_seconds` ; le serveur compte depuis `started_at` (décrochage).
  Chaque minute commencée est payée une seule fois, à son début (`_call_bill_due`) : la minute 1 (ou le forfait du Hasard) au
  décrochage par `accept_direct_call`. Plus de « call_pickup » ni de « call_final_reconcile » (`end_direct_call` ne facture plus).
  Index unique `transactions_call_unit_once`. Le Hasard lit ses tarifs dans `app_config` (plus de 3 ni de 15 écrits en dur).
- Battements : l'appli des DEUX personnes appelle `process_call_billing_tick` toutes les 3 s (`VideoCallRoom`). Celui de l'homme
  paie ; celui de la femme est un signe de vie (table privée `call_presence`, jamais diffusée). Exception D3, à retirer par un petit
  SQL quand plus personne n'a l'ancienne appli : tant que l'homme n'a envoyé aucun battement dans l'appel, celui de l'autre facture.
- Fin par le serveur : minute impayable (`insufficient_balance`) ; l'autre sans signe de vie depuis `call_absence_seconds`
  (`partner_absent`, durée arrêtée à son dernier signe de vie, minute suivante non facturée). La recherche Hasard
  (`_call_cleanup_stale`) ne ferme que les appels abandonnés : Hasard qui sonne depuis 15 s, appel direct qui sonne depuis
  `call_token_ringing_seconds`, appel en cours que plus personne ne paie.
- Messages de fin : `CallEndNotice` (dans `MainAppShell`), un seul par appel (`announceCallEnd` ; la raison la plus précise
  l'emporte) : homme « Solde insuffisant : l'appel est terminé. » (`call.endedBalance`), « {prénom} ne répond plus (connexion
  perdue) : l'appel est terminé. » (`call.endedPartnerLost`), sinon « L'appel est terminé. » (`gallery.callEnded`). La femme ne voit
  jamais le solde de l'homme. Rien quand on raccroche soi-même.
- Jeton vidéo : `get_call_token_window(channel)` dit jusqu'à quand il peut durer (refusé si l'appel est terminé). Interrupteur
  `call_short_tokens_enabled` coupé : 1 heure comme avant. Allumé : `call_token_ringing_seconds` pendant la sonnerie, puis fin de la
  dernière minute payée + `call_token_margin_seconds`. L'appli renouvelle le jeton (`renewToken`) quand une minute payée
  (`paid_until` du battement) dépasse la fin de son jeton, et sur `token-privilege-will-expire` ; un jeton qui ne dure pas plus
  longtemps n'est pas appliqué (jamais de boucle) ; jeton expiré : fin propre. Les pages passent `tokenExpiresAt` à `VideoCallRoom`.
- Compte à rebours de l'homme : fin de la minute payée donnée par le serveur (`paid_seconds`), Hasard compris (minutes à 0:30,
  1:30…) ; chronomètre recalé sur `elapsed_seconds`. Plus de tarif de secours écrit en dur dans l'écran d'appel.
- Réglages : Admin › Réglages « Appels : durée et jeton vidéo », contrôlés par `trg_validate_call_timing_config` (absence 15 à 600 s,
  marge 10 à 300 s, sonnerie 30 à 600 s, interrupteur oui/non). N'allumer les jetons courts qu'avec la nouvelle appli et
  `agora-token` en ligne depuis quelques jours : un téléphone resté sur l'ancienne appli ne renouvelle pas son jeton.
- `agora-token` : se déploie par la CLI Supabase, seulement après accord, après avoir téléchargé la version en ligne et montré le diff.

## Vérification manuelle par l'admin

État (`supabase/sql/verification_manuelle_admin.sql`, exécuté en production le 2026-12-26 : contrôle tout à true). Le script
ajoute 3 fonctions sans réécrire de fonction existante ni changer de table. Admin en français seulement (comme tout l'admin).

- Fiche d'une femme, section « Vérification » (`AdminUserVerification`, lit `admin_get_verification_state`) : statut, façon dont
  elle a été vérifiée (Face++, selfie validé par un admin, manuellement), selfie, bonus de bienvenue. Boutons « Vérifier
  manuellement » (`admin_verify_female_manually`) et « Annuler la vérification » (`admin_cancel_female_verification`) : rôle
  'admin' seulement (`_is_full_admin`), motif obligatoire (3 caractères), journal `manual_verification` / `manual_verification_cancel`.
- Vérifier : `profiles.is_verified` passe à vrai avec le verrou `karea.internal_verification` (badge, galerie, appels, gains comme
  Face++). Selfie en attente ou refusé : sa demande passe à « verified », `decision_mode` 'manual', et ce selfie sert au contrôle
  Face++ du bonus. Sans selfie : aucune ligne dans `profile_verifications` (la base exige un selfie par demande).
- Bonus de bienvenue : même déclencheur que d'habitude (`trg_welcome_bonus_on_verified` : place sur les places restantes, doublon
  d'appareil ; numéro contrôlé au retrait). Sans selfie, la liste privée Face++ ne peut pas être vérifiée : le bonus reste en attente
  (`last_error` = 'selfie_missing'), jamais versé tout seul ; alerte « Pas de selfie » sur la fiche et dans Finances › Bonus de
  bienvenue, l'admin décide avec « Verser » ou « Refuser ».
- Annuler : refusé si elle est en appel (`KAREA_IN_CALL`, mêmes règles que `_call_cleanup_stale`), sinon le blocage des gains
  casserait l'appel. Sa demande passe à « rejected » sans motif visible (elle voit « Ta vérification a été refusée. ») ; sans selfie,
  elle voit « Vérifie ton profil ». Le bonus n'est pas touché (un bonus versé n'est jamais repris). Un homme qui a déjà une discussion
  avec elle peut encore lire son profil (règle existante, pour les messages) ; elle n'est plus dans la galerie.
- Règle habituelle gardée : si elle change sa photo de profil après, elle perd la vérification (`reverify_on_avatar_change`).

## Déconnexion

État (`supabase/sql/deconnexion_tous_appareils.sql`, exécuté en production le 2026-12-26 : contrôle tout à true). Le SQL
ajoute seulement `delete_all_my_push_subscriptions()` (retire tous les appareils de la personne connectée).

- Bouton « Se déconnecter » (`SignOutButton`, `src/components/auth/SignOutButton.tsx`) : texte rouge discret tout en bas de la
  page Profil (hommes et femmes, sous les liens légaux) et dans Réglages (à la place de l'ancien gros bouton rose). Il ouvre une
  fenêtre de confirmation avec la case « Se déconnecter de tous les appareils ». Textes : espace `logout` des 7 dictionnaires
  (ajouté à la liste des espaces de `src/app/(main)/layout.tsx`), messages `login.signedOut*` sur `/login?message=…`.
- Ordre (`signOutAndGoOffline`, `src/lib/auth/signOut.ts`) : hors ligne, puis notifications (`forgetPushSubscription` : ligne de
  ce téléphone retirée par `delete_push_subscription`, ou tous les appareils par `delete_all_my_push_subscriptions`, puis vrai
  désabonnement du téléphone), puis fermeture de la session. Pendant la déconnexion, le battement de présence est en pause
  (`isSigningOut`). Une étape qui échoue n'empêche jamais les suivantes : ce téléphone est toujours déconnecté.
- `supabase.auth.signOut()` sans option ferme la session sur TOUS les appareils : toujours passer `scope` ('local' par défaut,
  'global' seulement pour « tous les appareils »). Inscription guidée et compte bloqué : ce téléphone seulement.
- « Tous les appareils » sans réseau : seul ce téléphone est déconnecté, message `login.signedOutPartial`.
- Autres appareils : déconnectés à la prochaine page ouverte (le proxy vérifie la session avec `getUser`) ou au retour sur
  l'appli (`MainAppShell` redemande la session, une fois par minute au plus ; événement SIGNED_OUT → `/login?message=signed_out_elsewhere`),
  au plus tard quand leur clé de session expire (1 heure). Limite : un autre téléphone resté ouvert peut remettre « en ligne »
  jusque-là.
- Bloqué pendant un appel (`useCallOnScreen()` : appel qui sonne ou en cours) : bouton grisé et « Tu es en appel : raccroche avant
  de te déconnecter. », aussi dans la fenêtre si un appel arrive pendant qu'elle est ouverte. Un appel sur un autre téléphone
  n'est pas bloqué par « tous les appareils » : le serveur le termine proprement (G3).

## Installation de l'appli : bandeau et comptage

État (`supabase/sql/installations_app.sql`, exécuté en production le 2026-12-28 : contrôle tout à true). Le SQL ajoute une table
et deux fonctions, sans réécrire de fonction existante.

- Bandeau de la Galerie (`InstallBanner`) : ✕ le cache `INSTALL_BANNER_SNOOZE_DAYS` (3) jours sur cet appareil (date dans
  `karea_install_banner_closed`, `isBannerSnoozed`), puis il revient. Jamais affiché si Karea est installé. Valeur illisible :
  visible ; date dans le futur : 3 jours au plus. La ligne « Installer Karea » du Profil reste toujours là.
- Comptage (`InstallTracker` dans `MainAppShell`, logique dans `src/lib/installTracking.ts`) : une fois par compte et par appareil
  (souvenir `karea_install_counted:<compte>` dans le téléphone + clé unique du serveur), avec l'identifiant `karea_device`.
  - `appinstalled` (Android, ordinateur) : le script du `<head>` (`INSTALL_CAPTURE_SCRIPT`) note `karea_install_pending`, même
    sans compte (accueil, `/installer`) ; envoyé dès qu'un compte est connecté sur cet appareil (Android : Karea installé et
    Chrome partagent ce stockage).
  - `standalone` : Karea ouvert en mode installé (iPhone, et Android installé avant ce comptage).
  - Envoyé seulement quand l'inscription est terminée (`onboardingGate === 'ok'`). Réseau ou profil absent : nouvel essai à la
    prochaine ouverture.
- Base : table `app_installs` (compte, appareil, plateforme `android` / `ios` / `desktop`, source), fermée aux membres, effacée avec
  le compte ; `record_app_install` (membres connectés, 10 appareils au plus par compte, renvoie `recorded`, `already_counted`,
  `device_limit`, `invalid` ou `no_profile`) ; `admin_app_install_stats` (admin seulement, sexe lu dans le profil par le serveur).
- Admin › Vue d'ensemble, section « Installations de Karea » (`AdminInstallStats`, mise à jour avec la vue d'ensemble) : personnes,
  Android / iPhone / Ordinateur avec hommes · femmes, 7 derniers jours, appareils par source.
- Limites : installation sans compte jamais comptée ; désinstallations invisibles ; plateforme indiquée par l'appli ; données du
  téléphone effacées = nouvel identifiant d'appareil.
- À décider : la politique de confidentialité (article 13) présente l'identifiant d'appareil comme servant à la sécurité et aux
  bannissements ; il sert maintenant aussi à cette statistique interne.

## Galerie sans fin

État : 2026-12-28, **aucun SQL**. Côté hommes et côté femmes.

- La liste repart du début, tour après tour, sans fin visible (`InfiniteGalleryGrid`, logique dans `src/lib/galleryFeed.ts`).
  1er tour = ordre habituel de la Galerie (en ligne et libres, occupés, hors ligne ; plus récents d'abord). Tours suivants :
  mêmes groupes de présence au moment où le tour est préparé, chaque groupe mélangé (graine par tour), jamais exactement
  l'ordre du tour précédent quand c'est possible.
- Jamais deux fois le même profil à la suite ni juste en dessous de lui-même : au moins `FEED_MIN_DISTANCE` (3) places entre
  deux apparitions. Boucle seulement à partir de `FEED_LOOP_MIN` (4) profils ; en dessous, chacun une seule fois.
- Filtres inchangés : pays, onglets « Populaire » / « Suivis », femmes non vérifiées masquées (règle de la base) et comptes
  suspendus ou bannis retirés. Un profil retiré disparaît de tous les tours. Changer de pays ou d'onglet recrée la grille
  (clé `onglet:pays`) et remonte en haut.
- Léger sur téléphone : seules les rangées visibles (et 3 au-dessus et en dessous) sont dans la page, une trentaine de cartes
  au plus ; le reste est un espace vide de même hauteur (cartes de taille fixe, `aspect-[5/7]`, `gap-1` : constantes `GAP_PX`
  et `CARD_RATIO` à changer avec elles). Photos chargées seulement pour ces cartes. La liste des profils reste lue en une
  demande (texte) ; limite connue : Supabase en renvoie 1 000 au plus.
- Tout en haut de la page (moins de 80 px), l'ordre suit la présence en direct ; dès qu'on défile, les tours sont figés (les
  pastilles « En ligne » / « Occupé » restent à jour) et un nouveau profil apparaît au tour suivant.
- Bandeau « Populaire / Suivis » et globe des pays toujours visibles pendant qu'on défile (`PinnedGalleryHeader`) : fixé en
  haut de l'écran, `max-w-md` centré, fond plein (sans flou), avec un espace vide de même hauteur (mesurée) dans la page.
  `sticky` ne marche pas dans l'appli : `html` et `body` ont tous les deux `overflow-x: hidden` (`globals.css`), donc `body`
  devient une zone de défilement qui ne défile jamais. Les en-têtes `sticky` des autres pages (Messages, Réglages, Retrait,
  Recharge…) ne collent donc pas non plus ; les corriger tous (`overflow-x: clip` sur `body`) serait une tâche à part.

## Suivre (onglet « Suivis »)

État (`supabase/sql/suivre_hommes_femmes_verifiees.sql` le 2026-12-19, puis `supabase/sql/suivre_femmes_hommes.sql`, exécuté en
production le 2026-12-28 : contrôle tout à true). Table `follows` ; règle RLS restrictive « Suivre : un homme suit une femme
vérifiée » (nom gardé), qui appelle `can_follow_profile` (KAREA-SUIVRE-V2) : un homme suit une femme vérifiée, une femme suit un
homme ; jamais deux personnes du même sexe. Le second SQL ne remplace la fonction que si elle est celle du 2026-12-19 (md5).

- Galerie : onglets « Populaire » et « Suivis » pour les hommes ET les femmes (une femme y voit les hommes qu'elle suit), avec le
  bandeau collé, le globe des pays et la galerie sans fin. Onglet vide : `gallery.emptyFollowing*` (textes `…Woman` pour une femme).
- Profil public (`PublicProfileView`) : bouton « Suivre » pour un homme sur une femme vérifiée (« Suivie ») et pour une femme sur un
  homme (« Suivi », `profileView.followingHim`). Toujours sur le profil, jamais sur les cartes de la Galerie.

## Valeur des crédits des femmes

État (`supabase/sql/bascule_valeur_credits_femmes.sql`, exécuté en production le 2026-12-29 : contrôle tout à true ; recherche avant,
en lecture seule : `recherche_valeur_credits_femmes.sql`). Aucune fonction n'a été créée ni modifiée (facturation comprise).

- Les tokens restent l'argent des hommes (prix des packs et des appels inchangés). Les femmes reçoivent 47,5 % des tokens pour les
  appels directs, le Hasard et les cadeaux (`female_share_percentage`, `hasard_female_share_percentage`, `gift_female_share_percent`) ;
  Karea 52,5 %. Un crédit vaut `withdrawal_rate_usd` = 0,01 $ au retrait : minimum 20 $ = 2 000 crédits, bonus de bienvenue 5 $ =
  500 crédits (calculés par la base). Crédits entiers par minute, arrondis comme avant (25 tokens → 12 crédits).
- Bascule faite une seule fois (refusée si un appel est en cours ou si elle est déjà faite) : soldes « option C » (appels directs et
  Hasard recalculés à 47,5 % et 0,01 $, le reste garde sa valeur en dollars, aucun solde en baisse) ; journal avant / après dans
  `credit_value_conversions` (équipe seulement) et le journal admin. Bonus de bienvenue enregistrés, même versés : 500 crédits (garde la
  règle « 15 $ de vrais gains » au retrait). Tâches : 2, 4, 2, 19 crédits. Seuils des niveaux inchangés. L'historique des transactions
  garde les anciens crédits (vrais gains de la règle du bonus : anciens appels un peu sous-comptés, anciens cadeaux sur-comptés).
- Appli : carte des crédits du profil (`WomanProfileHome`) avec « ≈ X $ » et « 100 crédits = 1 $ » (`me.creditsRate`), même calcul que
  `/credits` (`formatUsdFloor`, `RATE_EXAMPLE_CREDITS` dans `src/lib/currency.ts`, valeur lue par `loadWithdrawalRateUsd` ; illisible :
  seulement les crédits). `/retrait` et ses messages (`src/lib/withdrawals.ts`) disent « crédits ». Admin › Réglages : « Valeur d'un
  crédit au retrait » ($ par crédit) avec un avertissement orange (champ `warning` de `CONFIG_META`). Finances, Vue d'ensemble et la
  fiche admin disent encore « taux de retrait » et « tokens gagnés ».

## Annonces de l'équipe Karea

État (`supabase/sql/annonces.sql`, exécuté en production le 2026-12-30 : contrôle tout à true). Le SQL ajoute deux tables et des
fonctions ; seul objet existant changé : la contrainte `push_outbox_kind_check` (type 'announcement'), gardée par un contrôle de la liste.
Aucune fonction existante modifiée (`_push_enqueue` ne connaît pas les annonces : le SQL ajoute les lignes de la file lui-même).

- Tables `announcements` (public 'female' / 'male' / 'all', texte `body` par langue, français obligatoire, 1000 caractères au plus,
  brouillon / envoyée / retirée, nombres figés à l'envoi) et `announcement_views` (« vu »), fermées aux membres.
- Qui la voit (`_announcement_reaches`, règle unique) : le bon sexe, et un compte créé avant l'envoi (`profiles.created_at <= sent_at`) ;
  l'envoi compte et notifie sans les comptes bannis ou suspendus (`_announcement_audience`).
- Appli : fenêtre `AnnouncementNotice` (dans `MainAppShell`, femmes et hommes) : `get_my_announcement` (la plus ancienne pas encore vue)
  à l'ouverture et au retour sur l'appli (30 s au plus souvent), texte dans la langue de l'appli sinon le français (`pickAnnouncementText`,
  `src/lib/announcements.ts`), signée « L'équipe Karea ». « J'ai compris », Échap ou le fond : `mark_my_announcement_seen` (plus jamais,
  sur aucun appareil). Elle s'ouvre après 1500 ms (la Charte et le bonus de bienvenue passent avant), attend la fin d'un appel ou d'une
  autre fenêtre et s'efface si une autre s'ouvre. Textes : espace `announcement` des 7 dictionnaires.
- Notification : type `announcement` (pas d'interrupteur dans la page Notifications pour l'instant), une par personne qui a un appareil,
  par paquets de 200 lignes (chaque paquet appelle le site une fois), durée 3 jours. Titre `push.announcementTitle`, début du texte dans
  la langue de l'appareil (180 caractères, `announcementPushBody`) ; la toucher ouvre `/profile`, où la fenêtre s'affiche.
- Admin › Annonces (`/admin/announcements`, `AdminAnnouncements`, rôle 'admin' seulement) : liste (« Vue par X sur Y », notifications),
  brouillon avec les 7 langues et l'aperçu (`admin_save_announcement`, pas de motif : rien n'est envoyé), « Envoyer »
  (`admin_send_announcement`, motif de 3 caractères, nombre de personnes et d'appareils dans la confirmation ; plus modifiable ensuite),
  « Retirer » (`admin_withdraw_announcement`, motif : plus de fenêtre pour qui ne l'a pas vue, notifications pas encore parties annulées).
  Journal : `announcement_save`, `announcement_send`, `announcement_withdraw`.
- Première annonce (valeur des crédits, 100 crédits = 1 $, « environ 3 fois plus d'argent par minute d'appel ») ajoutée par le SQL en
  brouillon pour les femmes (id `5a1e2026-1229-4c2e-8d1a-000000000001`), envoyée par l'équipe depuis Admin › Annonces.

## Nouveaux hommes : minute offerte et messages d'accueil

État (`supabase/sql/minute_offerte_hommes.sql` et `supabase/sql/messages_accueil_femmes.sql`, exécutés en production le 2027-01-01 :
contrôles tout à true ; relevé avant, en lecture seule : `releve_minute_offerte.sql`). « Nouvel homme » = compte créé après
`app_config.new_man_offers_since` (date fixée à la première exécution, commune aux deux SQL, plus modifiable).

- Minute offerte : `new_man_free_call_minutes` (1, de 0 à 5, 0 = coupé), une seule fois par compte ET par appareil (`user_devices`,
  enregistré par `AccountGuard` à l'ouverture de l'appli : avant, `get_my_free_call` répond `no_device`), appel direct lancé par l'homme
  seulement (jamais le Hasard). Seules fonctions de facturation modifiées, avec l'accord du propriétaire et un garde md5 :
  `start_direct_call`, `_prepare_direct_call` (l'homme sans tokens peut appeler s'il y a droit) et `_call_bill_due` (minute réservée au
  décrochage dans `free_call_minutes` : la femme reçoit sa part habituelle, ligne habituelle dans `transactions` « (offerte par Karea) »,
  solde de l'homme inchangé ; minute suivante payée comme d'habitude, sinon fin par le serveur). Plafond par femme et par jour
  (`free_call_max_per_woman_per_day`, 10, heure de Kinshasa) : `KAREA_FREE_CALL_WOMAN_LIMIT`, l'appli propose une autre femme.
  Ré-exécuter `minute_offerte_hommes.sql` après toute nouvelle exécution de `g3_facturation_serveur.sql` ou `niveaux_femmes.sql`.
- Appli (`src/lib/newMen.ts`, `useMyFreeCall`) : bandeau `FreeCallBanner` dans la Galerie (✕ = caché pour la session), appel sans tokens
  permis si `get_my_free_call` dit `available` (sinon boutique comme avant) ; pendant l'appel, pastille « Minute offerte par Karea »
  (`get_my_call_free_minutes`) ; fin de la minute sans tokens : message `free_ended` de `CallEndNotice` avec « Recharger ». Textes : espace
  `freeCall` des 7 dictionnaires.
- Messages d'accueil : texte de chaque femme dans `female_welcome_messages` (200 caractères, même filtre des coordonnées que les messages,
  `set_my_welcome_message`, vide = effacé), carte `WelcomeMessageCard` du profil. Envoi décidé par le serveur quand l'appli du nouvel homme
  appelle `receive_my_welcome_messages` (`WelcomeMessagesReceiver` dans `MainAppShell`, rappelé selon la réponse, `welcomeNextCheckMs`) :
  `welcome_msg_max_per_man` (3 au plus, au total), jamais deux fois la même femme (`welcome_message_deliveries`), par vagues
  (`welcome_msg_wave_minutes`) pendant `welcome_msg_new_man_days` jours ; femmes vérifiées, en ligne, qui acceptent les appels vidéo, sans
  discussion avec lui. Vrai message gratuit avec `messages.is_welcome` (seul le serveur le met à vrai) : étiquette « Message d'accueil » dans
  la discussion (`ChatRoom`) et dans la liste (`ConversationRow`). Textes : espace `greeting`.
- Bio et message d'accueil vides : bandeau `ProfileCompletionBanner` en haut du profil d'une femme (bio d'abord : `/profile/edit?edit=bio`
  ouvre la case de la bio ; `/profile?edit=welcome` ouvre la carte). Notification `profile_reminder` au plus tous les
  `profile_reminder_interval_days` (7) jours, tâche pg_cron `karea_profile_reminders` à 17 h 30 heure de Kinshasa, pas d'interrupteur dans la
  page Notifications. `profile_reminder_enabled` reste coupé tant que le site en ligne ne connaît pas ce type (`dispatch.ts`).
- Admin : Réglages « Nouveaux hommes » (`new_man_offers_since` en lecture seule), Finances « Nouveaux hommes » (`AdminNewMen` :
  `admin_free_call_stats`, `admin_welcome_message_stats`), fiche d'une femme « Message d'accueil » (`AdminUserWelcomeMessage`, « Effacer »
  avec motif, `admin_clear_welcome_message`, journal `welcome_message_clear`).

## Sécurité des profils

État : relevé en lecture seule `supabase/sql/releve_securite_profils.sql` puis `supabase/sql/securite_profils_1_fonctions.sql`,
exécutés en production le 2027-01-01 (contrôle tout à true, 24 colonnes). Appli : dans le même commit que cette section. Verrou
`supabase/sql/securite_profils_2_verrou.sql` : à exécuter quelques heures après la mise en ligne de l'appli (un téléphone resté sur
l'ancienne appli ne lirait plus rien) ; retour en arrière : `securite_profils_2_retour_arriere.sql`. Facturation, appels et prix inchangés.

- Un membre ne lit des AUTRES que 20 colonnes (`PUBLIC_PROFILE_COLUMNS`, `src/lib/profile/publicProfile.ts`, même liste que le verrou) :
  jamais `token_balance`, `earned_tokens`, `birthdate` ni `is_available_for_random`. Jamais `select('*')` sur `profiles`, même pour soi
  (refusé après le verrou) ; type `PublicProfile` pour le profil d'une autre personne.
- Son propre profil complet : `get_my_profile()` (`fetchMyProfile`, `readMyProfile`), une ligne au plus, lue comme une liste. Âge d'une
  autre personne : `get_profile_age()` (années révolues, date de Kinshasa, mêmes règles que la lecture du profil, femme non vérifiée
  comprise), affiché sur le profil public (`profile-age`) ; la date de naissance n'est jamais envoyée à un autre membre.
- Temps réel : `profiles` n'est dans aucune publication (rien n'arrive en direct en production ; la Galerie retrie toutes les 30 s).
  Les écouteurs complètent le profil affiché (`mergeProfileUpdate`, `publicOnly` pour les autres) sans effacer ce qu'un message ne
  contient pas ; Supabase Realtime ne diffuse que les colonnes lisibles.
- Verrou : anon n'a plus aucun droit sur `profiles` ; authenticated lit les 20 colonnes, garde l'ajout et la modification de sa ligne
  (règles et déclencheurs inchangés), perd effacer / vider ; les 3 règles en double sont retirées (noms de `schema.sql` gardés). L'Admin
  lit tout par ses fonctions `admin_*` ; les fonctions SECURITY DEFINER et `service_role` ne sont pas touchées. Le verrou s'arrête si une
  fonction sans SECURITY DEFINER lit `profiles`, si une colonne nouvelle n'est pas classée (l'ajouter au SQL et à la liste de l'appli), ou
  si la facturation a changé. Un `GRANT ALL ON public.profiles` (ou sur toutes les tables) enlève le verrou : le relancer.
- `account_status` et `suspended_until` restent visibles pour l'instant (à cacher dans une tâche à part).
