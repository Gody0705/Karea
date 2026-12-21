import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { Database } from '@/types/database'
import { ACCOUNT_BLOCKED_PATH, getAccountStatusForDevice } from '@/lib/account'
import { DEVICE_COOKIE } from '@/lib/device'

/**
 * Met à jour la session utilisateur et gère la protection des routes
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('votre-projet')) {
    return supabaseResponse
  }

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname

  // Redirection qui conserve les cookies de session rafraîchis par Supabase
  const redirectTo = (target: string) => {
    const url = request.nextUrl.clone()
    url.pathname = target
    url.search = ''
    const response = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    return response
  }

  // Tableau de bord d'administration : réservé aux comptes de la table admin_users
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    if (!user) return redirectTo('/')
    const { data: isAdmin, error } = await supabase.rpc('is_admin')
    if (error || isAdmin !== true) return redirectTo('/')
    return supabaseResponse
  }

  const isAuthPage = pathname.startsWith('/login') || pathname.startsWith('/register')
  const isAuthCallback = pathname.startsWith('/auth/callback')
  const isPublic =
    pathname === '/' ||
    pathname.startsWith('/legal') || // Conditions d'utilisation et confidentialité : lisibles sans compte
    pathname === '/installer' || // Page « Installer Karea » des liens de pub : ouverte sans compte
    pathname === '/api/country' || // Pays de la connexion, proposé à l'inscription (renvoie seulement un code pays)
    pathname === '/api/push/dispatch' || // Appelée par la base pour envoyer les notifications (aucune donnée reçue)
    pathname === '/api/messages/media-cleanup' || // Appelée par la base pour effacer les fichiers des messages effacés (aucune donnée reçue)
    pathname.startsWith('/_next') ||
    pathname.startsWith('/icons') ||
    pathname.includes('.')

  // Redirection des utilisateurs non connectés
  if (!user && !isAuthPage && !isAuthCallback && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Redirection des utilisateurs connectés qui accèdent aux pages d'auth
  if (user && isAuthPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/discover'
    return NextResponse.redirect(url)
  }

  // Compte suspendu ou banni : plus d'accès à l'application, seulement à la page d'explication.
  // (Préchargements de liens ignorés ; si la migration n'est pas appliquée, la fonction n'existe pas : accès normal.)
  const isBlockedPage = pathname.startsWith(ACCOUNT_BLOCKED_PATH)
  const isPrefetch = request.headers.has('next-router-prefetch') || request.headers.get('purpose') === 'prefetch'
  if (user && !isPublic && !isAuthCallback && !isBlockedPage && !isPrefetch) {
    // Avec l'identifiant de l'appareil : un appareil bloqué lors d'un bannissement n'a plus accès
    const account = await getAccountStatusForDevice(supabase, request.cookies.get(DEVICE_COOKIE)?.value)
    if (account && account.status !== 'active') return redirectTo(ACCOUNT_BLOCKED_PATH)
  }

  return supabaseResponse
}
