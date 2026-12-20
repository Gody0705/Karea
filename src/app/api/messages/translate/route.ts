import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isLocale } from '@/lib/i18n/config'
import { MAX_MESSAGES_PER_REQUEST, translateReceivedMessages } from '@/lib/translation/translateMessages'

export const runtime = 'nodejs'
export const maxDuration = 20

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Traductions des messages reçus : { ids: [...], lang: 'fr' } → { translations: { id: texte } }.
 * Le membre est identifié par sa session (cookie). Seuls les messages qu'il a reçus sont traduits.
 * Répond toujours avec une liste (vide en cas de souci) : une panne ne casse jamais la discussion.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ translations: {} }, { status: 401, headers: NO_STORE })

  let body: { ids?: unknown; lang?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ translations: {} }, { status: 400, headers: NO_STORE })
  }
  const lang = typeof body.lang === 'string' ? body.lang : ''
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((id): id is string => typeof id === 'string' && UUID.test(id)))] : []
  if (!isLocale(lang) || ids.length === 0 || ids.length > MAX_MESSAGES_PER_REQUEST) {
    return NextResponse.json({ translations: {} }, { status: 400, headers: NO_STORE })
  }

  try {
    const translations = await translateReceivedMessages(supabase, user.id, ids, lang)
    return NextResponse.json({ translations }, { headers: NO_STORE })
  } catch (err) {
    console.warn('[traduction] Erreur inattendue :', err instanceof Error ? err.message : err)
    return NextResponse.json({ translations: {} }, { headers: NO_STORE })
  }
}
