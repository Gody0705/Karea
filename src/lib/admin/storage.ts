import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Retire des fichiers du stockage avec la session de l'admin (politique « Admin : suppression des
 * fichiers de profil »). Renvoie le nombre de lots en échec (les fichiers restent alors orphelins,
 * sans être affichés nulle part).
 */
export async function removeStorageFiles(
  supabase: SupabaseClient<Database>,
  files: Partial<Record<'profile-photos' | 'avatars' | 'verification-selfies', string[]>>
): Promise<number> {
  let failures = 0
  for (const [bucket, paths] of Object.entries(files)) {
    const clean = (paths ?? []).filter(Boolean)
    if (clean.length === 0) continue
    try {
      const { error } = await supabase.storage.from(bucket).remove(clean)
      if (error) failures++
    } catch {
      failures++
    }
  }
  return failures
}
