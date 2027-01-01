import type { createClient } from '@/lib/supabase/client'
import type { Profile } from '@/types/database'

type Client = ReturnType<typeof createClient>

/**
 * Sécurité des profils (2027-01-01).
 *
 * Un membre ne lit des AUTRES que les colonnes utiles ci-dessous : jamais leur solde (token_balance), leurs gains
 * (earned_tokens), leur date de naissance (birthdate) ni is_available_for_random. Même liste que le verrou
 * `supabase/sql/securite_profils_2_verrou.sql` (droits de lecture colonne par colonne) : les changer ensemble.
 *
 * - Profil d'une autre personne : `.select(PUBLIC_PROFILE_COLUMNS)`, jamais `select('*')` (refusé après le verrou).
 * - Mon profil complet (solde, gains, date de naissance) : `fetchMyProfile`, fonction `get_my_profile()` du serveur.
 * - Âge d'une autre personne : `fetchProfileAge`, fonction `get_profile_age()` (jamais sa date de naissance).
 * - Temps réel : `mergeProfileUpdate` complète le profil déjà affiché sans effacer ce que le message ne contient pas.
 */
export const PUBLIC_PROFILE_COLUMNS =
  'id, gender, first_name, bio, city, country, avatar_url, interests, status, in_call, last_seen_at, price_per_minute, accepts_video_calls, is_verified, is_karea_pick, is_profile_completed, account_status, suspended_until, created_at, updated_at'

export const PUBLIC_PROFILE_COLUMN_LIST: readonly string[] = PUBLIC_PROFILE_COLUMNS.split(', ')

/** Colonnes lisibles seulement par la personne elle-même (get_my_profile) et par l'équipe (fonctions admin). */
export type PrivateProfileColumn = 'token_balance' | 'earned_tokens' | 'birthdate' | 'is_available_for_random'

/** Profil d'une autre personne, tel qu'un membre peut le lire. */
export type PublicProfile = Omit<Profile, PrivateProfileColumn>

const PUBLIC_KEYS: ReadonlySet<string> = new Set(PUBLIC_PROFILE_COLUMN_LIST)

/** Seulement les colonnes publiques d'un profil (message du temps réel, ligne reçue d'ailleurs). */
export function pickPublicFields(row: Record<string, unknown> | null | undefined): Partial<PublicProfile> {
  const out: Record<string, unknown> = {}
  if (!row) return out
  for (const [key, value] of Object.entries(row)) {
    if (PUBLIC_KEYS.has(key) && value !== undefined) out[key] = value
  }
  return out as Partial<PublicProfile>
}

/**
 * Profil déjà affiché + champs reçus en direct. Un champ absent du message (colonne que le temps réel ne donne pas)
 * garde sa valeur : rien n'est effacé. `publicOnly` : profil d'une autre personne, seules les colonnes publiques
 * sont reprises (jamais un solde ou une date de naissance, même si un message en contenait).
 */
export function mergeProfileUpdate<T extends object>(
  prev: T,
  payload: Record<string, unknown> | null | undefined,
  { publicOnly = false }: { publicOnly?: boolean } = {}
): T {
  if (!payload) return prev
  const changes: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(publicOnly ? pickPublicFields(payload) : payload)) {
    if (value !== undefined) changes[key] = value
  }
  return Object.keys(changes).length ? ({ ...prev, ...changes } as T) : prev
}

/**
 * Mon profil complet, lu par le serveur (`get_my_profile()` : la personne connectée, et seulement elle).
 * Réponse lue comme une liste (une ligne au plus), sans `.maybeSingle()`. `userId` : le compte attendu ;
 * une ligne d'un autre compte (session changée entre-temps) est ignorée.
 */
export async function fetchMyProfile(
  supabase: Client,
  userId?: string | null
): Promise<{ data: Profile | null; error: unknown }> {
  const { data, error } = await supabase.rpc('get_my_profile')
  if (error) return { data: null, error }
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as Profile[]
  const mine = rows.find((row) => !userId || row.id === userId) ?? null
  return { data: mine, error: null }
}

/** Âge d'une personne (années révolues, date de Kinshasa), calculé par le serveur ; null si inconnu ou caché. */
export async function fetchProfileAge(supabase: Client, profileId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('get_profile_age', { p_profile_id: profileId })
  if (error || typeof data !== 'number' || !Number.isFinite(data)) return null
  return data
}
