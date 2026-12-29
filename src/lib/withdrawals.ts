/**
 * Retraits des femmes : modes de retrait, pays et réseaux Mobile Money, messages d'erreur.
 * Les montants sont calculés par la base (request_withdrawal) avec le taux de retrait d'app_config.
 */
import type { createClient } from '@/lib/supabase/client'
import type { WithdrawalMethod, WithdrawalStatus, WithdrawalStatusInfo } from '@/types/database'

type BrowserClient = ReturnType<typeof createClient>

/** Minimum de retrait : en dollars (Admin › Réglages, withdrawal_min_usd) et en crédits, calculé par la base. */
export interface WithdrawalMinimumValue {
  minUsd: number
  minTokens: number
}

/** Minimum de retrait lu dans la base (get_withdrawal_minimum) ; null s'il ne peut pas être lu. */
export async function loadWithdrawalMinimum(supabase: BrowserClient): Promise<WithdrawalMinimumValue | null> {
  const { data, error } = await supabase.rpc('get_withdrawal_minimum')
  if (error || !data || !data.available) return null
  return { minUsd: Number(data.min_usd), minTokens: Number(data.min_tokens) }
}

/** Retrait de la femme connectée (minimum, progression, ce qui manque), calculé par la base ; null s'il ne peut pas être lu. */
export async function loadMyWithdrawalStatus(supabase: BrowserClient): Promise<WithdrawalStatusInfo | null> {
  const { data, error } = await supabase.rpc('get_my_withdrawal_status')
  if (error || !data) {
    if (error) console.error('[retrait] Statut indisponible :', error)
    return null
  }
  return data
}

/** Montant en dollars déjà calculé par la base : « 20 $ » quand il est rond, sinon « 12,40 $ ». */
export function formatDollars(value: number, locale = 'fr-FR'): string {
  const digits = Number.isInteger(value) ? 0 : 2
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)} $`
}

export const WITHDRAWAL_METHODS: { key: WithdrawalMethod; label: string; logo: string | null }[] = [
  { key: 'mobile_money', label: 'Mobile Money', logo: null },
  { key: 'binance', label: 'Binance', logo: '/payout/binance.svg' },
  { key: 'epay', label: 'ePay Wallet', logo: '/payout/epay.svg' },
]

export const WITHDRAWAL_METHOD_LABELS: Record<WithdrawalMethod, string> = {
  mobile_money: 'Mobile Money',
  binance: 'Binance',
  epay: 'ePay Wallet',
}

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, string> = {
  pending: 'En attente',
  paid: 'Payée',
  rejected: 'Refusée',
}

export interface MobileMoneyCountry {
  code: string
  name: string
  /** Indicatif téléphonique, sans le « + » */
  dial: string
  networks: string[]
}

/** Pays et réseaux proposés pour Mobile Money (« Autre réseau » permet d'en écrire un autre). */
export const MOBILE_MONEY_COUNTRIES: MobileMoneyCountry[] = [
  { code: 'BJ', name: 'Bénin', dial: '229', networks: ['MTN Mobile Money', 'Moov Money', 'Celtiis Cash'] },
  { code: 'BF', name: 'Burkina Faso', dial: '226', networks: ['Orange Money', 'Moov Money', 'Wave'] },
  { code: 'BI', name: 'Burundi', dial: '257', networks: ['Lumicash', 'Ecocash'] },
  { code: 'CM', name: 'Cameroun', dial: '237', networks: ['MTN Mobile Money', 'Orange Money'] },
  { code: 'CF', name: 'Centrafrique', dial: '236', networks: ['Orange Money', 'Moov Money'] },
  { code: 'CG', name: 'Congo-Brazzaville', dial: '242', networks: ['MTN Mobile Money', 'Airtel Money'] },
  { code: 'CI', name: 'Côte d’Ivoire', dial: '225', networks: ['Orange Money', 'MTN Mobile Money', 'Moov Money', 'Wave'] },
  { code: 'GA', name: 'Gabon', dial: '241', networks: ['Airtel Money', 'Moov Money'] },
  { code: 'GH', name: 'Ghana', dial: '233', networks: ['MTN Mobile Money', 'Telecel Cash', 'AT Money'] },
  { code: 'GN', name: 'Guinée', dial: '224', networks: ['Orange Money', 'MTN Mobile Money'] },
  { code: 'KE', name: 'Kenya', dial: '254', networks: ['M-Pesa', 'Airtel Money'] },
  { code: 'MG', name: 'Madagascar', dial: '261', networks: ['MVola', 'Orange Money', 'Airtel Money'] },
  { code: 'ML', name: 'Mali', dial: '223', networks: ['Orange Money', 'Moov Money', 'Wave'] },
  { code: 'NE', name: 'Niger', dial: '227', networks: ['Airtel Money', 'Moov Money'] },
  { code: 'UG', name: 'Ouganda', dial: '256', networks: ['MTN Mobile Money', 'Airtel Money'] },
  { code: 'CD', name: 'RD Congo', dial: '243', networks: ['M-Pesa', 'Orange Money', 'Airtel Money', 'Afrimoney'] },
  { code: 'RW', name: 'Rwanda', dial: '250', networks: ['MTN Mobile Money', 'Airtel Money'] },
  { code: 'SN', name: 'Sénégal', dial: '221', networks: ['Orange Money', 'Wave', 'Mixx by Yas (Free Money)'] },
  { code: 'TZ', name: 'Tanzanie', dial: '255', networks: ['M-Pesa', 'Airtel Money', 'Mixx by Yas (Tigo Pesa)'] },
  { code: 'TD', name: 'Tchad', dial: '235', networks: ['Airtel Money', 'Moov Money'] },
  { code: 'TG', name: 'Togo', dial: '228', networks: ['Flooz (Moov)', 'Mixx by Yas (T-Money)'] },
]

export const mobileMoneyCountry = (code: string | null | undefined) =>
  MOBILE_MONEY_COUNTRIES.find((c) => c.code === (code ?? '').trim().toUpperCase()) ?? null

/**
 * Numéro complet au format international (+243812345678).
 * « 0812 345 678 » avec l'indicatif 243 → « +243812345678 » ; un numéro qui commence par + ou 00 est gardé tel quel.
 */
export function internationalPhone(input: string, dial: string | null): string {
  const compact = input.replace(/[\s().-]/g, '')
  if (compact.startsWith('+')) return compact
  if (compact.startsWith('00')) return `+${compact.slice(2)}`
  if (!dial) return compact
  const local = compact.replace(/^0+/, '')
  return local.startsWith(dial) && local.length > dial.length + 6 ? `+${local}` : `+${dial}${local}`
}

export const isValidPhone = (phone: string) => /^\+?[0-9]{6,15}$/.test(phone)

/** Binance ID / ePay ID (lettres, chiffres, . _ -) ou adresse e-mail : même règle que la base. */
export const isValidAccount = (account: string) => {
  const value = account.trim()
  return value.length >= 3 && value.length <= 100 && (/^[A-Za-z0-9._-]+$/.test(value) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value))
}

/** Numéro lisible : « +243 812 345 678 ». */
export function formatPhone(phone: string): string {
  const country = MOBILE_MONEY_COUNTRIES.find((c) => phone.startsWith(`+${c.dial}`))
  if (!country) return phone
  const rest = phone.slice(country.dial.length + 1)
  return `+${country.dial} ${rest.replace(/(\d{3})(?=\d)/g, '$1 ')}`.trim()
}

/** Montant déjà calculé par la base, dans la monnaie enregistrée avec la demande. */
export function formatWithdrawalAmount(amount: number | string | null, currencyCode: string | null): string | null {
  if (amount === null || amount === undefined || !currencyCode) return null
  const value = Number(amount)
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currencyCode}`
}

/** Phrase du minimum : « Retrait possible à partir de 20 $ (2 000 crédits). » */
export const withdrawalMinimumSentence = (minimum: WithdrawalMinimumValue) =>
  `Retrait possible à partir de ${formatDollars(minimum.minUsd)} (${minimum.minTokens.toLocaleString('fr-FR')} crédits).`

/**
 * Message d'erreur (en français) d'une demande de retrait refusée par la base.
 * minimum : celui affiché sur la page (sinon le nombre de crédits renvoyé par la base).
 */
export function withdrawalErrorMessage(error: unknown, method: WithdrawalMethod, minimum?: WithdrawalMinimumValue | null): string {
  const message = String((error as { message?: string })?.message ?? '')
  const detail = String((error as { details?: string | null })?.details ?? '')
  if (message.includes('KAREA_WITHDRAWAL_BELOW_MIN')) {
    return minimum && minimum.minUsd > 0 ? withdrawalMinimumSentence(minimum) : `Le minimum pour un retrait est de ${detail || '?'} crédits.`
  }
  if (message.includes('KAREA_WITHDRAWAL_NEEDS_REAL_EARNINGS')) {
    return 'Le bonus de bienvenue ne suffit pas seul : il faut aussi des gains d’appels ou de cadeaux pour atteindre le minimum de retrait.'
  }
  if (message.includes('KAREA_WITHDRAWAL_INSUFFICIENT')) return `Solde insuffisant : vous pouvez retirer au plus ${detail || '0'} crédits.`
  if (message.includes('KAREA_WITHDRAWAL_INVALID_DETAILS')) {
    if (detail === 'country') return 'Choisissez votre pays.'
    if (detail === 'network') return 'Choisissez votre réseau Mobile Money.'
    if (detail === 'full_name') return 'Indiquez votre nom complet.'
    if (detail === 'phone') return 'Numéro invalide : vérifiez votre numéro Mobile Money.'
    return method === 'binance' ? 'Identifiant invalide : indiquez votre Binance ID ou votre e-mail Binance.' : 'Identifiant invalide : indiquez votre ID ou votre e-mail ePay.'
  }
  const known: [string, string][] = [
    ['KAREA_AUTH_REQUIRED', 'Votre session a expiré : reconnectez-vous.'],
    ['KAREA_WITHDRAWAL_WOMEN_ONLY', 'Le retrait des gains est réservé aux femmes.'],
    ['KAREA_ACCOUNT_RESTRICTED', 'Votre compte est suspendu : les retraits sont bloqués pour le moment.'],
    ['KAREA_WITHDRAWAL_UNAVAILABLE', 'Les retraits sont momentanément indisponibles. Réessayez plus tard.'],
    ['KAREA_WITHDRAWAL_INVALID_AMOUNT', 'Indiquez un nombre de crédits entier, supérieur à 0.'],
    ['KAREA_WITHDRAWAL_INVALID_METHOD', 'Choisissez un mode de retrait.'],
    ['Could not find the function', 'Les retraits ne sont pas encore activés. Réessayez plus tard.'],
  ]
  return known.find(([code]) => message.includes(code))?.[1] ?? 'La demande n’a pas pu être envoyée. Réessayez.'
}
