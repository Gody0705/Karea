import { createServerClient, DEFAULT_COOKIE_OPTIONS } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { Database } from '@/types/database'
import { ACCOUNT_BLOCKED_PATH, getAccountStatusForDevice } from '@/lib/account'
import { DEVICE_COOKIE } from '@/lib/device'
import {
  SESSION_COOKIE_STAMP_MIN_SECONDS_LEFT,
  SESSION_COOKIE_STAMP_PATH,
  isSessionCookieName,
} from '@/lib/auth/sessionCookies'
import { FORGOT_PASSWORD_PATH, NEW_PASSWORD_PATH } from '@/lib/auth/passwordReset'

const isPrefetchRequest = (request: NextRequest) =>
  request.headers.has('next-router-prefetch') || request.headers.get('purpose') === 'prefetch'

/**
 * Faut-il renvoyer les cookies de session depuis le serveur (voir src/lib/auth/sessionCookies.ts) ?
 * Oui à l'ouverture d'une page (pas pour les changements de page dans l'appli ni les préchargements),
 * et quand l'appli le demande juste après avoir rafraîchi la session.
 * Next.js retire l'en-tête « rsc » avant le proxy : un changement de page dans l'appli se reconnaît
 * à Sec-Fetch-Dest « empty » (ou, sur un ancien navigateur, à l'absence de « text/html » dans Accept).
 */
function shouldStampSessionCookies(request: NextRequest, pathname: string): boolean {
  if (request.method === 'POST') return pathname === SESSION_COOKIE_STAMP_PATH
  if (request.method !== 'GET' || isPrefetchRequest(request)) return false
  const dest = request.headers.get('sec-fetch-dest')
  if (dest) return dest === 'document'
  // Anciens navigateurs sans Sec-Fetch-Dest : une page HTML demandée directement
  return (request.headers.get('accept') ?? '').includes('text/html')
}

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

  // Vrai si Supabase a écrit de nouveaux cookies (session renouvelée ou effacée) pendant cette requête
  let sessionCookiesWritten = false

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          sessionCookiesWritten = true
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

  // Mêmes cookies de session, renvoyés par le serveur pour garder leur durée normale (Safari)
  if (user && !sessionCookiesWritten && shouldStampSessionCookies(request, pathname)) {
    // Lit seulement les cookies (getUser vient de vérifier la session) : aucun appel à Supabase
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const secondsLeft = (session?.expires_at ?? 0) - Date.now() / 1000
    if (secondsLeft > SESSION_COOKIE_STAMP_MIN_SECONDS_LEFT) {
      request.cookies
        .getAll()
        .filter((cookie) => isSessionCookieName(cookie.name))
        .forEach(({ name, value }) => supabaseResponse.cookies.set(name, value, DEFAULT_COOKIE_OPTIONS))
    }
  }

  // Toute redirection garde les cookies de session écrits par Supabase (session renouvelée ou effacée) :
  // sinon le navigateur garderait l'ancienne session.
  const withSessionCookies = (response: NextResponse) => {
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie))
    return response
  }

  const redirectTo = (target: string) => {
    const url = request.nextUrl.clone()
    url.pathname = target
    url.search = ''
    return withSessionCookies(NextResponse.redirect(url))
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
    pathname === FORGOT_PASSWORD_PATH || // « Mot de passe oublié » : ouverte sans compte
    pathname === NEW_PASSWORD_PATH || // Arrivée par le lien de l'e-mail (sans session) et message « lien expiré »
    pathname === '/api/country' || // Pays de la connexion, proposé à l'inscription (renvoie seulement un code pays)
    pathname === '/api/push/dispatch' || // Appelée par la base pour envoyer les notifications (aucune donnée reçue)
    pathname === '/api/messages/media-cleanup' || // Appelée par la base pour effacer les fichiers des messages effacés (aucune donnée reçue)
    pathname === '/api/payments/saspay/webhook' || // Appelée par SasPay : signature vérifiée par la route, statut revérifié chez SasPay
    pathname.startsWith('/_next') ||
    pathname.startsWith('/icons') ||
    pathname.includes('.')

  // Redirection des utilisateurs non connectés
  if (!user && !isAuthPage && !isAuthCallback && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return withSessionCookies(NextResponse.redirect(url))
  }

  // Redirection des utilisateurs connectés qui accèdent aux pages d'auth
  if (user && isAuthPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/discover'
    return withSessionCookies(NextResponse.redirect(url))
  }

  // Compte suspendu ou banni : plus d'accès à l'application, seulement à la page d'explication.
  // (Préchargements de liens ignorés ; si la migration n'est pas appliquée, la fonction n'existe pas : accès normal.)
  const isBlockedPage = pathname.startsWith(ACCOUNT_BLOCKED_PATH)
  if (user && !isPublic && !isAuthCallback && !isBlockedPage && !isPrefetchRequest(request)) {
    // Avec l'identifiant de l'appareil : un appareil bloqué lors d'un bannissement n'a plus accès
    const account = await getAccountStatusForDevice(supabase, request.cookies.get(DEVICE_COOKIE)?.value)
    if (account && account.status !== 'active') return redirectTo(ACCOUNT_BLOCKED_PATH)
  }

  return supabaseResponse
}
