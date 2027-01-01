/**
 * Nouveaux hommes : minute d'appel offerte, messages d'accueil des femmes et bandeau « bio » du profil.
 * Tout est décidé par le serveur (minute_offerte_hommes.sql, messages_accueil_femmes.sql) : l'appli lit,
 * affiche et transmet, sans aucun calcul de droit, de prix ni de plafond dans le navigateur.
 */
import type { createClient } from '@/lib/supabase/client'
import type { MyFreeCall, MyWelcomeMessage, ProfileMissing, WelcomeDeliveryResult } from '@/types/database'

type BrowserClient = ReturnType<typeof createClient>

// ---------------------------------------------------------------------------
// Minute d'appel offerte
// ---------------------------------------------------------------------------

/** Annoncé par AccountGuard quand l'appareil est enregistré : la minute offerte peut devenir disponible */
export const DEVICE_REGISTERED_EVENT = 'karea:device-registered'

/** Refus du serveur : cette femme a déjà offert toutes ses minutes aujourd'hui (l'homme en choisit une autre) */
export function isFreeCallWomanLimitError(message: string | null | undefined): boolean {
  return typeof message === 'string' && message.includes('KAREA_FREE_CALL_WOMAN_LIMIT')
}

/** Refus habituel du serveur quand l'homme ne peut pas payer la première minute (ni minute offerte) */
export function isInsufficientBalanceError(message: string | null | undefined): boolean {
  return typeof message === 'string' && message.includes('Solde insuffisant')
}

/** Lecture de get_my_free_call ; null si la lecture échoue (l'appli se comporte alors comme avant) */
export async function fetchMyFreeCall(supabase: BrowserClient): Promise<MyFreeCall | null> {
  try {
    const { data, error } = await supabase.rpc('get_my_free_call')
    if (error || !data || typeof data !== 'object') return null
    return {
      available: data.available === true,
      minutes: Number.isFinite(Number(data.minutes)) ? Math.max(0, Math.floor(Number(data.minutes))) : 0,
      reason: data.reason ?? 'not_eligible',
    }
  } catch {
    return null
  }
}

/** Minutes offertes dans cet appel (0 si aucune ou si la lecture échoue) */
export async function fetchCallFreeMinutes(supabase: BrowserClient, sessionId: string): Promise<number> {
  try {
    const { data, error } = await supabase.rpc('get_my_call_free_minutes', { p_session_id: sessionId })
    if (error) return 0
    const n = Number(data)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

/** Bandeau de la Galerie fermé pendant cette visite (il revient à la prochaine ouverture tant que la minute reste) */
export const FREE_CALL_BANNER_CLOSED_KEY = 'karea_free_call_banner_closed'

// ---------------------------------------------------------------------------
// Message d'accueil des femmes
// ---------------------------------------------------------------------------

export const WELCOME_MESSAGE_MIN_LENGTH = 2
/** Repli si le serveur ne donne pas sa limite (il la contrôle toujours lui-même) */
export const WELCOME_MESSAGE_MAX_LENGTH = 200

/** Même nettoyage que le serveur : espaces et retours à la ligne ramenés à un seul espace */
export function normalizeWelcomeMessage(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export type WelcomeSaveError = 'contact' | 'length' | 'generic'

/** Refus du serveur traduit en message clair (jamais le texte technique) */
export function classifyWelcomeSaveError(message: string | null | undefined): WelcomeSaveError {
  if (typeof message !== 'string') return 'generic'
  if (message.includes('KAREA_CONTACT_BLOCKED')) return 'contact'
  if (message.includes('KAREA_INVALID_VALUE')) return 'length'
  return 'generic'
}

export async function fetchMyWelcomeMessage(supabase: BrowserClient): Promise<MyWelcomeMessage | null> {
  try {
    const { data, error } = await supabase.rpc('get_my_welcome_message')
    if (error || !data || typeof data !== 'object') return null
    return data
  } catch {
    return null
  }
}

/** Ce que le bandeau du profil propose de remplir en premier (la bio d'abord si les deux manquent) */
export function profileCompletionTarget(missing: ProfileMissing | null | undefined): 'bio' | 'welcome' | null {
  if (missing === 'bio' || missing === 'both') return 'bio'
  if (missing === 'welcome') return 'welcome'
  return null
}

/** « Modifier mon profil » avec la case de la bio déjà ouverte */
export const PROFILE_EDIT_BIO_PATH = '/profile/edit?edit=bio'
/** Profil avec la carte du message d'accueil déjà ouverte */
export const PROFILE_WELCOME_PATH = '/profile?edit=welcome'

// ---------------------------------------------------------------------------
// Réception des messages d'accueil (nouvel homme)
// ---------------------------------------------------------------------------

/** Réponses définitives : plus besoin de redemander sur cet appareil */
const WELCOME_STOP_REASONS = new Set(['done', 'window_over', 'not_new', 'not_male'])

export const WELCOME_RETRY_MS = 3 * 60_000
const WELCOME_OFF_RETRY_MS = 30 * 60_000
const WELCOME_AFTER_DELIVERY_MS = 60_000

export function welcomeStopKey(userId: string): string {
  return `karea_welcome_stop:${userId}`
}

/**
 * Délai avant de redemander au serveur, ou null pour ne plus redemander (réponse définitive).
 * Le serveur décide seul des vagues et des femmes choisies : ce délai évite seulement des demandes inutiles.
 */
export function welcomeNextCheckMs(result: WelcomeDeliveryResult | null, now = Date.now()): number | null {
  if (!result) return WELCOME_RETRY_MS
  if (WELCOME_STOP_REASONS.has(result.reason)) return null
  if (result.reason === 'wait') {
    const next = result.next_at ? Date.parse(result.next_at) : Number.NaN
    return Number.isFinite(next) ? Math.max(5_000, next - now + 2_000) : WELCOME_RETRY_MS
  }
  if (result.reason === 'ok') return WELCOME_AFTER_DELIVERY_MS
  if (result.reason === 'off') return WELCOME_OFF_RETRY_MS
  return WELCOME_RETRY_MS
}
