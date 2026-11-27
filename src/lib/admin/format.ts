/** Libellés et formats du tableau de bord d'administration (en français). */
import type { AccountStatus, AdminReportAction, ReportReason, VerificationStatus } from '@/types/database'

const numberFormat = new Intl.NumberFormat('fr-FR')
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const formatNumber = (value: number | string | null | undefined) => numberFormat.format(Math.round(Number(value ?? 0)))
export const formatDate = (value: string | null | undefined) => (value ? dateFormat.format(new Date(value)) : '—')
export const formatDateTime = (value: string | null | undefined) => (value ? dateTimeFormat.format(new Date(value)) : '—')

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
  nudity: 'Nudité ou contenu sexuel',
  harassment: 'Harcèlement ou insultes',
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
  pending: 'En attente',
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
  resolve_report: 'Signalement traité',
  dismiss_report: 'Signalement rejeté',
}

export const SUSPENSION_DURATIONS = [
  { days: 1, label: '24 heures' },
  { days: 7, label: '7 jours' },
  { days: 30, label: '30 jours' },
] as const

/** Pays proposés dans le formulaire de modification (codes ISO) */
export const COUNTRY_CODES = [
  'CI', 'SN', 'CM', 'CD', 'CG', 'GA', 'BJ', 'TG', 'ML', 'GN', 'BF', 'NE', 'TD', 'CF', 'MG', 'RW', 'BI', 'KE', 'TZ', 'UG',
  'NG', 'GH', 'MA', 'DZ', 'TN', 'EG', 'ZA', 'AO', 'MZ', 'HT', 'FR', 'BE', 'CH', 'LU', 'CA', 'US', 'GB', 'DE', 'ES', 'PT',
  'IT', 'BR', 'CO', 'MX', 'AR', 'KR', 'JP', 'CN', 'IN', 'AE', 'SA', 'TR',
]

/** Messages d'erreur des fonctions d'administration. */
export function adminErrorMessage(error: unknown): string {
  const message = String((error as { message?: string })?.message ?? error ?? '')
  const known: [string, string][] = [
    ['KAREA_ADMIN_ONLY', 'Action réservée aux administrateurs.'],
    ['KAREA_REASON_REQUIRED', 'Un motif est obligatoire pour cette action.'],
    ['KAREA_TARGET_IS_ADMIN', 'Impossible d’agir sur un compte administrateur (ou sur votre propre compte).'],
    ['KAREA_INVALID_DURATION', 'Durée de suspension invalide.'],
    ['KAREA_USER_NOT_FOUND', 'Ce compte n’existe plus.'],
    ['KAREA_INVALID_NAME', 'Pseudo invalide (1 à 40 caractères).'],
    ['KAREA_INVALID_COUNTRY', 'Pays invalide.'],
    ['KAREA_INVALID_AMOUNT', 'Montant invalide.'],
    ['KAREA_BALANCE_NEGATIVE', 'Le solde ne peut pas devenir négatif.'],
    ['KAREA_REPORT_ALREADY_HANDLED', 'Ce signalement a déjà été traité.'],
    ['KAREA_REPORT_NOT_FOUND', 'Signalement introuvable.'],
    ['KAREA_NOT_PENDING', 'Cette vérification n’est plus en attente.'],
    ['PHOTO_NOT_FOUND', 'Cette photo n’existe plus.'],
    ['INVALID_AVATAR_URL', 'Cette photo ne peut pas devenir la photo de profil.'],
    ['Could not find the function', 'Le tableau de bord n’est pas encore installé : appliquez la migration 20261128120000 sur Supabase.'],
  ]
  return known.find(([code]) => message.includes(code))?.[1] ?? (message || 'Une erreur est survenue.')
}
