import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { runWelcomeBonusCheck } from '@/lib/welcomeBonus'

// sharp a besoin de Node.js ; quatre appels à Face++ (empreinte, recherche, ajout à la liste),
// plus quelques secondes d'attente si Face++ est saturé (compte gratuit)
export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * Bonus de bienvenue de la femme connectée : contrôle de son visage s'il est en attente, puis son bonus.
 * Identifiée par sa session (cookie) : elle ne contrôle que SON bonus et n'envoie aucune donnée.
 * Répond { bonus } (crédits seulement, jamais de dollars), même si Face++ est en panne (le bonus reste alors
 * en attente) ; 401 sans session.
 */
export async function POST() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ bonus: null }, { status: 401 })
  }

  const bonus = await runWelcomeBonusCheck(user.id)
  return NextResponse.json({ bonus }, { headers: { 'Cache-Control': 'no-store' } })
}
