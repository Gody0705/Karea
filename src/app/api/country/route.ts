import { NextResponse, type NextRequest } from 'next/server'
import { isCountryCode } from '@/lib/utils/country'

// Lu à chaque visite (jamais mis en cache) : le pays dépend de la connexion de la personne
export const dynamic = 'force-dynamic'

/**
 * Pays de la connexion, proposé en premier à l'inscription. Donné par Vercel (en-tête
 * x-vercel-ip-country, calculé à partir de l'adresse IP) : seul le code du pays est renvoyé,
 * rien n'est enregistré. Ouvert sans compte (page /register). null hors de Vercel (en local).
 */
export function GET(request: NextRequest) {
  const raw = request.headers.get('x-vercel-ip-country')?.trim().toUpperCase() ?? ''
  return NextResponse.json({ country: isCountryCode(raw) ? raw : null }, { headers: { 'Cache-Control': 'private, no-store' } })
}
