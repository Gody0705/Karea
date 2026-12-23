import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { formatPhone } from '@/lib/withdrawals'

/** Numéro WhatsApp du service client, réglable dans Admin › Réglages (app_config). */
export const SUPPORT_WHATSAPP_KEY = 'support_whatsapp'

/** Garde seulement les chiffres d'un numéro (« +243 81 234 » → « 24381234 »), ou null s'il est vide. */
export function whatsappDigits(value: unknown): string | null {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : ''
  return digits.length >= 6 ? digits : null
}

/** Numéro lisible : « +1 629 675 4179 » (indicatif +1), « +243 812 345 678 » (pays Mobile Money), sinon « +<chiffres> ». */
export function formatWhatsappNumber(digits: string): string {
  if (digits.length === 11 && digits.startsWith('1')) return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
  return formatPhone(`+${digits}`)
}

/** Lien qui ouvre la discussion WhatsApp du service client. */
export const whatsappHref = (digits: string) => `https://wa.me/${digits}`

/** Numéro du service client (chiffres seuls), ou null s'il n'est pas encore réglé. */
export async function fetchSupportWhatsapp(supabase: SupabaseClient<Database>): Promise<string | null> {
  const { data, error } = await supabase.from('app_config').select('value').eq('key', SUPPORT_WHATSAPP_KEY).maybeSingle()
  if (error) {
    console.error('[service client] Numéro indisponible :', error)
    return null
  }
  return whatsappDigits(data?.value)
}
