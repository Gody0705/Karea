import {
  isAuthApiError,
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  isAuthWeakPasswordError,
} from '@supabase/supabase-js'

/**
 * « Mot de passe oublié » (pages /mot-de-passe-oublie et /nouveau-mot-de-passe).
 *
 * Le lien de l'e-mail mène à /nouveau-mot-de-passe?token_hash=…&type=recovery (modèle d'e-mail « Reset password »
 * de Supabase, voir CLAUDE.md). Le lien n'est utilisé qu'au moment où la personne enregistre son nouveau mot de passe :
 * une messagerie qui ouvre les liens toute seule pour les contrôler ne peut donc pas le « consommer » avant elle,
 * et il marche sur n'importe quel appareil.
 */

export const FORGOT_PASSWORD_PATH = '/mot-de-passe-oublie'
export const NEW_PASSWORD_PATH = '/nouveau-mot-de-passe'

/** Longueur minimale du nouveau mot de passe (demandée par l'équipe Karea). */
export const NEW_PASSWORD_MIN_LENGTH = 8

/**
 * Attente entre deux demandes, en secondes, affichée sur le bouton « Renvoyer un lien ».
 * Le vrai blocage est fait par Supabase, côté serveur : un e-mail au plus par adresse pendant
 * « Minimum interval between emails being sent » (60 s par défaut, réglage SMTP de Supabase).
 */
export const PASSWORD_RESET_RESEND_SECONDS = 60

/** E-mail déjà tapé sur la page de connexion, repris sur « Mot de passe oublié » (onglet seulement). */
export const RESET_EMAIL_HANDOFF_KEY = 'karea_reset_email'

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/**
 * Envoi du lien : seule une panne de connexion est montrée à la personne.
 * Tout le reste (adresse inconnue, envoi trop rapproché, quota d'e-mails atteint, panne d'envoi chez Supabase)
 * affiche le même message, pour ne jamais révéler si un compte existe.
 */
export function isResetNetworkError(error: unknown): boolean {
  if (isAuthRetryableFetchError(error)) return true
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  return message.includes('failed to fetch') || message.includes('network')
}

export type NewPasswordProblem = 'link' | 'same' | 'weak' | 'network' | 'generic'

/** Erreur de Supabase pendant l'enregistrement du nouveau mot de passe → message clair (jamais le texte technique). */
export function classifyNewPasswordError(error: unknown): NewPasswordProblem {
  if (isResetNetworkError(error)) return 'network'
  if (isAuthSessionMissingError(error)) return 'link'
  if (isAuthWeakPasswordError(error)) return 'weak'
  if (isAuthApiError(error)) {
    if (error.code === 'same_password') return 'same'
    if (error.code === 'weak_password') return 'weak'
    if (
      error.code === 'otp_expired' ||
      error.code === 'session_not_found' ||
      error.code === 'session_expired' ||
      error.code === 'user_not_found' ||
      error.status === 401 ||
      error.status === 403
    ) {
      return 'link'
    }
  }
  return 'generic'
}
