/**
 * Cookies de session Supabase réécrits par le serveur.
 *
 * Safari (iPhone, Mac) limite à 7 jours les cookies écrits par la page elle-même (document.cookie).
 * Or l'appli réécrit les cookies de session chaque fois qu'elle rafraîchit la session (toutes les heures
 * d'utilisation, au retour au premier plan, à la connexion par e-mail) : sans rien d'autre, une personne
 * qui n'ouvre pas Karea pendant 7 jours serait déconnectée.
 * Un cookie envoyé par le serveur (en-tête Set-Cookie) garde sa durée normale (400 jours). Le proxy
 * renvoie donc les mêmes cookies, sans les changer, à l'ouverture d'une page et juste après chaque
 * rafraîchissement fait par l'appli (requête vers SESSION_COOKIE_STAMP_PATH).
 */

/** Appelée par l'appli après chaque écriture de la session dans le navigateur (le proxy fait le travail). */
export const SESSION_COOKIE_STAMP_PATH = '/api/auth/session-cookie'

/**
 * Pas de réécriture si la session expire dans moins de 5 minutes : l'appli pourrait la rafraîchir
 * au même moment, et la réponse remettrait l'ancienne.
 */
export const SESSION_COOKIE_STAMP_MIN_SECONDS_LEFT = 5 * 60

/** Cookie de session (`sb-<projet>-auth-token`, ou ses morceaux `.0`, `.1`…), pas le cookie de connexion Google. */
const SESSION_COOKIE_NAME = /^sb-[^.]+-auth-token(\.\d+)?$/

export function isSessionCookieName(name: string): boolean {
  return SESSION_COOKIE_NAME.test(name)
}
