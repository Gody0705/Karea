import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Client Supabase « service » (clé secrète SUPABASE_SERVICE_ROLE_KEY) : UNIQUEMENT côté serveur.
 *
 * Il ignore les règles d'accès de la base : n'est utilisé que par la vérification automatique des
 * selfies, pour lire le selfie privé et enregistrer une décision que la membre ne peut pas falsifier,
 * et par la traduction des messages, pour lire et enregistrer les traductions (tables fermées aux membres).
 * La clé n'a pas de préfixe NEXT_PUBLIC_ : elle n'est jamais envoyée au navigateur.
 *
 * Renvoie null si la clé n'est pas configurée (la demande reste alors en vérification manuelle).
 */
export function createAdminClient() {
  if (typeof window !== 'undefined') {
    throw new Error('createAdminClient ne doit jamais être appelé dans le navigateur.')
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !serviceKey) return null

  return createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>
