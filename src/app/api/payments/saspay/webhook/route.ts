import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSaspayConfig, getWebhookSecret } from '@/lib/saspay/api'
import { handleTransactionEvent } from '@/lib/saspay/payments'
import { checkWebhookSignature } from '@/lib/saspay/signature'

// Signature HMAC (node:crypto) ; SasPay attend la réponse en moins de 15 secondes
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_BODY_BYTES = 64 * 1024

const reply = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: NO_STORE })

/**
 * Webhook SasPay (créé dans le tableau de bord SasPay, adresse donnée dans Admin › Réglages).
 * 1. Heure (5 minutes au plus) et signature vérifiées sur le corps brut, avec SASPAY_WEBHOOK_SECRET.
 * 2. Le paiement est retrouvé, puis son statut est redemandé à SasPay (GET /payments/{id}/verify/).
 * 3. La base crédite les tokens une seule fois, si la devise et le montant sont exactement ceux demandés.
 * Réponse 5xx sur une panne passagère : SasPay renvoie le message (5 essais). Le traitement est sans effet la 2e fois.
 */
export async function POST(request: Request) {
  const secret = getWebhookSecret()
  const config = getSaspayConfig()
  const admin = createAdminClient()
  if (!secret || !config.environment || !admin) {
    console.error('[saspay] Webhook reçu mais paiement non configuré (clé, secret du webhook ou clé du serveur Supabase).')
    return reply(503, { received: false, reason: 'not_configured' })
  }

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) return reply(413, { received: false })
  const raw = Buffer.from(await request.arrayBuffer())
  if (raw.length > MAX_BODY_BYTES) return reply(413, { received: false })

  const check = checkWebhookSignature(raw, request.headers.get('x-webhook-signature'), request.headers.get('x-webhook-timestamp'), secret)
  if (check !== 'ok') {
    console.warn('[saspay] Webhook refusé :', check)
    return reply(401, { received: false, reason: check })
  }

  let body: { event?: unknown; data?: unknown } | null = null
  try {
    body = JSON.parse(raw.toString('utf8'))
  } catch {
    body = null
  }
  const event = typeof body?.event === 'string' ? body.event : (request.headers.get('x-webhook-event') ?? '')

  // Essai depuis le tableau de bord SasPay : la signature est bonne, rien d'autre à faire
  if (event === 'webhook.test') return reply(200, { received: true, result: 'test_ok' })

  if (event === 'transaction.success' || event === 'transaction.failed' || event === 'transaction.cancelled') {
    try {
      const outcome = await handleTransactionEvent(admin, config.environment, event, body?.data)
      return reply(outcome.httpStatus, { received: outcome.httpStatus < 300, result: outcome.result })
    } catch (err) {
      console.error('[saspay] Webhook interrompu :', err instanceof Error ? err.message : 'erreur')
      return reply(500, { received: false, result: 'error' })
    }
  }

  // Autres événements (transaction.created, settlement.*, wallet_transfer.*) : rien à faire pour la boutique
  return reply(200, { received: true, result: 'ignored_event' })
}
