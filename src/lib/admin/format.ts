/** Libellés et formats du tableau de bord d'administration (en français). */
import type { AccountStatus, AdminReportAction, ReportReason, ReportStage, VerificationStatus } from '@/types/database'

const numberFormat = new Intl.NumberFormat('fr-FR')
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const formatNumber = (value: number | string | null | undefined) => numberFormat.format(Math.round(Number(value ?? 0)))
export const formatDate = (value: string | null | undefined) => (value ? dateFormat.format(new Date(value)) : '—')
export const formatDateTime = (value: string | null | undefined) => (value ? dateTimeFormat.format(new Date(value)) : '—')
/** Date seule « AAAA-MM-JJ » (jour de Kinshasa renvoyé par le serveur) : affichée sans décalage de fuseau */
export const formatDay = (value: string | null | undefined) => {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null
  return m ? dateFormat.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : formatDate(value)
}

const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const formatTime = (value: string | null | undefined) => (value ? timeFormat.format(new Date(value)) : '—')

// Montants en dollars US (dette, marge, argent disponible)
const usdFormat = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const usdRateFormat = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 })
export const formatUsd = (value: number | string | null | undefined) => (value === null || value === undefined ? '—' : usdFormat.format(Number(value)))
/** Prix ou taux unitaire (ex. 0,0038 $ par token) : garde les décimales utiles. */
export const formatUsdRate = (value: number | string | null | undefined) => (value === null || value === undefined ? '—' : usdRateFormat.format(Number(value)))

export function formatDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(seconds ?? 0)))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  return `${m} min ${String(s).padStart(2, '0')} s`
}

let regionNames: Intl.DisplayNames | null = null
export function countryName(code: string | null | undefined): string {
  if (!code || code === '?') return 'Non renseigné'
  const upper = code.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(upper)) return code
  try {
    regionNames ??= new Intl.DisplayNames(['fr'], { type: 'region' })
    return regionNames.of(upper) ?? upper
  } catch {
    return upper
  }
}

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  nudity: 'Nudité non désirée',
  harassment: 'Insultes ou harcèlement',
  fake_profile: 'Faux profil',
  minor: 'Mineur',
  scam: 'Arnaque',
  other: 'Autre',
}

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Actif',
  suspended: 'Suspendu',
  banned: 'Banni',
}

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  verified: 'Vérifiée',
  pending: 'Vérification en cours',
  rejected: 'Refusée',
  not_submitted: 'Non soumise',
}

export const REPORT_ACTION_LABELS: Record<AdminReportAction, string> = {
  dismiss: 'Rejeté',
  resolve: 'Classé',
  warn: 'Averti',
  suspend: 'Suspendu',
  ban: 'Banni',
}

/** Décision prise sur un signalement traité */
export const REPORT_DECISION_LABELS: Record<AdminReportAction, string> = {
  dismiss: 'Signalement rejeté',
  resolve: 'Classé sans sanction',
  warn: 'Avertissement donné',
  suspend: 'Compte suspendu',
  ban: 'Compte banni',
}

/** Statuts d'un signalement */
export const REPORT_STAGE_LABELS: Record<ReportStage, string> = {
  new: 'Nouveau',
  in_progress: 'En cours',
  resolved: 'Traité',
  dismissed: 'Rejeté',
}

export const LOG_ACTION_LABELS: Record<string, string> = {
  warn_user: 'Avertissement',
  suspend_user: 'Suspension',
  ban_user: 'Bannissement',
  reactivate_user: 'Réactivation',
  delete_user: 'Suppression du compte',
  update_profile: 'Modification du profil',
  set_profile_photo: 'Photo de profil choisie',
  remove_profile_photo: 'Photo de profil retirée',
  remove_photo: 'Photo retirée',
  adjust_credits: 'Ajustement de crédits',
  approve_verification: 'Vérification validée',
  reject_verification: 'Vérification refusée',
  auto_verification: 'Vérification automatique',
  verification_reset: 'Vérification à refaire (photo changée)',
  resolve_report: 'Signalement traité',
  dismiss_report: 'Signalement rejeté',
  take_report: 'Signalement pris en charge',
  auto_warning: 'Avertissement automatique',
  view_report_conversation: 'Conversation signalée consultée',
  purge_messages: 'Anciens messages supprimés',
  set_cash_balance: 'Argent disponible mis à jour',
  update_setting: 'Réglage modifié',
  save_token_pack: 'Pack de tokens modifié',
  save_gift: 'Cadeau modifié',
  save_currency: 'Monnaie modifiée',
  withdrawal_paid: 'Retrait payé',
  withdrawal_rejected: 'Retrait refusé (tokens rendus)',
  update_female_level: 'Niveau des femmes modifié',
  update_female_task: 'Tâche des femmes modifiée',
  save_rating_badge: 'Badge de notation enregistré',
  set_female_manual_level: 'Niveau fixé à la main',
  remove_female_manual_level: 'Niveau manuel retiré',
  add_karea_pick: 'Badge « Choisie par Karea » activé',
  remove_karea_pick: 'Badge « Choisie par Karea » retiré',
  welcome_bonus_grant: 'Bonus de bienvenue versé',
  welcome_bonus_refuse: 'Bonus de bienvenue refusé',
  manual_verification: 'Vérification manuelle',
  manual_verification_cancel: 'Vérification annulée',
  referral_attach: 'Code de parrainage rattaché',
  man_referral_grant: 'Bonus de parrain versé',
  man_referral_refuse: 'Bonus de parrain refusé',
  welcome_message_clear: 'Message d’accueil effacé',
}

/** Parrainage des hommes : pourquoi pas de bonus, ou pourquoi c'est à revoir (raisons écrites par le serveur) */
export const MAN_REFERRAL_REASON_LABELS: Record<string, string> = {
  same_device: 'même appareil que le parrain',
  banned: 'parrain ou personne invitée banni',
  same_face: 'même visage qu’un autre compte (Face++)',
  bonus_off: 'bonus du parrain réglé à 0',
  refused_by_admin: 'refusé par l’équipe',
  no_welcome_check: 'contrôle du visage impossible : aucune place de bonus de bienvenue réservée',
  no_selfie: 'contrôle du visage impossible : pas de selfie',
  no_threshold: 'contrôle du visage impossible : Face++ n’a pas donné de seuil',
  welcome_same_device: 'contrôle du visage pas fait : bonus de bienvenue bloqué (même appareil qu’un autre compte)',
  welcome_decided_by_admin: 'contrôle du visage pas fait : bonus de bienvenue décidé à la main',
}

export const manReferralReasonLabel = (reason: string | null | undefined): string => (reason ? (MAN_REFERRAL_REASON_LABELS[reason] ?? reason) : '')

/** Selfie de vérification d'une femme, tel qu'affiché à l'admin */
export const SELFIE_STATE_LABELS: Record<string, string> = {
  none: 'aucun selfie',
  pending: 'selfie en attente',
  verified: 'selfie validé',
  rejected: 'selfie refusé',
}

/** Statut d'un bonus de bienvenue, tel qu'affiché à l'admin */
export const WELCOME_BONUS_STATUS_LABELS: Record<string, string> = {
  pending: 'en attente',
  granted: 'versé',
  blocked: 'bloqué',
  refused: 'refusé',
  not_eligible: 'pas concernée',
}

/** Noms des tâches des femmes (table female_tasks), tels qu'affichés à l'admin */
export const FEMALE_TASK_LABELS: Record<string, string> = {
  daily_online: 'Être en ligne',
  daily_calls: 'Appels vidéo',
  daily_replies: 'Répondre aux messages',
  weekly_credits: 'Crédits de la semaine',
}

/** Les cinq points de la notation des femmes, tels qu'affichés à l'admin */
export const RATING_CRITERIA_LABELS: Record<'video' | 'messages' | 'behavior' | 'charm' | 'profile', string> = {
  video: 'Vidéo',
  messages: 'Messages',
  behavior: 'Comportement',
  charm: 'Charme',
  profile: 'Profil',
}

/** Résultat d'une analyse automatique de selfie (Face++), tel qu'affiché à l'admin */
export const AUTO_RESULT_LABELS: Record<string, string> = {
  running: 'Analyse en cours',
  verified: 'Validée automatiquement',
  no_face: 'Refusée : aucun visage sur le selfie',
  multiple_faces: 'Refusée : plusieurs visages sur le selfie',
  below_threshold: 'À vérifier : ressemblance insuffisante',
  profile_no_face: 'À vérifier : aucun visage reconnu sur la photo de profil',
  no_profile_photo: 'À vérifier : pas de photo de profil exploitable',
  photo_changed: 'À vérifier : photo de profil changée pendant l’analyse',
  service_error: 'À vérifier : service de reconnaissance indisponible',
  limit_reached: 'À vérifier : limite de tentatives atteinte',
  disabled: 'À vérifier : vérification automatique désactivée',
  profile_photo_changed: 'Photo de profil changée après la validation',
  superseded: 'Décision manuelle prise pendant l’analyse',
  gender_male: 'À vérifier : visage détecté comme masculin',
  gender_uncertain: 'À vérifier : genre incertain',
}

/** Genre estimé sur le selfie (Face++ ; Amazon s'il est rebranché) */
export const DETECTED_GENDER_LABELS: Record<string, string> = {
  Male: 'masculin',
  Female: 'féminin',
}

/** Score de ressemblance (« 87,5 % ») */
export const formatPercent = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`

/** Durées proposées en raccourci ; toute durée de 1 à 365 jours est acceptée par la base. */
export const SUSPENSION_DURATIONS = [
  { days: 1, label: '24 heures' },
  { days: 3, label: '3 jours' },
  { days: 7, label: '7 jours' },
  { days: 14, label: '14 jours' },
  { days: 30, label: '30 jours' },
  { days: 90, label: '90 jours' },
] as const
export const SUSPENSION_MAX_DAYS = 365

/** Libellé d'une durée de suspension (« 1 jour », « 12 jours »). */
export const formatDays = (days: number) => (days === 1 ? '1 jour' : `${days} jours`)

/** Drapeau d'un pays (image) : voir src/lib/utils/country.ts */
export { countryFlagUrl } from '@/lib/utils/country'

/** Pays proposés dans le formulaire de modification (codes ISO) */
export const COUNTRY_CODES = [
  'CI', 'SN', 'CM', 'CD', 'CG', 'GA', 'BJ', 'TG', 'ML', 'GN', 'BF', 'NE', 'TD', 'CF', 'MG', 'RW', 'BI', 'KE', 'TZ', 'UG',
  'NG', 'GH', 'MA', 'DZ', 'TN', 'EG', 'ZA', 'AO', 'MZ', 'HT', 'FR', 'BE', 'CH', 'LU', 'CA', 'US', 'GB', 'DE', 'ES', 'PT',
  'IT', 'BR', 'CO', 'MX', 'AR', 'KR', 'JP', 'CN', 'IN', 'AE', 'SA', 'TR',
]

/** Messages d'erreur des fonctions d'administration. */
export function adminErrorMessage(error: unknown): string {
  const message = String((error as { message?: string })?.message ?? error ?? '')
  // Valeur de réglage refusée : la base explique pourquoi (champ « details » de l'erreur)
  const details = (error as { details?: string | null })?.details
  if (message.includes('KAREA_INVALID_SETTING') && details) return details
  const known: [string, string][] = [
    ['KAREA_ADMIN_ONLY', 'Action réservée aux administrateurs.'],
    ['KAREA_REASON_REQUIRED', 'Un motif est obligatoire pour cette action.'],
    ['KAREA_TARGET_IS_ADMIN', 'Impossible d’agir sur un compte administrateur (ou sur votre propre compte).'],
    ['KAREA_INVALID_DURATION', 'Durée de suspension invalide (1 à 365 jours).'],
    ['KAREA_INVALID_PHONE', 'Numéro de téléphone invalide (6 à 15 chiffres, indicatif compris).'],
    ['KAREA_INVALID_ACTION', 'Action non reconnue.'],
    ['KAREA_LOG_IMMUTABLE', 'Le journal ne peut pas être modifié.'],
    ['KAREA_LOG_RETENTION', 'Le journal est conservé 5 ans : impossible de l’effacer.'],
    ['KAREA_USER_NOT_FOUND', 'Ce compte n’existe plus.'],
    ['KAREA_INVALID_NAME', 'Pseudo invalide (1 à 40 caractères).'],
    ['KAREA_INVALID_COUNTRY', 'Pays invalide.'],
    ['KAREA_INVALID_AMOUNT', 'Montant invalide.'],
    ['KAREA_BALANCE_NEGATIVE', 'Le solde ne peut pas devenir négatif.'],
    ['KAREA_REPORT_ALREADY_HANDLED', 'Ce signalement a déjà été traité.'],
    ['KAREA_REPORT_NOT_FOUND', 'Signalement introuvable.'],
    ['KAREA_NOT_PENDING', 'Cette vérification n’est plus en attente.'],
    ['KAREA_ALREADY_VERIFIED', 'Ce compte est déjà vérifié.'],
    ['KAREA_NOT_VERIFIED', 'Ce compte n’est pas vérifié : rien à annuler.'],
    ['KAREA_IN_CALL', 'Elle est en appel en ce moment : réessayez après la fin de l’appel.'],
    ['KAREA_UNSAFE_PRICING', 'Refusé : avec cette valeur, la plateforme perdrait de l’argent sur chaque token (la femme recevrait plus que ce que paie l’homme).'],
    ['KAREA_SETTING_DERIVED', 'La part de la plateforme se calcule toute seule : modifiez la part des femmes.'],
    ['KAREA_SETTING_NOT_FOUND', 'Ce réglage n’existe plus.'],
    ['KAREA_NO_CHANGE', 'Aucun changement à enregistrer.'],
    ['KAREA_PACK_DUPLICATE', 'Un pack avec ce nombre de tokens existe déjà.'],
    ['KAREA_LAST_ACTIVE_PACK', 'Impossible de désactiver le dernier pack actif.'],
    ['KAREA_INVALID_SETTING', 'Valeur invalide.'],
    ['KAREA_LEVEL_NOT_FOUND', 'Ce niveau n’existe plus.'],
    ['KAREA_WOMEN_ONLY', 'Réservé aux profils de femmes.'],
    ['KAREA_REFERRAL_EXISTS', 'Elle a déjà une marraine : un seul parrainage par personne.'],
    ['KAREA_HAS_MAN_REFERRER', 'Elle a déjà un parrain (un homme l’a invitée) : un seul parrainage par personne.'],
    ['KAREA_MEN_ONLY', 'Réservé aux profils d’hommes.'],
    ['KAREA_MAN_REFERRAL_NOT_FOUND', 'Ce parrainage n’existe plus.'],
    ['KAREA_MAN_REFERRAL_NOT_IN_REVIEW', 'Ce bonus de parrainage n’est plus « à revoir » : il a déjà été versé ou refusé.'],
    ['KAREA_MAN_REFERRAL_BONUS_OFF', 'Le bonus du parrain est réglé à 0 dans les Réglages : rien à verser.'],
    ['KAREA_MAN_REFERRAL_BANNED', 'Impossible de verser : le parrain ou la personne invitée est banni.'],
    ['KAREA_MAN_REFERRAL_SAME_DEVICE', 'Impossible de verser : le parrain et la personne invitée ont utilisé le même appareil.'],
    ['KAREA_MAN_REFERRER_INVALID', 'Le parrain n’est plus un compte d’homme : rien n’a été versé.'],
    ['KAREA_REFERRAL_TOO_LATE', 'Trop tard : le délai pour rattacher un code oublié après l’inscription est dépassé.'],
    ['KAREA_INVITE_CODE_UNKNOWN', 'Ce code n’existe pas. Vérifiez les lettres et les chiffres.'],
    ['KAREA_REFERRAL_SELF', 'C’est son propre code : une femme ne peut pas être sa propre marraine.'],
    ['KAREA_INVITE_CODE_INELIGIBLE', 'Ce code n’est pas valable : la marraine doit être une femme vérifiée et non bannie.'],
    ['KAREA_REFERRAL_CYCLE', 'Impossible : cette marraine est déjà sa filleule.'],
    ['KAREA_VERIFICATION_DATE_UNKNOWN', 'Date de vérification introuvable : impossible de calculer les jours de bonus. Rien n’a été rattaché.'],
    ['KAREA_TASK_NOT_FOUND', 'Cette tâche n’existe plus.'],
    ['KAREA_BADGE_NOT_FOUND', 'Ce badge n’existe plus.'],
    ['KAREA_BADGE_DUPLICATE', 'Un badge porte déjà ce nom en français.'],
    ['KAREA_WITHDRAWAL_NOT_FOUND', 'Cette demande de retrait n’existe plus.'],
    ['KAREA_WITHDRAWAL_ALREADY_PROCESSED', 'Cette demande de retrait a déjà été traitée.'],
    ['KAREA_NOTE_TOO_LONG', 'Message trop long (500 caractères au plus).'],
    ['KAREA_WELCOME_BONUS_NOT_FOUND', 'Ce bonus de bienvenue n’existe plus.'],
    ['KAREA_WELCOME_BONUS_ALREADY_DECIDED', 'Ce bonus de bienvenue a déjà été versé ou refusé.'],
    ['KAREA_WELCOME_BONUS_NOT_VERIFIED', 'Impossible de verser : ce compte n’est plus vérifié, ou il est suspendu ou banni.'],
    ['KAREA_WELCOME_BONUS_NO_PLACE', 'Plus de bonus de bienvenue disponible : augmentez « Bonus de bienvenue restants » dans Réglages.'],
    ['KAREA_WELCOME_BONUS_NOT_SET', 'Montant du bonus impossible à calculer : vérifiez « Valeur du bonus de bienvenue » et le taux de retrait dans Réglages.'],
    ['KAREA_ANNOUNCEMENT_NOT_DRAFT', 'Cette annonce a déjà été envoyée : elle ne peut plus être modifiée ni renvoyée.'],
    ['KAREA_ANNOUNCEMENT_NOT_SENT', 'Cette annonce n’est pas (ou plus) envoyée : rien à retirer.'],
    ['KAREA_ANNOUNCEMENT_TEXT_REQUIRED', 'Le texte en français est obligatoire.'],
    ['KAREA_ANNOUNCEMENT_TOO_LONG', 'Texte trop long : 1000 caractères au plus par langue.'],
    ['KAREA_INVALID_VALUE', 'Valeur invalide.'],
    ['KAREA_NOT_FOUND', 'Élément introuvable : il n’existe plus.'],
    ['PHOTO_NOT_FOUND', 'Cette photo n’existe plus.'],
    ['INVALID_AVATAR_URL', 'Cette photo ne peut pas devenir la photo de profil.'],
    [
      'Could not find the function',
      'Fonction introuvable sur Supabase : exécutez la migration 20261128120000 puis les fichiers supabase/sql/admin_etape1_vue_ensemble.sql, admin_etape2_utilisateurs.sql et admin_etape3_signalements_finances_reglages.sql.',
    ],
  ]
  return known.find(([code]) => message.includes(code))?.[1] ?? (message || 'Une erreur est survenue.')
}
