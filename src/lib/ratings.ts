import type { MessageKey } from '@/lib/i18n/translate'
import type { RatingBadgeLabels, RatingCriterion } from '@/types/database'

/**
 * Notation des femmes : tout est vérifié et calculé par le serveur (supabase/sql/notation_femmes.sql).
 * Le navigateur affiche la fenêtre (get_call_rating_form), envoie la note (rate_call) et affiche les
 * moyennes renvoyées (get_my_rating, get_profile_top_badges, admin_get_user_ratings).
 */

/** Les cinq points notés, dans l'ordre d'affichage. */
export const RATING_CRITERIA: { key: RatingCriterion; label: MessageKey }[] = [
  { key: 'video', label: 'rating.criterionVideo' },
  { key: 'messages', label: 'rating.criterionMessages' },
  { key: 'behavior', label: 'rating.criterionBehavior' },
  { key: 'charm', label: 'rating.criterionCharm' },
  { key: 'profile', label: 'rating.criterionProfile' },
]

/** Nom d'un badge dans la langue de l'application (le français s'il manque). */
export function badgeLabel(labels: RatingBadgeLabels | null | undefined, locale: string): string {
  if (!labels) return ''
  const value = (labels as Record<string, string | undefined>)[locale]
  return value?.trim() ? value : labels.fr
}

/** Moyenne affichée avec une décimale (« 4,3 »). */
export function formatAverage(value: number | null | undefined, locale: string): string {
  if (value === null || value === undefined) return '–'
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
}

/** Message à afficher pour une erreur renvoyée par les fonctions de notation. */
export function ratingErrorKey(error: unknown): MessageKey {
  const message = String((error as { message?: string } | null)?.message ?? error ?? '')
  if (message.includes('KAREA_ALREADY_RATED')) return 'rating.errorAlreadyRated'
  if (message.includes('KAREA_CALL_TOO_SHORT')) return 'rating.errorTooShort'
  if (message.includes('KAREA_CALL_NOT_ENDED')) return 'rating.errorNotEnded'
  if (message.includes('KAREA_INVALID_SCORE')) return 'rating.errorScore'
  if (message.includes('KAREA_TOO_MANY_BADGES')) return 'rating.errorTooManyBadges'
  if (message.includes('KAREA_INVALID_BADGE')) return 'rating.errorBadge'
  if (message.includes('KAREA_WOMEN_ONLY')) return 'rating.errorWomenOnly'
  if (message.includes('KAREA_AUTH_REQUIRED')) return 'rating.errorAuth'
  return 'rating.errorGeneric'
}
