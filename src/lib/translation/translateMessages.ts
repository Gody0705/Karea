import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import type { Locale } from '@/lib/i18n/config'
import { createAdminClient } from '@/lib/supabase/admin'
import { translateWithDeepL, type DeepLFailure } from './deepl'
import { guessLanguage, hasLetters } from './detect'

/**
 * Traduction des messages REÇUS par le membre connecté, vers la langue de son appli.
 *
 * - Seul le destinataire d'un message peut en demander la traduction (relu avec SA session :
 *   les règles d'accès de la base décident).
 * - Chaque traduction DeepL est enregistrée (message_translations) : jamais deux fois.
 * - Pour économiser le quota, DeepL n'est pas appelé quand c'est inutile :
 *     message sans lettres, langue reconnue sur le serveur identique à celle du destinataire,
 *     ou expéditeur qui utilise Karea dans la même langue (member_app_languages), sauf si le
 *     message ressemble nettement à une autre langue de l'appli.
 * - Toute panne (clé absente, quota épuisé, DeepL injoignable, base indisponible) : aucune
 *   traduction, jamais d'erreur. Le message original reste affiché seul.
 */

export const MAX_MESSAGES_PER_REQUEST = 50

/** Pause après une panne, pour ne pas solliciter DeepL inutilement (par serveur) */
const PAUSE_MS: Record<Exclude<DeepLFailure, 'unsupported_language'>, number> = {
  no_key: 10 * 60_000,
  bad_key: 10 * 60_000,
  quota: 60 * 60_000,
  unavailable: 60_000,
}
const UNSUPPORTED_PAUSE_MS = 24 * 60 * 60_000

let pausedUntil = 0
const unsupportedUntil = new Map<Locale, number>()

type UserClient = SupabaseClient<Database>

export async function translateReceivedMessages(
  userClient: UserClient,
  userId: string,
  messageIds: string[],
  lang: Locale
): Promise<Record<string, string>> {
  const admin = createAdminClient()
  if (!admin || messageIds.length === 0) return {}

  // Interrupteur (Admin › Réglages) : seule la valeur « oui » active la traduction
  const { data: setting, error: settingError } = await admin
    .from('app_config')
    .select('value')
    .eq('key', 'message_translation_enabled')
    .maybeSingle()
  if (settingError || setting?.value !== true) return {}

  // La langue d'appli de ce membre : sert quand il écrira à son tour
  await admin
    .from('member_app_languages')
    .upsert({ user_id: userId, app_lang: lang, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })

  // Messages relus avec la session du membre : il ne voit que les siens
  const { data: rows, error: messagesError } = await userClient
    .from('messages')
    .select('id, sender_id, receiver_id, content, message_type')
    .in('id', messageIds)
  if (messagesError || !rows) return {}
  const received = rows.filter(
    (m) => m.receiver_id === userId && m.sender_id !== userId && m.message_type === 'text' && (m.content ?? '').trim() !== ''
  )
  if (received.length === 0) return {}

  // Traductions déjà enregistrées
  const result: Record<string, string> = {}
  const { data: saved, error: savedError } = await admin
    .from('message_translations')
    .select('message_id, translated_text')
    .eq('target_lang', lang)
    .in(
      'message_id',
      received.map((m) => m.id)
    )
  if (savedError) return {}
  const done = new Set<string>()
  for (const row of saved ?? []) {
    done.add(row.message_id)
    if (row.translated_text) result[row.message_id] = row.translated_text
  }

  const pending = received.filter((m) => !done.has(m.id))
  if (pending.length === 0) return result

  // Langue d'appli des expéditeurs (connue s'ils ont déjà ouvert leurs messages)
  const senderIds = [...new Set(pending.map((m) => m.sender_id))]
  const { data: senderLangs } = await admin.from('member_app_languages').select('user_id, app_lang').in('user_id', senderIds)
  const senderLang = new Map((senderLangs ?? []).map((s) => [s.user_id, s.app_lang]))

  const toTranslate = pending.filter((m) => {
    const text = m.content.trim()
    if (!hasLetters(text)) return false
    const guess = guessLanguage(text)
    if (guess.confident && guess.locale === lang) return false // déjà dans la bonne langue
    if (guess.confident && guess.locale) return true // nettement une autre langue de l'appli
    // Dans le doute :
    if (senderLang.get(m.sender_id) !== lang) return true // expéditeur dans une autre langue d'appli : DeepL décide
    // Même langue d'appli : on considère que c'est la même langue, sauf si une autre langue de l'appli
    // ressort comme plus probable (ex. un membre en français qui écrit en anglais)
    return guess.bestAppLocale !== null && guess.bestAppLocale !== lang
  })
  if (toTranslate.length === 0) return result

  const now = Date.now()
  if (now < pausedUntil || now < (unsupportedUntil.get(lang) ?? 0)) return result

  const deepl = await translateWithDeepL(
    toTranslate.map((m) => m.content.trim()),
    lang
  )
  if (!deepl.ok) {
    if (deepl.reason === 'unsupported_language') unsupportedUntil.set(lang, now + UNSUPPORTED_PAUSE_MS)
    else pausedUntil = now + PAUSE_MS[deepl.reason]
    console.warn(`[traduction] DeepL indisponible (${deepl.reason}) : messages affichés sans traduction.`)
    return result
  }

  const records = toTranslate.map((m, i) => {
    const original = m.content.trim()
    const item = deepl.items[i]
    const same =
      !item.text.trim() || item.detectedLang === lang || item.text.trim().toLocaleLowerCase() === original.toLocaleLowerCase()
    if (!same) result[m.id] = item.text.trim()
    return {
      message_id: m.id,
      target_lang: lang,
      source_lang: item.detectedLang,
      translated_text: same ? null : item.text.trim(),
      characters: [...original].length,
    }
  })

  const { error: insertError } = await admin
    .from('message_translations')
    .upsert(records, { onConflict: 'message_id,target_lang', ignoreDuplicates: true })
  if (insertError) console.warn('[traduction] Enregistrement impossible :', insertError.message)

  return result
}
