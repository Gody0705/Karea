import { francAll } from 'franc'
import type { Locale } from '@/lib/i18n/config'

/**
 * Détection de langue gratuite, faite sur le serveur (bibliothèque franc), pour ne pas payer DeepL
 * quand un message est déjà dans la langue du destinataire.
 *
 * Elle se trompe souvent sur les messages courts : on ne la croit que si elle est nettement sûre
 * (la 2e langue possible est loin derrière). Sur nos essais, ce réglage n'a jamais caché une
 * traduction utile. Dans le doute, la décision revient à DeepL.
 */

/** Codes franc (ISO 639-3) des langues de l'appli */
const FRANC_TO_LOCALE: Record<string, Locale> = {
  fra: 'fr',
  eng: 'en',
  spa: 'es',
  por: 'pt',
  arb: 'ar',
  swh: 'sw',
  plt: 'mg',
}

/** Écart minimum avec la 2e langue possible (score de 0 à 1) pour croire la détection */
const SECOND_CHOICE_MAX = 0.85
const MIN_LENGTH = 10

/** Vrai s'il y a au moins une lettre (sinon : émojis, chiffres… rien à traduire). */
export function hasLetters(text: string): boolean {
  return /\p{L}/u.test(text.replace(/https?:\/\/\S+/gi, ''))
}

export interface LanguageGuess {
  /** La détection est nettement sûre */
  confident: boolean
  /** Langue de l'appli reconnue (null : autre langue ou inconnue) */
  locale: Locale | null
  /** En comparant seulement les langues de l'appli : la plus probable (null : message trop court) */
  bestAppLocale: Locale | null
}

export function guessLanguage(text: string): LanguageGuess {
  const clean = text.replace(/https?:\/\/\S+/gi, ' ').replace(/\S+@\S+/g, ' ')
  const [first, second] = francAll(clean, { minLength: MIN_LENGTH })
  if (!first || first[0] === 'und') return { confident: false, locale: null, bestAppLocale: null }
  const [best] = francAll(clean, { minLength: MIN_LENGTH, only: Object.keys(FRANC_TO_LOCALE) })
  return {
    confident: (second?.[1] ?? 0) < SECOND_CHOICE_MAX,
    locale: FRANC_TO_LOCALE[first[0]] ?? null,
    bestAppLocale: best ? (FRANC_TO_LOCALE[best[0]] ?? null) : null,
  }
}
