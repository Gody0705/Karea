/**
 * Boutique (navigateur) : démarrer un paiement SasPay et suivre son statut.
 * Aucune clé ici : le navigateur parle seulement aux routes /api/payments/saspay/* de Karea.
 */
import type { MySaspayPayment } from '@/types/database'
import type { CheckoutErrorCode } from './payments'

export type ShopPaymentError = CheckoutErrorCode | 'network'

const STORAGE_KEY = 'karea_saspay_payment'
/** Un paiement commencé est encore suivi pendant 2 heures (page de paiement valable 1 heure, plus la confirmation) */
const REMEMBER_MS = 2 * 60 * 60 * 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const ERROR_CODES: ShopPaymentError[] = [
  'not_available',
  'men_only',
  'restricted',
  'pack_unavailable',
  'too_many',
  'no_email',
  'rejected',
  'busy',
  'unreachable',
  'error',
  'network',
]

/** Paiement en cours gardé sur cet appareil : la boutique le retrouve au retour de la page SasPay. */
export function rememberPayment(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ id, at: Date.now() }))
  } catch {
    // Navigation privée : le suivi passe seulement par l'adresse de retour
  }
}

export function forgetPayment(id?: string) {
  try {
    const saved = readRemembered()
    if (!id || saved === id) localStorage.removeItem(STORAGE_KEY)
  } catch {
    // rien
  }
}

export function readRemembered(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { id, at } = JSON.parse(raw) as { id?: unknown; at?: unknown }
    if (typeof id === 'string' && UUID.test(id) && typeof at === 'number' && Date.now() - at < REMEMBER_MS) return id
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // rien
  }
  return null
}

/** Numéro du paiement dans l'adresse de retour de SasPay (/recharge?paiement=…). */
export function paymentIdFromUrl(): string | null {
  try {
    const id = new URLSearchParams(window.location.search).get('paiement')
    return id && UUID.test(id) ? id : null
  } catch {
    return null
  }
}

export async function startCheckout(packId: string): Promise<{ ok: true; paymentId: string; checkoutUrl: string } | { ok: false; error: ShopPaymentError }> {
  try {
    const res = await fetch('/api/payments/saspay/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({ packId }),
    })
    const body = (await res.json().catch(() => null)) as { paymentId?: string; checkoutUrl?: string; error?: string } | null
    if (res.ok && body?.paymentId && body.checkoutUrl && /^https:\/\//.test(body.checkoutUrl)) {
      return { ok: true, paymentId: body.paymentId, checkoutUrl: body.checkoutUrl }
    }
    const error = ERROR_CODES.find((c) => c === body?.error) ?? 'error'
    return { ok: false, error }
  } catch {
    return { ok: false, error: 'network' }
  }
}

/** Statut du paiement (null : inconnu ou pas à ce compte ; undefined : pas de réponse, on réessaiera). */
export async function fetchPaymentStatus(paymentId: string): Promise<MySaspayPayment | null | undefined> {
  try {
    const res = await fetch('/api/payments/saspay/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({ paymentId }),
    })
    if (res.status === 404) return null
    if (!res.ok) return undefined
    const body = (await res.json().catch(() => null)) as { payment?: MySaspayPayment } | null
    return body?.payment ?? undefined
  } catch {
    return undefined
  }
}

export const isFinalStatus = (status: MySaspayPayment['status']) => status !== 'pending'
