import type { MessageKey } from '@/lib/i18n/translate'

/**
 * Niveaux des femmes : tout est calculé par le serveur (supabase/sql/niveaux_femmes.sql).
 * Le navigateur ne fait qu'afficher le résultat de get_my_female_level et envoyer les choix
 * (set_my_call_price, set_my_video_calls).
 */

/** Message à afficher pour une erreur renvoyée par les fonctions des niveaux. */
export function femaleLevelErrorKey(error: unknown): MessageKey {
  const message = String((error as { message?: string } | null)?.message ?? error ?? '')
  if (message.includes('KAREA_PRICE_NOT_ALLOWED')) return 'level.errorPriceNotAllowed'
  if (message.includes('KAREA_WOMEN_ONLY')) return 'level.errorWomenOnly'
  if (message.includes('KAREA_AUTH_REQUIRED')) return 'level.errorAuth'
  return 'level.errorGeneric'
}

/** Vrai si un appel direct a été refusé parce que la femme a coupé ses appels vidéo. */
export function isCallsDisabledError(message: string | null | undefined): boolean {
  return Boolean(message && message.includes('KAREA_CALLS_DISABLED'))
}

/** « lun. 14 – dim. 20 déc. » pour une semaine du lundi au dimanche (dates AAAA-MM-JJ). */
export function formatWeekRange(start: string, end: string, locale: string): string {
  // Midi UTC : la date affichée reste la bonne quel que soit le fuseau du téléphone
  const toDate = (d: string) => new Date(`${d}T12:00:00Z`)
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  try {
    return format.formatRange(toDate(start), toDate(end))
  } catch {
    return `${format.format(toDate(start))} – ${format.format(toDate(end))}`
  }
}

/** Date AAAA-MM-JJ décalée d'un nombre de jours (ex. semaine dernière = -7). */
export function shiftIsoDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
