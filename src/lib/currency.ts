/** Taux de retrait des femmes (app_config) et conversion des dollars dans la monnaie locale (country_currencies). */
import type { createClient } from '@/lib/supabase/client'

type BrowserClient = ReturnType<typeof createClient>

/** Clé app_config : valeur d'un crédit (gains des femmes) au moment du retrait, en dollars US. */
export const WITHDRAWAL_RATE_KEY = 'withdrawal_rate_usd'

/** Nombre de crédits de la ligne d'exemple « 100 crédits = … $ » (le montant vient de withdrawal_rate_usd). */
export const RATE_EXAMPLE_CREDITS = 100

/** Arrondi au cent inférieur, sans les erreurs de virgule flottante (3,8 × 100 = 379,999…). */
export const floorCents = (usd: number) => Math.floor(Number((usd * 100).toFixed(6))) / 100

/**
 * Dollars dans la langue de l'appli, arrondis au cent inférieur (on n'annonce jamais plus que ce qui
 * sera versé) : « 40,26 $ » pour un solde, « 1 $ » pour la ligne du taux (minimumFractionDigits 0).
 */
export function formatUsdFloor(usd: number, locale: string, minimumFractionDigits: number): string {
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits, maximumFractionDigits: 2 }).format(floorCents(usd))} $`
}

export interface LocalCurrency {
  currency_code: string
  currency_symbol: string
  usd_rate: number
  rounding_step: number
}

/** Valeur numérique positive d'une entrée app_config (nombre JSON ou texte), sinon null. */
export function configNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Valeur d'un crédit au retrait, en dollars, ou null si elle n'est pas définie dans app_config. */
export async function loadWithdrawalRateUsd(supabase: BrowserClient): Promise<number | null> {
  const { data } = await supabase.from('app_config').select('value').eq('key', WITHDRAWAL_RATE_KEY).maybeSingle()
  return configNumber(data?.value)
}

/** Monnaie locale d'un pays (code ISO à 2 lettres), ou null si le pays n'a pas de devise configurée. */
export async function loadLocalCurrency(supabase: BrowserClient, countryCode: string | null | undefined): Promise<LocalCurrency | null> {
  const code = (countryCode ?? '').trim().toUpperCase()
  if (!code) return null
  const { data } = await supabase
    .from('country_currencies')
    .select('currency_code, currency_symbol, usd_rate, rounding_step')
    .ilike('country_code', code)
    .maybeSingle()
  return data && Number(data.usd_rate) > 0 ? data : null
}

/**
 * Montant en dollars converti et formaté dans la monnaie locale (en dollars si aucune devise).
 * Arrondi vers le bas : on n'annonce jamais plus que ce qui sera versé.
 */
export function formatUsdAsLocal(amountUsd: number, currency: LocalCurrency | null): string {
  const decimals = (value: number) => value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (!currency) return `${decimals(Math.floor(amountUsd * 100) / 100)} $`
  const local = amountUsd * Number(currency.usd_rate)
  const step = Number(currency.rounding_step)
  const symbol = currency.currency_symbol || currency.currency_code
  if (step > 0) return `${(Math.floor(local / step) * step).toLocaleString('fr-FR')} ${symbol}`
  return `${decimals(Math.floor(local * 100) / 100)} ${symbol}`
}
