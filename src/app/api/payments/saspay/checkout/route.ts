import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSaspayConfig } from '@/lib/saspay/api'
import { isSaspayOpenToAll, startSaspayCheckout } from '@/lib/saspay/payments'
import { toCountryCode } from '@/lib/utils/country'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 20

const NO_STORE = { 'Cache-Control': 'private, no-store' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * « Acheter » dans la boutique : crée le paiement (prix calculé par la base à partir de token_packs et
 * country_currencies) puis la page de paiement SasPay, et renvoie son adresse.
 * Le navigateur n'envoie que le pack choisi : le membre, son pays et le prix sont relus côté serveur.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })

  let packId: unknown = null
  try {
    packId = ((await request.json()) as { packId?: unknown })?.packId
  } catch {
    packId = null
  }
  if (typeof packId !== 'string' || !UUID.test(packId)) {
    return NextResponse.json({ error: 'pack_unavailable' }, { status: 400, headers: NO_STORE })
  }

  const config = getSaspayConfig()
  const admin = createAdminClient()
  if (!config.environment || !admin) {
    if (config.hasApiKey && !config.environment) console.error('[saspay] SASPAY_API_KEY ne commence ni par sk_test_ ni par sk_live_.')
    return NextResponse.json({ error: 'not_available' }, { status: 503, headers: NO_STORE })
  }

  // Avant le feu vert (« Paiement ouvert à tous les hommes » sur non), et toujours en mode test :
  // seuls les comptes admin paient (is_admin : rôle « admin »). La base refait le même contrôle dans saspay_create_payment.
  if (config.environment === 'sandbox' || !(await isSaspayOpenToAll(admin))) {
    const { data: isAdmin } = await supabase.rpc('is_admin')
    if (isAdmin !== true) {
      return NextResponse.json({ error: 'not_available' }, { status: 503, headers: NO_STORE })
    }
  }

  // Pays du profil, converti comme dans la boutique : la devise payée est celle affichée
  const { data: profile } = await supabase.from('profiles').select('country').eq('id', user.id).maybeSingle<{ country: string | null }>()

  const outcome = await startSaspayCheckout(admin, config.environment, {
    userId: user.id,
    email: user.email ?? null,
    packId,
    countryCode: toCountryCode(profile?.country),
  })

  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status, headers: NO_STORE })
  return NextResponse.json({ paymentId: outcome.paymentId, checkoutUrl: outcome.checkoutUrl }, { headers: NO_STORE })
}
