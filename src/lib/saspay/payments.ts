/**
 * Paiements SasPay de la boutique (côté serveur seulement), avec les fonctions SQL de paiements_saspay.sql :
 *  - startSaspayCheckout     : paiement « en attente » (prix calculé par la base) puis page de paiement SasPay ;
 *  - handleTransactionEvent  : message SasPay à la signature déjà vérifiée → paiement retrouvé, statut REVÉRIFIÉ
 *                              chez SasPay (GET /payments/{id}/verify/), puis crédit unique par la base ;
 *  - syncPaymentTransaction  : au retour dans la boutique, rattache la transaction à son paiement (sans créditer).
 * Les tokens ne sont crédités que par saspay_record_result, appelée seulement depuis le webhook.
 */
import type { AdminClient } from '@/lib/supabase/admin'
import {
  createCheckoutSession,
  describeSaspayError,
  getAppUrl,
  getCheckoutSessionStatus,
  isTransientSaspayError,
  verifyPayment,
  type SaspayEnvironment,
} from './api'

/** Erreurs renvoyées à la boutique (texte dans l'espace « shop » des dictionnaires). */
export type CheckoutErrorCode =
  | 'not_available' // paiement pas encore ouvert (clé absente, réservé à l'équipe avant le feu vert)
  | 'men_only'
  | 'restricted'
  | 'pack_unavailable'
  | 'too_many'
  | 'no_email'
  | 'rejected' // refusé par SasPay (devise ou montant non pris en charge…)
  | 'busy' // trop de demandes chez SasPay
  | 'unreachable' // SasPay ne répond pas
  | 'error'

export type CheckoutOutcome =
  | { ok: true; paymentId: string; checkoutUrl: string }
  | { ok: false; error: CheckoutErrorCode; status: number }

const SQL_ERRORS: [string, CheckoutErrorCode, number][] = [
  ['KAREA_PAYMENT_TEST_ADMIN_ONLY', 'not_available', 503],
  ['KAREA_PAYMENT_ADMIN_ONLY', 'not_available', 503],
  ['KAREA_PAYMENT_ENVIRONMENT', 'not_available', 503],
  ['KAREA_PAYMENT_MEN_ONLY', 'men_only', 403],
  ['KAREA_ACCOUNT_RESTRICTED', 'restricted', 403],
  ['KAREA_PAYMENT_PACK_UNAVAILABLE', 'pack_unavailable', 409],
  ['KAREA_PAYMENT_PRICE', 'pack_unavailable', 409],
  ['KAREA_PAYMENT_TOO_MANY', 'too_many', 429],
  ['KAREA_PAYMENT_NO_PROFILE', 'error', 409],
]

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

/** Montant SasPay (chaîne décimale « 4200.00 », ou nombre) → chaîne décimale, sans passer par un flottant. */
export function decimalString(v: unknown): string | null {
  const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' ? v.trim() : ''
  return /^-?\d{1,14}(\.\d{1,6})?$/.test(s) ? s : null
}

/** Frais = débité − net (vrai en « frais en plus » comme en « frais déduits »). Comptabilité seulement. */
function feeAmount(debited: string | null, net: string | null): string | null {
  if (debited === null || net === null) return null
  const fee = Math.round((Number(debited) - Number(net)) * 100) / 100
  return Number.isFinite(fee) ? fee.toFixed(2) : null
}

/** Clé app_config du feu vert : tant qu'elle ne vaut pas « oui », seuls les comptes admin paient (aussi en réel). */
export const SASPAY_OPEN_TO_ALL_KEY = 'saspay_open_to_all'

/** Feu vert donné ? Réglage absent, illisible ou autre que « oui » : fermé (admins seulement). */
export async function isSaspayOpenToAll(admin: AdminClient): Promise<boolean> {
  const { data, error } = await admin.from('app_config').select('value').eq('key', SASPAY_OPEN_TO_ALL_KEY).maybeSingle<{ value: unknown }>()
  if (error || !data) return false
  return data.value === true || data.value === 'true'
}

export async function startSaspayCheckout(
  admin: AdminClient,
  environment: SaspayEnvironment,
  input: { userId: string; email: string | null; packId: string; countryCode: string | null }
): Promise<CheckoutOutcome> {
  if (!input.email) return { ok: false, error: 'no_email', status: 400 }

  const { data: payment, error } = await admin.rpc('saspay_create_payment', {
    p_user_id: input.userId,
    p_pack_id: input.packId,
    p_country_code: input.countryCode,
    p_environment: environment,
  })
  if (error || !payment) {
    const message = error?.message ?? ''
    const known = SQL_ERRORS.find(([code]) => message.includes(code))
    if (!known) console.error('[saspay] Création du paiement impossible :', error?.code ?? 'sans réponse')
    return known ? { ok: false, error: known[1], status: known[2] } : { ok: false, error: 'error', status: 500 }
  }

  const session = await createCheckoutSession({
    amount: payment.amount,
    currency: payment.currency,
    // Référence courte : aide à retrouver le paiement (et le support à le reconnaître)
    description: `Karea : ${payment.tokens} tokens · réf. ${paymentReference(payment.id)}`,
    country: payment.country,
    customerEmail: input.email,
    customerName: payment.first_name?.trim().slice(0, 100) || 'Karea',
    returnUrl: `${getAppUrl()}/recharge?paiement=${payment.id}`,
    expiresAt: new Date(payment.expires_at).toISOString(),
    metadata: { karea_payment_id: payment.id },
  })

  if (!session.ok || !text(session.data?.id) || !/^https:\/\//.test(session.data?.checkout_url ?? '')) {
    const problem = session.ok ? 'checkout_invalid_response' : `checkout_${session.kind}${session.code ? `_${session.code}` : ''}`
    if (session.ok) console.error('[saspay] Page de paiement : réponse inattendue de SasPay.')
    else console.error(describeSaspayError('Page de paiement refusée', session))
    await admin.rpc('saspay_checkout_failed', { p_payment_id: payment.id, p_problem: problem })
    if (session.ok) return { ok: false, error: 'error', status: 502 }
    if (session.kind === 'rate_limited') return { ok: false, error: 'busy', status: 429 }
    if (session.kind === 'network' || session.kind === 'server') return { ok: false, error: 'unreachable', status: 502 }
    if (session.kind === 'unauthorized' || session.kind === 'forbidden' || session.kind === 'not_configured') {
      return { ok: false, error: 'not_available', status: 503 }
    }
    return { ok: false, error: 'rejected', status: 422 }
  }

  const sessionId = text(session.data.id) as string
  const { error: attachError } = await admin.rpc('saspay_attach_session', {
    p_payment_id: payment.id,
    p_session_id: sessionId,
    p_checkout_url: session.data.checkout_url,
  })
  if (attachError) {
    console.error('[saspay] Page de paiement non enregistrée :', attachError.code ?? attachError.message)
    return { ok: false, error: 'error', status: 500 }
  }

  return { ok: true, paymentId: payment.id, checkoutUrl: session.data.checkout_url }
}

// ---------------------------------------------------------------------------------------------
// Webhook : transaction annoncée par SasPay
// ---------------------------------------------------------------------------------------------

/**
 * Recherche du paiement d'une transaction : seulement les pages de paiement ouvertes au moment de la transaction,
 * interrogées 4 à la fois, dans un temps limité (SasPay attend la réponse en moins de 15 secondes).
 */
const MAX_STATUS_CHECKS = 40
const STATUS_CONCURRENCY = 4
const MATCH_TIME_BUDGET_MS = 7000
const MAX_WINDOW_CANDIDATES = 60
/** Marges autour de la création et de la fin de validité de la page (horloges de SasPay et de la base) */
const CREATED_SLACK_MS = 10 * 60 * 1000
const EXPIRED_SLACK_MS = 30 * 60 * 1000

/** Référence courte du paiement Karea, écrite dans la description de la page de paiement SasPay */
export const paymentReference = (paymentId: string) => paymentId.slice(0, 8)

export interface WebhookOutcome {
  /** 2xx : SasPay ne renvoie plus le message ; 5xx : SasPay le renverra (jusqu'à 5 essais) */
  httpStatus: number
  result: string
}

interface Candidate {
  id: string
  checkout_session_id: string
  currency: string | null
  amount: number | null
}

type MatchResult = { paymentId: string | null; mustRetry: boolean; databaseError?: boolean }

async function findPaymentForTransaction(
  admin: AdminClient,
  environment: SaspayEnvironment,
  transactionId: string,
  tx: { createdAt: number | null; currency: string | null; amount: string | null; description: string | null }
): Promise<MatchResult> {
  // 1. Transaction déjà rattachée (retour dans la boutique, ou message précédent)
  const { data: linked, error: linkedError } = await admin
    .from('saspay_payments')
    .select('id')
    .eq('environment', environment)
    .eq('transaction_id', transactionId)
    .limit(1)
  if (linkedError) return { paymentId: null, mustRetry: true, databaseError: true }
  if (linked?.[0]) return { paymentId: linked[0].id, mustRetry: false }

  // 2. Pages de paiement ouvertes quand la transaction a été créée (sinon : paiements récents, par la base)
  let candidates: Candidate[] = []
  if (tx.createdAt !== null) {
    const { data, error } = await admin
      .from('saspay_payments')
      .select('id, checkout_session_id, currency, amount')
      .eq('environment', environment)
      .in('status', ['pending', 'failed'])
      .not('checkout_session_id', 'is', null)
      .lte('created_at', new Date(tx.createdAt + CREATED_SLACK_MS).toISOString())
      .gte('expires_at', new Date(tx.createdAt - EXPIRED_SLACK_MS).toISOString())
      .order('created_at', { ascending: false })
      .limit(MAX_WINDOW_CANDIDATES)
    if (error) return { paymentId: null, mustRetry: true, databaseError: true }
    candidates = (data ?? [])
      .filter((c) => !!c.checkout_session_id)
      .map((c) => ({ id: c.id, checkout_session_id: c.checkout_session_id as string, currency: c.currency, amount: c.amount }))
  } else {
    const { data, error } = await admin.rpc('saspay_find_candidates', {
      p_environment: environment,
      p_transaction_id: transactionId,
      p_currency: tx.currency,
      p_amount: tx.amount,
    })
    if (error) return { paymentId: null, mustRetry: true, databaseError: true }
    candidates = (data ?? [])
      .filter((c) => !c.linked && !!c.checkout_session_id)
      .map((c) => ({ id: c.payment_id, checkout_session_id: c.checkout_session_id as string, currency: null, amount: null }))
  }

  // 3. D'abord la page dont la référence est dans la description, puis même devise et même montant, puis les autres
  const description = tx.description ?? ''
  const rank = (c: Candidate) =>
    description.includes(paymentReference(c.id)) ? 0 : c.currency === tx.currency && c.amount !== null && tx.amount !== null && Number(c.amount) === Number(tx.amount) ? 1 : 2
  const ranked = candidates.map((c, i) => ({ c, i, r: rank(c) })).sort((a, b) => a.r - b.r || a.i - b.i)
  const ordered = ranked.map((x) => x.c)
  // Page désignée par la référence : interrogée seule d'abord (un seul appel à SasPay dans le cas normal)
  const hinted = ranked.filter((x) => x.r === 0).length

  // 4. La bonne page : celle dont SasPay donne cette transaction
  const started = Date.now()
  let mustRetry = false
  let checked = 0
  while (checked < ordered.length) {
    if (checked >= MAX_STATUS_CHECKS || Date.now() - started > MATCH_TIME_BUDGET_MS) return { paymentId: null, mustRetry: true }
    const batch = ordered.slice(checked, checked + (checked === 0 && hinted > 0 ? hinted : STATUS_CONCURRENCY))
    checked += batch.length
    const statuses = await Promise.all(batch.map((c) => getCheckoutSessionStatus(c.checkout_session_id)))
    for (let i = 0; i < batch.length; i++) {
      const status = statuses[i]
      if (status.ok) {
        if (text(status.data?.transaction_id) === transactionId) {
          await admin.rpc('saspay_link_transaction', { p_payment_id: batch[i].id, p_transaction_id: transactionId })
          return { paymentId: batch[i].id, mustRetry: false }
        }
        continue
      }
      if (status.kind !== 'not_found') console.error(describeSaspayError('Webhook : statut de page de paiement', status))
      if (isTransientSaspayError(status.kind) || status.kind === 'unauthorized') mustRetry = true
    }
    // Clé refusée ou trop d'appels : inutile d'insister maintenant, SasPay renverra le message
    if (statuses.some((st) => !st.ok && (st.kind === 'rate_limited' || st.kind === 'unauthorized'))) return { paymentId: null, mustRetry: true }
  }
  return { paymentId: null, mustRetry }
}

export async function handleTransactionEvent(
  admin: AdminClient,
  environment: SaspayEnvironment,
  event: string,
  data: unknown
): Promise<WebhookOutcome> {
  if (!isRecord(data)) return { httpStatus: 200, result: 'ignored_no_data' }
  const transactionId = text(data.id)
  if (!transactionId) return { httpStatus: 200, result: 'ignored_no_transaction' }

  // 1. Statut réel chez SasPay : on ne se fie jamais au seul message
  const verified = await verifyPayment(transactionId)
  if (!verified.ok) {
    if (verified.kind !== 'not_found') console.error(describeSaspayError('Webhook : vérification du paiement', verified))
    if (isTransientSaspayError(verified.kind) || verified.kind === 'unauthorized' || verified.kind === 'forbidden') {
      return { httpStatus: 503, result: 'retry_verify' }
    }
    // Transaction inconnue de cette clé (autre compte, autre mode) : rien à faire
    return { httpStatus: 200, result: `ignored_verify_${verified.kind}` }
  }
  const v = verified.data
  if (!isRecord(v) || (text(v.id) && text(v.id) !== transactionId)) {
    console.error('[saspay] Webhook : vérification d’une autre transaction que celle annoncée.')
    return { httpStatus: 200, result: 'ignored_verify_mismatch' }
  }

  // 2. Le paiement Karea de cette transaction (le message ne donne pas le numéro de la page de paiement)
  const createdAt = typeof v.created_at === 'string' ? Date.parse(v.created_at) : NaN
  const match = await findPaymentForTransaction(admin, environment, transactionId, {
    createdAt: Number.isFinite(createdAt) ? createdAt : null,
    currency: text(v.currency, 3) ?? text(data.currency, 3),
    amount: decimalString(v.requested_amount) ?? decimalString(data.amount),
    description: text(v.description, 500),
  })
  if (match.databaseError) {
    console.error('[saspay] Webhook : base indisponible (recherche du paiement).')
    return { httpStatus: 503, result: 'retry_database' }
  }
  if (!match.paymentId) {
    // Transaction d'un autre usage du compte SasPay, ou recherche à refaire : SasPay renverra si besoin
    return match.mustRetry ? { httpStatus: 503, result: 'retry_match' } : { httpStatus: 200, result: 'ignored_unknown_transaction' }
  }

  // 3. Crédit unique par la base, seulement si la devise et le montant sont exactement ceux demandés
  const debited = decimalString(v.debited_amount)
  const net = decimalString(v.net_amount)
  const { data: recorded, error: recordError } = await admin.rpc('saspay_record_result', {
    p_payment_id: match.paymentId,
    p_transaction_id: transactionId,
    p_status: text(v.status, 20) ?? '',
    p_currency: text(v.currency, 3),
    p_requested_amount: decimalString(v.requested_amount),
    p_charged_amount: debited,
    p_fee_amount: feeAmount(debited, net),
    p_net_amount: net,
    p_fee_charge_mode: text(v.fee_charge_mode, 20),
    // Code du réseau (« orange_cd ») donné par le message ; la vérification ne donne qu'un identifiant interne
    p_network: text(data.network, 100),
    p_reference: text(v.reference) ?? text(data.reference),
  })
  if (recordError || !recorded) {
    console.error('[saspay] Webhook : base indisponible (résultat) :', recordError?.code ?? recordError?.message ?? 'sans réponse')
    return { httpStatus: 503, result: 'retry_database' }
  }

  // Annoncé réussi mais encore « en attente » chez SasPay : on redemandera (prochain envoi du message)
  if (recorded.result === 'pending' && event === 'transaction.success') return { httpStatus: 503, result: 'retry_pending' }
  if (recorded.result === 'review') console.warn('[saspay] Paiement à vérifier :', recorded.problem ?? 'sans motif')
  return { httpStatus: 200, result: recorded.result }
}

// ---------------------------------------------------------------------------------------------
// Retour dans la boutique : rattacher la transaction (aucun crédit ici)
// ---------------------------------------------------------------------------------------------

export async function syncPaymentTransaction(
  admin: AdminClient,
  payment: { id: string; status: string; checkout_session_id: string | null; transaction_id: string | null }
): Promise<void> {
  if (!payment.checkout_session_id || (payment.status !== 'pending' && payment.status !== 'failed')) return
  const status = await getCheckoutSessionStatus(payment.checkout_session_id)
  if (!status.ok) {
    if (status.kind !== 'not_found') console.error(describeSaspayError('Suivi : statut de page de paiement', status))
    return
  }
  const transactionId = text(status.data?.transaction_id)
  if (transactionId && transactionId !== payment.transaction_id) {
    await admin.rpc('saspay_link_transaction', { p_payment_id: payment.id, p_transaction_id: transactionId })
  }
}
