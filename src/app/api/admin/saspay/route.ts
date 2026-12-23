import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin'
import { describeSaspayError, getMyRates, getSaspayConfig, getWebhookUrl, type SaspayNetworkRate } from '@/lib/saspay/api'
import type { AdminSaspayStatus } from '@/lib/saspay/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

const NO_STORE = { 'Cache-Control': 'private, no-store' }

/**
 * Ancien verrou « admins seulement » encore actif dans la base : la clé provisoire saspay_open_to_all existe
 * et ne vaut pas oui (paiements_saspay.sql pas ré-exécuté). La base refuse alors les autres hommes.
 */
async function hasOldAdminLock(admin: AdminClient): Promise<boolean> {
  const { data, error } = await admin.from('app_config').select('value').eq('key', 'saspay_open_to_all').maybeSingle<{ value: unknown }>()
  if (error || !data) return false
  return data.value !== true && data.value !== 'true'
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null)

/**
 * Admin › Réglages « SasPay » : mode (test ou réel), présence de la clé et du secret (jamais leur valeur),
 * adresse du webhook à créer dans SasPay, et réseaux d'encaissement ouverts sur le compte.
 * Réservé au rôle admin (is_admin), comme tout le tableau de bord.
 */
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return NextResponse.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE })

  const config = getSaspayConfig()
  const admin = createAdminClient()
  const status: AdminSaspayStatus = {
    environment: config.environment,
    hasApiKey: config.hasApiKey,
    hasWebhookSecret: config.hasWebhookSecret,
    hasServiceKey: !!admin,
    oldAdminLock: admin ? await hasOldAdminLock(admin) : false,
    webhookUrl: getWebhookUrl(),
    check: 'not_configured',
    networks: [],
  }

  if (config.environment) {
    const rates = await getMyRates()
    if (rates.ok) {
      const list: SaspayNetworkRate[] = Array.isArray(rates.data) ? rates.data : []
      status.check = 'ok'
      status.networks = list
        .filter((r) => r && r.payin?.available)
        .map((r) => {
          const tier = Array.isArray(r.payin?.tiers) ? r.payin?.tiers?.[0] : undefined
          return {
            country_code: str(r.country_code) ?? '',
            country_name: str(r.country_name),
            currency: str(r.currency),
            network_code: str(r.network_code) ?? '',
            network_name: str(r.network_name),
            otp_required: !!r.payin?.otp_required,
            fee_percent: str(tier?.percent),
            fee_fixed: str(tier?.fixed),
            fee_charge_mode: str(tier?.fee_charge_mode),
          }
        })
        .sort((a, b) => a.country_code.localeCompare(b.country_code) || a.network_code.localeCompare(b.network_code))
    } else {
      console.error(describeSaspayError('Vérification de la configuration', rates))
      status.check =
        rates.kind === 'unauthorized' || rates.kind === 'forbidden' || rates.kind === 'rate_limited'
          ? rates.kind
          : rates.kind === 'network' || rates.kind === 'server'
            ? 'unreachable'
            : 'error'
    }
  }

  return NextResponse.json(status, { headers: NO_STORE })
}
