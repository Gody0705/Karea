import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { MessageKey } from '@/lib/i18n/translate'

/**
 * Parrainage (femmes : parrainage_femmes.sql ; hommes : parrainage_hommes.sql) : tout est vérifié et calculé par le serveur.
 * Le navigateur garde seulement le code reçu avec le lien d'invitation, jusqu'à la création du profil :
 * le serveur le lit une seule fois, dans les métadonnées du compte (« invite_code »), à ce moment-là.
 */

/** Clé des métadonnées du compte lue par le serveur à la création du profil. */
export const INVITE_CODE_METADATA_KEY = 'invite_code'

// Code reçu avec le lien (…/installer?code=XXXXXX), en attente de l'inscription.
// localStorage : survit à l'installation de Karea sur Android, à la redirection Google et au lien de confirmation.
const STORAGE_KEY = 'karea_invite_code'
// Au-delà, le code est considéré comme oublié (appareil prêté, lien ancien).
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** Code tel que saisi (espaces, tirets, minuscules) → forme enregistrée, ou '' s'il n'a pas la bonne forme. */
export function normalizeInviteCode(raw: string | null | undefined): string {
  const code = (raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return /^[A-Z0-9]{4,12}$/.test(code) ? code : ''
}

export function readPendingInviteCode(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return ''
    const { code, savedAt } = JSON.parse(raw) as { code?: unknown; savedAt?: unknown }
    const normalized = typeof code === 'string' ? normalizeInviteCode(code) : ''
    if (!normalized || typeof savedAt !== 'number' || Date.now() - savedAt > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return ''
    }
    return normalized
  } catch {
    return ''
  }
}

/** Garde le code (ou l'efface s'il est vide ou invalide). */
export function savePendingInviteCode(raw: string) {
  try {
    const code = normalizeInviteCode(raw)
    if (code) localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() }))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Stockage indisponible (navigation privée) : le code reste à taper à l'inscription.
  }
}

export function clearPendingInviteCode() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Rien à nettoyer
  }
}

/** Code reçu dans l'adresse de la page (…?code=XXXXXX), '' s'il n'y en a pas. */
export function inviteCodeFromLocation(): string {
  try {
    return normalizeInviteCode(new URLSearchParams(window.location.search).get('code'))
  } catch {
    return ''
  }
}

/**
 * Juste avant la création du profil (onboarding) : place le code en attente dans les métadonnées du
 * compte, pour une inscription Google (l'inscription par e-mail l'y a déjà mis). Ne bloque jamais.
 */
export async function attachPendingInviteCode(supabase: SupabaseClient, user: User): Promise<void> {
  if (normalizeInviteCode(user.user_metadata?.[INVITE_CODE_METADATA_KEY] as string | undefined)) return
  const code = readPendingInviteCode()
  if (!code) return
  const { error } = await supabase.auth.updateUser({ data: { [INVITE_CODE_METADATA_KEY]: code } })
  if (error) console.error('[parrainage] Code d’invitation non joint au compte :', error.message)
}

/** Lien d'invitation d'une marraine ou d'un parrain (page « Installer Karea » avec son code). */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/installer?code=${encodeURIComponent(code)}`
}

/** Message à afficher pour une erreur renvoyée par les fonctions du parrainage. */
export function inviteErrorKey(error: unknown): MessageKey {
  const message = String((error as { message?: string } | null)?.message ?? error ?? '')
  if (message.includes('KAREA_WOMEN_ONLY')) return 'invite.errorWomenOnly'
  if (message.includes('KAREA_AUTH_REQUIRED')) return 'invite.errorAuth'
  return 'invite.errorGeneric'
}
