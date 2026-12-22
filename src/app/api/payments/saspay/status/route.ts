import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSaspayConfig } from '@/lib/saspay/api'
import { syncPaymentTransaction } from '@/lib/saspay/payments'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 15

const NO_STORE = { 'Cache-Control': 'private, no-store' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Suivi d'un paiement au retour dans la boutique (« Paiement en cours… » puis « Tokens ajoutés »).
 * Le membre ne voit que SON paiement. Si le paiement attend encore, le serveur demande à SasPay quelle
 * transaction lui est rattachée et l'enregistre : le webhook la retrouve alors tout de suite.
 * Cette route ne crédite JAMAIS : seul le webhook vérifié crédite.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: NO_STORE })

  let paymentId: unknown = null
  try {
    paymentId = ((await request.json()) as { paymentId?: unknown })?.paymentId
  } catch {
    paymentId = null
  }
  if (typeof paymentId !== 'string' || !UUID.test(paymentId)) {
    return NextResponse.json({ error: 'not_found' }, { status: 404, headers: NO_STORE })
  }

  const { data: payment, error } = await supabase.rpc('get_my_saspay_payment', { p_payment_id: paymentId })
  if (error) return NextResponse.json({ error: 'error' }, { status: 500, headers: NO_STORE })
  if (!payment) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: NO_STORE })

  if (payment.status === 'pending' || payment.status === 'failed') {
    const config = getSaspayConfig()
    const admin = createAdminClient()
    if (config.environment && admin) {
      const { data: row } = await admin
        .from('saspay_payments')
        .select('id, status, checkout_session_id, transaction_id')
        .eq('id', paymentId)
        .eq('user_id', user.id)
        .maybeSingle()
      if (row) await syncPaymentTransaction(admin, row)
    }
  }

  return NextResponse.json({ payment }, { headers: NO_STORE })
}
