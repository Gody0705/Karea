import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ProfileVisitor } from '@/types/database'

/**
 * Visiteurs du profil (supabase/sql/visiteurs_profil.sql).
 * La base décide seule si une visite compte (homme ↔ femme, pas soi-même, pas un administrateur…).
 */

/** Note « je viens de voir ce profil ». Sans effet si la visite ne compte pas ; une erreur est seulement notée. */
export function recordProfileVisit(supabase: SupabaseClient<Database>, visitedId: string): void {
  supabase
    .rpc('record_profile_visit', { p_visited: visitedId })
    .then(({ error }) => {
      if (error) console.error('[visiteurs] Visite non enregistrée :', error)
    })
}

/** Mes visiteurs, les plus récents d'abord, et leur nombre total. */
export async function fetchMyVisitors(
  supabase: SupabaseClient<Database>,
  limit = 50
): Promise<{ visitors: ProfileVisitor[]; total: number }> {
  const { data, error } = await supabase.rpc('get_my_profile_visitors', { p_limit: limit })
  if (error) throw error
  const visitors = (data ?? []) as ProfileVisitor[]
  return { visitors, total: visitors.length > 0 ? Number(visitors[0].total_count) || visitors.length : 0 }
}
