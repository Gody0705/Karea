import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, ReportReason } from '@/types/database'
import type { MessageKey } from '@/lib/i18n/translate'

export const REPORT_REASONS: ReportReason[] = ['nudity', 'harassment', 'fake_profile', 'minor', 'scam', 'other']
export const REPORT_DETAILS_MAX = 1000

/** Diffusé par l'écran d'appel quand un appel se termine (pour proposer de signaler). */
export const CALL_ENDED_EVENT = 'karea:call-ended'

export interface CallEndedDetail {
  partnerId: string
  partnerName: string
  sessionId: string
  /** L'appel a réellement eu lieu (décroché) */
  connected: boolean
}

export interface ReportInput {
  reporterId: string
  reportedId: string
  reason: ReportReason
  details?: string | null
  callSessionId?: string | null
}

/** Envoie un signalement (RLS : en son nom uniquement ; statut et contrôles forcés par la base). */
export async function submitReport(supabase: SupabaseClient<Database>, input: ReportInput): Promise<void> {
  const details = input.details?.trim() || null
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.reporterId,
    reported_id: input.reportedId,
    reason: input.reason,
    details: details ? details.slice(0, REPORT_DETAILS_MAX) : null,
    call_session_id: input.callSessionId ?? null,
  })
  if (error) throw error
}

/** Message d'erreur traduit pour un échec d'envoi. */
export function reportErrorKey(error: unknown): MessageKey {
  const message = String((error as { message?: string })?.message ?? error ?? '')
  if (message.includes('KAREA_REPORT_DUPLICATE')) return 'report.errorDuplicate'
  if (message.includes('KAREA_REPORT_RATE_LIMIT')) return 'report.errorRateLimit'
  if (message.includes('KAREA_REPORT_DETAILS_REQUIRED')) return 'report.errorDetails'
  return 'report.errorGeneric'
}
