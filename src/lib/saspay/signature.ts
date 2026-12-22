import { createHmac, timingSafeEqual } from 'node:crypto'

/** Écart maximum entre l'heure du message SasPay et l'heure du serveur (règle SasPay : 300 s). */
export const WEBHOOK_TOLERANCE_SECONDS = 300

export type WebhookSignatureCheck = 'ok' | 'missing' | 'bad_timestamp' | 'too_old' | 'bad_signature'

/**
 * Signature d'un webhook SasPay : HMAC-SHA256, en hexadécimal minuscule, de « <timestamp>.<corps brut> »
 * avec le secret du webhook. Calculée sur les octets reçus (jamais sur un JSON re-sérialisé),
 * comparée en temps constant.
 */
export function checkWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | null,
  timestampHeader: string | null,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): WebhookSignatureCheck {
  const signature = signatureHeader?.trim().toLowerCase() ?? ''
  const timestamp = timestampHeader?.trim() ?? ''
  if (!signature || !timestamp || !secret) return 'missing'
  if (!/^\d{1,12}$/.test(timestamp)) return 'bad_timestamp'
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) return 'too_old'
  if (!/^[0-9a-f]{64}$/.test(signature)) return 'bad_signature'

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest()
  const received = Buffer.from(signature, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected) ? 'ok' : 'bad_signature'
}
