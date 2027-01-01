/** Réglages de l'admin : libellés lisibles des clés de app_config et tarifs encore écrits dans le code. */

export type ConfigGroup =
  | 'share'
  | 'hasard'
  | 'calls'
  | 'rates'
  | 'verification'
  | 'moderation'
  | 'rating'
  | 'referral'
  | 'man_referral'
  | 'payment'
  | 'welcome'
  | 'new_men'
  | 'bonus'
  | 'other'

export interface ConfigMeta {
  label: string
  group: ConfigGroup
  unit?: string
  hint?: string
  /** Calculée automatiquement (non modifiable directement) */
  derived?: boolean
  /** Texte à la place de « calculée » pour une valeur non modifiable (ex. « fixée ») */
  readOnlyLabel?: string
  /** Date et heure (affichée lisiblement) */
  datetime?: boolean
  /** Présente dans app_config mais lue par aucun code pour l'instant */
  unused?: boolean
  /** Bornes contrôlées dès la saisie (la base les contrôle aussi) */
  min?: number
  max?: number
  integer?: boolean
  /** Avertissement affiché en orange dans la liste et dans la fenêtre de modification */
  warning?: string
}

export const CONFIG_GROUPS: { key: ConfigGroup; title: string; description?: string }[] = [
  { key: 'share', title: 'Partage des gains et retrait', description: 'Lus par les appels, les cadeaux et la page Retrait des femmes.' },
  { key: 'hasard', title: 'Appels Hasard', description: 'Lus par la facturation des appels Hasard (process_call_billing_tick) : une modification s’applique aux appels suivants.' },
  {
    key: 'calls',
    title: 'Appels : durée et jeton vidéo',
    description: 'Lus par le serveur pendant chaque appel (direct et Hasard) : la durée est comptée par le serveur depuis le décrochage, chaque minute commencée est payée une seule fois. Les prix ne changent pas ici.',
  },
  { key: 'rates', title: 'Anciens tarifs par minute', description: 'Aucun code ne lit ces valeurs : les prix des appels directs viennent du tableau « Niveaux des femmes ».' },
  {
    key: 'verification',
    title: 'Vérification automatique des selfies',
    description: 'Face++ compare le selfie à la photo de profil et valide quand la ressemblance dépasse son seuil « 1e-4 ». Les cas douteux restent dans Vérifications pour une décision manuelle.',
  },
  { key: 'moderation', title: 'Modération' },
  { key: 'rating', title: 'Notation des femmes', description: 'Lus par le serveur à chaque note et à chaque affichage. Les badges se modifient dans le tableau « Badges de notation » plus bas.' },
  {
    key: 'referral',
    title: 'Parrainage des femmes',
    description: 'Lus par le serveur à chaque gain d’une filleule (appels, Hasard, cadeaux reçus) : bonus payé par Karea, à part des transactions (case « Bonus parrainage » des Finances). 0 = aucun bonus.',
  },
  {
    key: 'man_referral',
    title: 'Parrainage des hommes',
    description:
      'Lus par le serveur au moment de décider : premier achat réel d’un filleul, ou vérification et contrôle du visage d’une filleule. Une seule fois par personne invitée, versé sur le solde du parrain, à part des transactions. Suivi et « À revoir » dans Finances › « Parrainages ».',
  },
  {
    key: 'payment',
    title: 'Paiements SasPay',
    description: 'Lus par le serveur à chaque « Acheter » de la boutique (saspay_create_payment). Les prix viennent toujours de token_packs et country_currencies.',
  },
  {
    key: 'welcome',
    title: 'Bonus de bienvenue des femmes',
    description: 'Lus par le serveur à la validation du visage d’une nouvelle femme : place réservée, contrôle du visage par Face++ (liste privée), puis crédits versés. Suivi et décisions dans Finances › « Bonus de bienvenue ».',
  },
  {
    key: 'new_men',
    title: 'Nouveaux hommes : minute offerte et messages d’accueil',
    description:
      'Lus par le serveur : au décrochage d’un appel direct (minute offerte, payée par Karea, la femme est payée normalement) et quand un nouvel homme ouvre l’appli (messages d’accueil). Seuls les comptes créés après la date de mise en ligne sont concernés. Suivi dans Finances › « Nouveaux hommes ».',
  },
  { key: 'bonus', title: 'Bonus quotidien' },
  { key: 'other', title: 'Autres réglages' },
]

export const CONFIG_META: Record<string, ConfigMeta> = {
  female_share_percentage: { label: 'Part des femmes sur les appels', group: 'share', unit: '%', hint: 'La part de la plateforme (le reste) se met à jour toute seule.' },
  platform_share_percentage: { label: 'Part de la plateforme sur les appels', group: 'share', unit: '%', derived: true, hint: '100 − part des femmes.' },
  gift_female_share_percent: { label: 'Part des femmes sur les cadeaux', group: 'share', unit: '%' },
  withdrawal_rate_usd: {
    label: 'Valeur d’un crédit au retrait',
    group: 'share',
    unit: '$ par crédit',
    hint: 'Valeur en dollars d’un crédit gagné par une femme. Lue par les pages Crédits et Retrait, la carte des crédits du profil, la dette envers les femmes, et pour calculer en crédits le minimum de retrait et le bonus de bienvenue.',
    warning:
      'Changer cette valeur change tout de suite la valeur en dollars du solde de chaque femme : ses crédits ne bougent pas, mais ils valent plus ou moins au retrait. Les retraits déjà demandés gardent leur montant en dollars.',
  },
  withdrawal_min_usd: {
    label: 'Minimum pour un retrait',
    group: 'share',
    unit: '$',
    min: 0,
    max: 10000,
    hint: 'Une demande sous ce montant est refusée par le serveur (crédits calculés avec la valeur d’un crédit). Le bonus de bienvenue compte pour l’atteindre, mais pas seul : il faut aussi des gains d’appels ou de cadeaux. 0 = pas de minimum.',
  },
  withdrawal_rate_usd_per_token: { label: 'Ancien taux de retrait', group: 'other', unit: '$ par token', unused: true, hint: 'Ancienne clé, lue par aucun code : le taux utilisé est withdrawal_rate_usd.' },
  hasard_price_per_minute: { label: 'Tarif du Hasard', group: 'hasard', unit: 'tokens/min', hint: 'Débité à chaque minute après les 30 premières secondes.' },
  hasard_intro_price: { label: 'Forfait de départ du Hasard (30 premières secondes)', group: 'hasard', unit: 'tokens', hint: 'C’est aussi le solde minimum pour lancer le Hasard.' },
  hasard_female_share_percentage: { label: 'Part des femmes sur le Hasard', group: 'hasard', unit: '%', hint: 'Comptée dans le contrôle anti-perte.' },
  call_absence_seconds: {
    label: 'Absence avant la fin de l’appel',
    group: 'calls',
    unit: 'secondes',
    min: 15,
    max: 600,
    integer: true,
    hint: 'Si l’une des deux personnes ne donne plus signe de vie pendant ce temps, le serveur termine l’appel sans facturer la minute suivante. Réseaux instables : ne pas descendre trop bas.',
  },
  call_token_margin_seconds: {
    label: 'Marge du jeton vidéo',
    group: 'calls',
    unit: 'secondes',
    min: 10,
    max: 300,
    integer: true,
    hint: 'Avec les jetons courts : le jeton vidéo dure jusqu’à la fin de la dernière minute payée, plus cette marge.',
  },
  call_token_ringing_seconds: {
    label: 'Durée du jeton vidéo pendant la sonnerie',
    group: 'calls',
    unit: 'secondes',
    min: 30,
    max: 600,
    integer: true,
    hint: 'Avec les jetons courts : durée du jeton tant que l’appel sonne. Un appel direct qui sonne plus longtemps est marqué manqué.',
  },
  call_short_tokens_enabled: {
    label: 'Jetons vidéo courts',
    group: 'calls',
    hint: 'Oui : le jeton vidéo s’arrête à la fin de la minute payée (plus la marge), puis il est renouvelé à chaque minute payée. Non : jetons d’une heure, comme avant. Ne mettre Oui qu’une fois la nouvelle appli et la fonction agora-token en ligne depuis quelques jours : un téléphone resté sur l’ancienne appli ne renouvelle pas son jeton, son appel serait coupé.',
  },
  default_call_price_per_minute: { label: 'Tarif de départ', group: 'rates', unit: 'tokens/min', unused: true, hint: 'Remplacé par les niveaux des femmes.' },
  min_call_price_per_minute: { label: 'Tarif minimum', group: 'rates', unit: 'tokens/min', unused: true, hint: 'Remplacé par le prix du niveau 0.' },
  max_call_price_per_minute: { label: 'Tarif maximum', group: 'rates', unit: 'tokens/min', unused: true, hint: 'Remplacé par le prix du niveau le plus haut.' },
  call_price_step: { label: 'Palier entre deux tarifs', group: 'rates', unit: 'tokens/min', unused: true, hint: 'Remplacé par les prix des niveaux.' },
  min_precall_seconds_required: { label: 'Solde minimum avant un appel', group: 'rates', unit: 'secondes', unused: true },
  auto_verification_enabled: { label: 'Vérification automatique activée', group: 'verification', hint: 'Non : tous les selfies attendent une décision manuelle dans Vérifications.' },
  face_match_threshold: { label: 'Seuil de ressemblance', group: 'verification', unit: '%', min: 1, max: 100, hint: 'Amazon Rekognition seulement (désactivé). Avec Face++, le seuil « 1e-4 » est donné par Face++ à chaque comparaison.' },
  gender_male_block_threshold: { label: 'Seuil de détection masculine', group: 'verification', unit: '%', min: 1, max: 100, hint: 'Amazon Rekognition seulement (désactivé). Avec Face++, un visage détecté comme masculin, ou sans genre reconnu, attend votre décision.' },
  auto_verification_max_attempts: { label: 'Tentatives automatiques par 24 heures', group: 'verification', unit: 'tentatives', min: 1, max: 20, integer: true, hint: 'Par femme. Au-delà, la demande passe en vérification manuelle.' },
  report_review_threshold: { label: 'Seuil « À étudier »', group: 'moderation', unit: 'personnes', hint: 'Nombre de personnes différentes qui signalent un membre (signalements rejetés exclus).' },
  message_retention_days: { label: 'Conservation des messages', group: 'moderation', unit: 'jours', hint: 'Les conversations signalées sont gardées jusqu’au traitement.' },
  rating_min_count: {
    label: 'Notes avant d’afficher la note',
    group: 'rating',
    unit: 'notes',
    min: 1,
    integer: true,
    hint: 'En dessous, ni la femme ni son profil public ne montrent la note ou les badges (elle ne peut pas deviner qui a noté).',
  },
  rating_min_call_seconds: { label: 'Durée minimale d’un appel pour noter', group: 'rating', unit: 'secondes', min: 1, integer: true, hint: 'Un appel plus court ne peut pas être noté.' },
  referral_bonus_percent: {
    label: 'Bonus de la marraine',
    group: 'referral',
    unit: '%',
    min: 0,
    max: 100,
    hint: 'Pourcentage des crédits gagnés par la filleule (appels et cadeaux), ajouté en plus aux crédits de sa marraine. Rien n’est retiré à la filleule.',
  },
  referral_bonus_days: {
    label: 'Durée du bonus de parrainage',
    group: 'referral',
    unit: 'jours',
    min: 0,
    max: 36500,
    integer: true,
    hint: 'Compté à partir de la vérification de la filleule. S’applique aussi aux parrainages en cours.',
  },
  man_referral_bonus_tokens: {
    label: 'Bonus du parrain',
    group: 'man_referral',
    unit: 'tokens',
    min: 0,
    max: 100000,
    integer: true,
    hint: 'Ajoutés au solde d’achat du parrain, une seule fois par filleul ou filleule. 0 = aucun bonus (les décisions déjà prises ne changent pas).',
  },
  man_referral_min_purchase_tokens: {
    label: 'Achat minimum du filleul',
    group: 'man_referral',
    unit: 'tokens',
    min: 0,
    max: 1000000,
    integer: true,
    hint: 'Un achat plus petit ne déclenche pas le bonus ; le premier achat réel qui atteint ce nombre de tokens le déclenche. 0 = n’importe quel achat.',
  },
  saspay_checkout_minutes: {
    label: 'Validité d’une page de paiement',
    group: 'payment',
    unit: 'minutes',
    min: 1,
    integer: true,
    hint: 'Ensuite la page SasPay expire et le paiement passe « expiré ». La boutique suit un paiement pendant 2 heures au plus.',
  },
  saspay_max_pending: {
    label: 'Paiements en attente par personne',
    group: 'payment',
    unit: 'paiements',
    min: 1,
    integer: true,
    hint: 'Au-delà, « Acheter » est refusé tant que les paiements précédents ne sont ni payés ni expirés (double-clics, abus).',
  },
  welcome_bonus_usd: {
    label: 'Valeur du bonus de bienvenue',
    group: 'welcome',
    unit: '$',
    min: 0.01,
    max: 1000,
    hint: 'Versée en crédits selon la valeur d’un crédit le jour de la vérification. Les femmes ne voient jamais de dollars, seulement les crédits.',
  },
  welcome_bonus_remaining: {
    label: 'Bonus de bienvenue restants',
    group: 'welcome',
    unit: 'bonus',
    min: 0,
    max: 1000000,
    integer: true,
    hint: 'Diminue de 1 à chaque place réservée ; une place est rendue si le bonus est bloqué ou refusé. 0 = plus de bonus pour les vérifications suivantes.',
  },
  new_man_offers_since: {
    label: 'Date de mise en ligne',
    group: 'new_men',
    derived: true,
    readOnlyLabel: 'fixée',
    datetime: true,
    hint: 'Seuls les hommes inscrits après cette date ont la minute offerte et les messages d’accueil. Fixée une fois pour toutes par le serveur (les hommes déjà inscrits ne sont jamais concernés).',
  },
  new_man_free_call_minutes: {
    label: 'Minute(s) d’appel offerte(s)',
    group: 'new_men',
    unit: 'minutes',
    min: 0,
    max: 5,
    integer: true,
    hint: 'Une seule fois par compte et par appareil, même sans tokens. La femme est payée normalement pour ces minutes : c’est Karea qui paie. 0 = coupé.',
  },
  free_call_max_per_woman_per_day: {
    label: 'Minutes offertes par femme et par jour',
    group: 'new_men',
    unit: 'minutes',
    min: 0,
    max: 100,
    integer: true,
    hint: 'Heure de Kinshasa. Au-delà, l’homme est invité à choisir une autre femme. 0 = plus aucune minute offerte.',
  },
  welcome_msg_enabled: {
    label: 'Messages d’accueil activés',
    group: 'new_men',
    hint: 'Oui : un nouvel homme reçoit le message d’accueil de femmes en ligne qui l’ont écrit. Non : plus aucun message d’accueil envoyé (ceux déjà reçus restent).',
  },
  welcome_msg_max_per_man: {
    label: 'Messages d’accueil par nouvel homme',
    group: 'new_men',
    unit: 'messages',
    min: 0,
    max: 3,
    integer: true,
    hint: 'Au total, jamais deux fois de la même femme. 0 = aucun.',
  },
  welcome_msg_wave_minutes: {
    label: 'Temps entre deux vagues',
    group: 'new_men',
    unit: 'minutes',
    min: 1,
    max: 1440,
    integer: true,
    hint: 'S’il n’y a pas assez de femmes en ligne à son arrivée, il reçoit la suite plus tard, au plus une vague pendant ce temps.',
  },
  welcome_msg_new_man_days: {
    label: 'Durée des messages d’accueil',
    group: 'new_men',
    unit: 'jours',
    min: 1,
    max: 30,
    integer: true,
    hint: 'Comptés depuis son inscription : ensuite, plus aucun message d’accueil pour lui.',
  },
  profile_reminder_enabled: {
    label: 'Rappel « Complète ton profil »',
    group: 'new_men',
    hint: 'Oui : une notification aux femmes vérifiées dont la bio ou le message d’accueil est vide, chaque jour à 17 h 30 (heure de Kinshasa), au plus une fois par période ci-dessous.',
    warning:
      'Ne mettre Oui qu’une fois la nouvelle appli en ligne : l’ancienne version du site ne sait pas envoyer ce type de notification.',
  },
  profile_reminder_interval_days: {
    label: 'Rappel au plus tous les',
    group: 'new_men',
    unit: 'jours',
    min: 7,
    max: 90,
    integer: true,
    hint: 'Par femme, tant que sa bio ou son message d’accueil est vide.',
  },
  message_translation_enabled: {
    label: 'Traduction automatique des messages (DeepL)',
    group: 'other',
    hint: 'Oui : un message reçu dans une autre langue que celle de l’appli est affiché avec sa traduction en dessous. Non : seulement l’original (plus aucun caractère envoyé à DeepL).',
  },
  support_whatsapp: {
    label: 'Numéro WhatsApp du service client',
    group: 'other',
    hint: 'Format international, chiffres seulement (ex. 243812345678). Le bouton « Service client » du profil ouvre WhatsApp vers ce numéro. Vide : il indique que le service arrive bientôt.',
  },
}

export function configMeta(key: string): ConfigMeta {
  if (CONFIG_META[key]) return CONFIG_META[key]
  if (key.startsWith('daily_bonus')) return { label: key, group: 'bonus' }
  return { label: key, group: 'other' }
}

/**
 * Tarifs encore écrits dans le code (pas dans app_config) : affichés en lecture seule.
 * Ils deviendront modifiables lors d'une étape « facturation » à part.
 */
export const HARDCODED_PRICES: { label: string; value: string; where: string }[] = [
  { label: 'Déblocage d’une conversation', value: '500', where: 'Valeur par défaut de la colonne conversations.unlock_price' },
]

/** Lecture d'une saisie numérique (virgule ou point, espaces ignorés) ; NaN si invalide. */
export function parseNumberInput(value: string): number {
  const cleaned = value.replace(/[\s  ]/g, '').replace(',', '.')
  if (cleaned === '' || !/^-?\d*\.?\d+$/.test(cleaned)) return Number.NaN
  return Number(cleaned)
}
