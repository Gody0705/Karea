import type { Locale } from '@/lib/i18n/config'

/**
 * Appel à DeepL : UNIQUEMENT côté serveur.
 * La clé DEEPL_API_KEY n'a pas de préfixe NEXT_PUBLIC_ : elle n'est jamais envoyée au navigateur.
 * Une clé du plan gratuit se termine par « :fx » et passe par l'adresse api-free.deepl.com.
 */

/** Code DeepL de la langue d'arrivée, pour chaque langue de l'appli. */
const DEEPL_TARGET: Record<Locale, string> = {
  fr: 'FR',
  en: 'EN-US',
  es: 'ES',
  pt: 'PT-BR',
  ar: 'AR',
  sw: 'SW',
  mg: 'MG',
}

const TIMEOUT_MS = 8000

export type DeepLFailure = 'no_key' | 'bad_key' | 'quota' | 'unsupported_language' | 'unavailable'

export type DeepLResult =
  | { ok: true; items: { text: string; detectedLang: string | null }[] }
  | { ok: false; reason: DeepLFailure }

export function hasDeepLKey(): boolean {
  return !!process.env.DEEPL_API_KEY?.trim()
}

/** Traduit plusieurs textes vers la langue de l'appli. Ne lève jamais d'erreur. */
export async function translateWithDeepL(texts: string[], target: Locale): Promise<DeepLResult> {
  if (typeof window !== 'undefined') throw new Error('DeepL ne doit jamais être appelé dans le navigateur.')

  const key = process.env.DEEPL_API_KEY?.trim()
  if (!key) return { ok: false, reason: 'no_key' }
  const url = key.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate'

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: texts, target_lang: DEEPL_TARGET[target] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    return { ok: false, reason: 'unavailable' }
  }

  // 456 : quota épuisé (500 000 caractères par mois sur le plan gratuit)
  if (res.status === 456) return { ok: false, reason: 'quota' }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'bad_key' }
  if (res.status === 400) {
    const body = await res.text().catch(() => '')
    return { ok: false, reason: /target_lang/i.test(body) ? 'unsupported_language' : 'unavailable' }
  }
  if (!res.ok) return { ok: false, reason: 'unavailable' }

  try {
    const data = (await res.json()) as { translations?: { text?: unknown; detected_source_language?: unknown }[] }
    const list = Array.isArray(data.translations) ? data.translations : []
    if (list.length !== texts.length) return { ok: false, reason: 'unavailable' }
    return {
      ok: true,
      items: list.map((item) => {
        const detected = typeof item.detected_source_language === 'string' ? item.detected_source_language.slice(0, 2).toLowerCase() : ''
        return {
          text: typeof item.text === 'string' ? item.text : '',
          detectedLang: /^[a-z]{2}$/.test(detected) ? detected : null,
        }
      }),
    }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}
