import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Appelée par l'appli juste après avoir écrit la session dans le navigateur (SessionCookieKeeper).
 * Le travail est fait avant, par le proxy (src/lib/supabase/middleware.ts) : il renvoie les mêmes cookies
 * de session dans cette réponse, pour que Safari leur garde leur durée normale (voir src/lib/auth/sessionCookies.ts).
 * Rien n'est lu ni enregistré ici.
 */
export function POST() {
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } })
}
