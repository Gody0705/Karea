import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { dispatchPendingPushes } from '@/lib/push/dispatch'

// web-push a besoin de Node.js (chiffrement et signature des notifications)
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * Appelée par la base (extension pg_net) dès qu'une notification entre dans sa file d'attente.
 * L'appel ne contient rien : le site relit lui-même la file avec la clé du serveur, et chaque
 * notification n'est envoyée qu'une fois. Un appel de plus (par n'importe qui) ne fait donc qu'envoyer
 * plus tôt ce qui attendait déjà.
 * Clés VAPID : NEXT_PUBLIC_VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY (variables Vercel, jamais dans le code).
 */
export async function POST() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  const admin = createAdminClient()

  if (!publicKey || !privateKey || !admin) {
    console.warn('[notifications] Envoi impossible : clés VAPID ou clé du serveur Supabase manquantes.')
    return NextResponse.json({ ok: false, reason: 'not_configured' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }

  try {
    const result = await dispatchPendingPushes(admin, { publicKey, privateKey })
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[notifications] Envoi interrompu :', err instanceof Error ? err.message : err)
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
