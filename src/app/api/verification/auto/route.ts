import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { runAutoVerification } from '@/lib/autoVerification'

// sharp a besoin de Node.js ; les deux appels à Face++ (visages puis comparaison) prennent quelques secondes,
// plus quelques secondes d'attente si Face++ est saturé (compte gratuit)
export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * Vérification automatique du selfie que la membre connectée vient d'envoyer.
 * La membre est identifiée par sa session (cookie) : elle ne peut lancer que SA propre analyse,
 * une seule fois par selfie, et n'envoie aucune donnée (tout est relu côté serveur).
 * Répond toujours 200 avec { result } sauf sans session : une panne du service de reconnaissance ne casse jamais la page.
 */
export async function POST() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ result: 'unauthorized' }, { status: 401 })
  }

  const result = await runAutoVerification(user.id)
  return NextResponse.json({ result }, { headers: { 'Cache-Control': 'no-store' } })
}
