/**
 * SasPay : appels à l'API, UNIQUEMENT côté serveur (routes /api/payments/saspay/* et /api/admin/saspay).
 *
 * Variables Vercel (jamais dans le code, jamais dans Git, jamais envoyées au navigateur ni écrites dans les journaux) :
 *   SASPAY_API_KEY        : clé « Encaisser » ; sk_test_… = mode test (sandbox), sk_live_… = argent réel
 *   SASPAY_WEBHOOK_SECRET : secret de signature du webhook (affiché une seule fois par SasPay, à la création)
 *   APP_URL (facultative) : adresse publique du site ; sinon SITE_URL (https://www.livekarea.app)
 *
 * L'adresse de l'API suit la clé : sk_test_ → sandbox-api.saspay.me, sk_live_ → api.saspay.me.
 * Spécification : https://docs.saspay.me (openapi.json). Aucune route ni aucun champ en dehors de celle-ci.
 */
import { SITE_URL } from '@/lib/seo'
import type { SaspayEnvironment } from '@/types/database'

export type { SaspayEnvironment }

const BASE_URLS: Record<SaspayEnvironment, string> = {
  sandbox: 'https://sandbox-api.saspay.me/api/v1',
  live: 'https://api.saspay.me/api/v1',
}

/** Délai maximum d'un appel à SasPay (le webhook doit répondre en moins de 15 s). */
const REQUEST_TIMEOUT_MS = 8000

function assertServer() {
  if (typeof window !== 'undefined') throw new Error('SasPay ne doit jamais être appelé dans le navigateur.')
}

export interface SaspayConfig {
  /** null : clé absente ou d'un format inconnu (ni sk_test_ ni sk_live_) */
  environment: SaspayEnvironment | null
  hasApiKey: boolean
  hasWebhookSecret: boolean
}

/** Ce qu'on peut dire de la configuration, sans jamais exposer la clé ni le secret. */
export function getSaspayConfig(): SaspayConfig {
  assertServer()
  const key = process.env.SASPAY_API_KEY?.trim() ?? ''
  const environment: SaspayEnvironment | null = key.startsWith('sk_test_') ? 'sandbox' : key.startsWith('sk_live_') ? 'live' : null
  return { environment, hasApiKey: key.length > 0, hasWebhookSecret: !!process.env.SASPAY_WEBHOOK_SECRET?.trim() }
}

export function getWebhookSecret(): string | null {
  assertServer()
  return process.env.SASPAY_WEBHOOK_SECRET?.trim() || null
}

/** Adresse publique du site (retour après paiement). */
export function getAppUrl(): string {
  const fromEnv = process.env.APP_URL?.trim().replace(/\/+$/, '')
  return fromEnv && /^https?:\/\//.test(fromEnv) ? fromEnv : SITE_URL
}

/** Adresse à donner à SasPay pour le webhook (Admin › Réglages). */
export function getWebhookUrl(): string {
  return `${getAppUrl()}/api/payments/saspay/webhook`
}

function baseUrl(environment: SaspayEnvironment): string {
  // Tests sur l'ordinateur seulement : faux SasPay local. Une adresse autre que 127.0.0.1/localhost est ignorée,
  // donc rien ne peut détourner les appels en production.
  const local = process.env.SASPAY_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (local && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(local)) return local
  return BASE_URLS[environment]
}

/** Catégorie d'une erreur SasPay (d'après le code HTTP), pour décider quoi faire et quoi dire. */
export type SaspayErrorKind =
  | 'not_configured' // clé absente ou inconnue
  | 'bad_request' // 400 : requête mal formée
  | 'unauthorized' // 401 : clé refusée (ne pas réessayer)
  | 'forbidden' // 403 : compte suspendu, droit « Encaisser » absent…
  | 'not_found' // 404
  | 'conflict' // 409
  | 'expired' // 410
  | 'unprocessable' // 422 : impossible en l'état (devise non prise en charge…)
  | 'rate_limited' // 429 : trop d'appels, espacer
  | 'server' // 5xx
  | 'network' // pas de réponse (délai dépassé, réseau)

export type SaspayResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: SaspayErrorKind; status: number; code: string | null; message: string | null }

/** Erreur temporaire : réessayer plus tard a un sens. */
export const isTransientSaspayError = (kind: SaspayErrorKind) => kind === 'rate_limited' || kind === 'server' || kind === 'network'

function kindFromStatus(status: number): SaspayErrorKind {
  if (status === 400) return 'bad_request'
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  if (status === 410) return 'expired'
  if (status === 422) return 'unprocessable'
  if (status === 429) return 'rate_limited'
  if (status >= 500) return 'server'
  return 'bad_request'
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Réponse SasPay : enveloppe { success, data, code } ou objet direct (exemples de la spécification). */
function unwrap(body: unknown): unknown {
  if (isRecord(body) && typeof body.success === 'boolean' && 'data' in body) return body.data
  return body
}

function errorDetails(body: unknown): { code: string | null; message: string | null } {
  if (!isRecord(body)) return { code: null, message: null }
  const err = isRecord(body.error) ? body.error : body
  const code = typeof err.code === 'string' ? err.code : null
  const message = typeof err.message === 'string' ? err.message : null
  return { code: code ? code.slice(0, 80) : null, message: message ? message.slice(0, 300) : null }
}

async function saspayRequest<T>(path: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<SaspayResult<T>> {
  assertServer()
  const key = process.env.SASPAY_API_KEY?.trim() ?? ''
  const { environment } = getSaspayConfig()
  if (!key || !environment) return { ok: false, kind: 'not_configured', status: 0, code: null, message: null }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(`${baseUrl(environment)}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    })
    const text = await res.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      body = null
    }
    if (!res.ok || (isRecord(body) && body.success === false)) {
      const status = res.ok ? (isRecord(body) && typeof body.code === 'number' ? body.code : 400) : res.status
      return { ok: false, kind: kindFromStatus(status), status, ...errorDetails(body) }
    }
    return { ok: true, data: unwrap(body) as T }
  } catch {
    return { ok: false, kind: 'network', status: 0, code: null, message: null }
  } finally {
    clearTimeout(timer)
  }
}

/** Ligne de journal sans aucun secret : chemin, code HTTP et code d'erreur SasPay seulement. */
export function describeSaspayError(what: string, error: Extract<SaspayResult<unknown>, { ok: false }>): string {
  return `[saspay] ${what} : ${error.kind}${error.status ? ` (HTTP ${error.status})` : ''}${error.code ? ` ${error.code}` : ''}`
}

// ---------------------------------------------------------------------------------------------
// Routes utilisées (toutes dans la spécification OpenAPI de SasPay)
// ---------------------------------------------------------------------------------------------

export interface SaspayCheckoutSession {
  id: string
  slug?: string
  checkout_url: string
  status?: string
}

/** POST /checkout-sessions/ : page de paiement hébergée (pas d'Idempotency-Key sur cette route). */
export function createCheckoutSession(input: {
  amount: string
  currency: string
  description: string
  country: string | null
  customerEmail: string
  customerName: string
  returnUrl: string
  expiresAt: string
  metadata: Record<string, string>
}) {
  return saspayRequest<SaspayCheckoutSession>('/checkout-sessions/', {
    method: 'POST',
    body: {
      amount: input.amount,
      currency: input.currency,
      description: input.description,
      ...(input.country ? { country: input.country } : {}),
      customer_email: input.customerEmail,
      customer_name: input.customerName,
      return_url: input.returnUrl,
      expires_at: input.expiresAt,
      metadata: input.metadata,
    },
  })
}

export interface SaspayCheckoutStatus {
  id: string
  status: string // PENDING | PAID | EXPIRED | CANCELLED
  transaction_id: string | null
  transaction_status: string | null
  transaction_reference: string | null
}

/** GET /checkout-sessions/{id}/status/ : statut de la page et transaction associée. */
export function getCheckoutSessionStatus(sessionId: string) {
  return saspayRequest<SaspayCheckoutStatus>(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`, { method: 'GET' })
}

export interface SaspayVerifiedPayment {
  id: string
  reference: string | null
  requested_amount: string | null
  fee_charge_mode: string | null
  debited_amount: string | null
  net_amount: string | null
  currency: string | null
  status: string // PENDING | SUCCESS | FAILED
  description?: string | null
  created_at?: string | null
}

/** GET /payments/{payment_id}/verify/ : statut réel d'une transaction (seul SUCCESS autorise le crédit). */
export function verifyPayment(transactionId: string) {
  return saspayRequest<SaspayVerifiedPayment>(`/payments/${encodeURIComponent(transactionId)}/verify/`, { method: 'GET' })
}

export interface SaspayRateTier {
  min_amount?: string | null
  max_amount?: string | null
  currency?: string | null
  percent?: string | null
  fixed?: string | null
  fee_charge_mode?: string | null
}

export interface SaspayNetworkRate {
  country_code: string
  country_name?: string
  currency?: string
  network_code: string
  network_name?: string
  payin?: { available?: boolean; otp_required?: boolean; tiers?: SaspayRateTier[] } | null
}

/** GET /pricing/my-rates/ : réseaux et tarifs réellement ouverts sur ce compte. */
export function getMyRates() {
  return saspayRequest<SaspayNetworkRate[]>('/pricing/my-rates/', { method: 'GET' })
}
