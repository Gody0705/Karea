/**
 * Langues actives de Karea.
 * Pour ajouter une langue : créer dictionaries/<code>.json (même structure que en.json),
 * ajouter une ligne ci-dessous, puis son chargeur dans server.ts (TypeScript le signale).
 */
export const LOCALES = {
  en: { name: 'English', dir: 'ltr', ogLocale: 'en_US' },
  fr: { name: 'Français', dir: 'ltr', ogLocale: 'fr_FR' },
  es: { name: 'Español', dir: 'ltr', ogLocale: 'es_ES' },
  pt: { name: 'Português', dir: 'ltr', ogLocale: 'pt_PT' },
  ar: { name: 'العربية', dir: 'rtl', ogLocale: 'ar_AR' },
  sw: { name: 'Kiswahili', dir: 'ltr', ogLocale: 'sw_KE' },
  mg: { name: 'Malagasy', dir: 'ltr', ogLocale: 'mg_MG' },
} as const satisfies Record<string, { name: string; dir: 'ltr' | 'rtl'; ogLocale: string }>

export type Locale = keyof typeof LOCALES
export type Direction = 'ltr' | 'rtl'

export const ACTIVE_LOCALES = Object.keys(LOCALES) as Locale[]
export const DEFAULT_LOCALE: Locale = 'en'
export const LOCALE_COOKIE = 'karea_locale'

export function isLocale(value: string | null | undefined): value is Locale {
  return !!value && Object.prototype.hasOwnProperty.call(LOCALES, value)
}

export function getDirection(locale: Locale): Direction {
  return LOCALES[locale].dir
}
