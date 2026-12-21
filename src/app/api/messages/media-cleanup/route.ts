import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { MESSAGE_MEDIA_BUCKET } from '@/lib/messaging/media'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const BATCH = 100
const MAX_ROUNDS = 5
const TIME_BUDGET_MS = 20_000
const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Appelée par la base (extension pg_net) quand des messages photo / vidéo sont effacés, et une fois
 * par nuit. L'appel ne contient rien : le site relit lui-même la file avec la clé du serveur
 * (message_media_claim_trash), efface ces fichiers du stockage, puis le signale à la base.
 * La base ne met dans la file que des fichiers sans message (jamais celui d'un message existant) :
 * un appel de plus (par n'importe qui) ne fait qu'effacer plus tôt ce qui devait l'être.
 */
export async function POST() {
  const admin = createAdminClient()
  if (!admin) {
    console.warn('[messagerie] Nettoyage impossible : clé du serveur Supabase manquante.')
    return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503, headers: NO_STORE })
  }

  const started = Date.now()
  let removed = 0
  let failed = 0
  try {
    for (let round = 0; round < MAX_ROUNDS && Date.now() - started < TIME_BUDGET_MS; round++) {
      const { data, error } = await admin.rpc('message_media_claim_trash', { p_limit: BATCH })
      if (error) throw new Error(`message_media_claim_trash : ${error.message}`)
      const paths = (Array.isArray(data) ? data : []).map((row) => row.path).filter((p): p is string => typeof p === 'string')
      if (paths.length === 0) break

      // Un fichier déjà absent n'est pas une erreur : il sort aussi de la file
      const { error: removeError } = await admin.storage.from(MESSAGE_MEDIA_BUCKET).remove(paths)
      const done = await admin.rpc(
        'message_media_trash_done',
        removeError
          ? { p_done: [], p_failed: paths, p_error: removeError.message.slice(0, 300) }
          : { p_done: paths, p_failed: [], p_error: null }
      )
      if (done.error) throw new Error(`message_media_trash_done : ${done.error.message}`)
      if (removeError) {
        failed += paths.length
        break
      }
      removed += paths.length
      if (paths.length < BATCH) break
    }
    return NextResponse.json({ ok: true, removed, failed }, { headers: NO_STORE })
  } catch (err) {
    console.error('[messagerie] Nettoyage interrompu :', err instanceof Error ? err.message : err)
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 500, headers: NO_STORE })
  }
}
