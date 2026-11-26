import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { DEFAULT_LOCALE, LOCALE_COOKIE, getDirection, isLocale, type Locale } from './config'
import { createTranslator, type Messages } from './translate'

const dictionaries: Record<Locale, () => Promise<Messages>> = {
  en: () => import('./dictionaries/en.json').then((m) => m.default),
  fr: () => import('./dictionaries/fr.json').then((m) => m.default),
  es: () => import('./dictionaries/es.json').then((m) => m.default),
  pt: () => import('./dictionaries/pt.json').then((m) => m.default),
  ar: () => import('./dictionaries/ar.json').then((m) => m.default),
  sw: () => import('./dictionaries/sw.json').then((m) => m.default),
  mg: () => import('./dictionaries/mg.json').then((m) => m.default),
}

/** Première langue active trouvée dans l'en-tête Accept-Language du navigateur (ex. « pt-BR » → « pt »). */
function matchAcceptLanguage(header: string | null): Locale | null {
  if (!header) return null
  const ranked = header
    .split(',')
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { base: tag.toLowerCase().split('-')[0], weight: q ? Number(q.slice(2)) : 1, index }
    })
    .filter((entry) => entry.base && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)

  const match = ranked.find((entry) => isLocale(entry.base))
  return match ? (match.base as Locale) : null
}

/** Langue choisie par l'utilisateur (cookie), sinon langue du navigateur, sinon anglais. */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value
  if (isLocale(chosen)) return chosen
  return matchAcceptLanguage((await headers()).get('accept-language')) ?? DEFAULT_LOCALE
})

export const getMessages = cache(async (locale: Locale): Promise<Messages> => dictionaries[locale]())

export async function getServerI18n() {
  const locale = await getLocale()
  const messages = await getMessages(locale)
  return { locale, dir: getDirection(locale), messages, t: createTranslator(messages) }
}
