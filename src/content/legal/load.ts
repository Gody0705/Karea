import type { Locale } from '@/lib/i18n/config'
import type { LegalContent } from './types'

/** Chaque langue est chargée seulement quand une page légale est demandée dans cette langue. */
const LOADERS: Record<Locale, () => Promise<LegalContent>> = {
  fr: () => import('./fr').then((m) => m.default),
  en: () => import('./en').then((m) => m.default),
  es: () => import('./es').then((m) => m.default),
  pt: () => import('./pt').then((m) => m.default),
  ar: () => import('./ar').then((m) => m.default),
  sw: () => import('./sw').then((m) => m.default),
  mg: () => import('./mg').then((m) => m.default),
}

export function loadLegalContent(locale: Locale): Promise<LegalContent> {
  return LOADERS[locale]()
}
