/**
 * Charte des créatrices (supabase/sql/charte_createurs.sql) : première partie des Conditions d'utilisation,
 * acceptée à l'inscription avec la case « J'accepte les Conditions d'utilisation et la Charte des créatrices ».
 * Elle ne bloque aucun appel. Les femmes déjà inscrites sont marquées comme l'ayant acceptée ; l'appli leur
 * montre une seule fois la fenêtre d'information « Nos règles évoluent » (CreatorCharterNotice).
 */
import type { createClient } from '@/lib/supabase/client'
import type { CreatorCharterStatus } from '@/types/database'

type BrowserClient = ReturnType<typeof createClient>

/** État de la personne connectée, ou null si la base ne répond pas (aucune fenêtre dans ce cas). */
export async function loadMyCreatorCharter(supabase: BrowserClient): Promise<CreatorCharterStatus | null> {
  const { data, error } = await supabase.rpc('get_my_creator_charter')
  if (error) {
    console.warn('[charte] Lecture impossible :', error.message)
    return null
  }
  return data ?? null
}

/** « J'ai compris » : la fenêtre d'information ne revient plus sur ce compte. */
export async function markCreatorCharterNoticeSeen(supabase: BrowserClient): Promise<void> {
  const { error } = await supabase.rpc('mark_my_creator_charter_notice_seen')
  if (error) console.warn('[charte] « Vue » non enregistrée :', error.message)
}
