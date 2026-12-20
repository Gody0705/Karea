import type { MessageKey } from '@/lib/i18n/translate'
import type { FemaleTaskProgress } from '@/types/database'

/**
 * Tâches des femmes : tout est calculé et versé par le serveur (supabase/sql/taches_femmes.sql).
 * Le navigateur affiche le résultat de get_my_female_tasks et envoie seulement les réclamations
 * (claim_my_female_task, claim_all_my_female_tasks).
 */

/** Message à afficher pour une erreur renvoyée par les fonctions des tâches. */
export function femaleTaskErrorKey(error: unknown): MessageKey {
  const message = String((error as { message?: string } | null)?.message ?? error ?? '')
  if (message.includes('KAREA_VERIFICATION_REQUIRED')) return 'tasks.errorVerification'
  if (message.includes('KAREA_TASK_ALREADY_CLAIMED')) return 'tasks.errorAlreadyClaimed'
  if (message.includes('KAREA_TASK_NOT_COMPLETED')) return 'tasks.errorNotCompleted'
  if (message.includes('KAREA_TASK_NOT_FOUND')) return 'tasks.errorNotFound'
  if (message.includes('KAREA_WOMEN_ONLY')) return 'tasks.errorWomenOnly'
  if (message.includes('KAREA_AUTH_REQUIRED')) return 'tasks.errorAuth'
  return 'tasks.errorGeneric'
}

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

/** Intitulé d'une tâche avec l'objectif réglé dans l'admin (« Être en ligne 1 h dans la journée »). */
export function femaleTaskTitle(task: Pick<FemaleTaskProgress, 'task_key' | 'target' | 'min_call_seconds'>, t: Translate, formatNumber: (n: number) => string): string {
  switch (task.task_key) {
    case 'daily_online':
      return task.target % 60 === 0
        ? t('tasks.onlineHours', { hours: formatNumber(task.target / 60) })
        : t('tasks.onlineMinutes', { minutes: formatNumber(task.target) })
    case 'daily_calls': {
      const seconds = task.min_call_seconds ?? 60
      return seconds % 60 === 0
        ? t('tasks.callsMinutes', { count: formatNumber(task.target), minutes: formatNumber(seconds / 60) })
        : t('tasks.callsSeconds', { count: formatNumber(task.target), seconds: formatNumber(seconds) })
    }
    case 'daily_replies':
      return t('tasks.replies', { count: formatNumber(task.target) })
    case 'weekly_credits':
      return t('tasks.weekly', { count: formatNumber(task.target) })
  }
}

/** Petite explication sous l'intitulé. */
export const FEMALE_TASK_HINTS: Record<FemaleTaskProgress['task_key'], MessageKey> = {
  daily_online: 'tasks.onlineHint',
  daily_calls: 'tasks.callsHint',
  daily_replies: 'tasks.repliesHint',
  weekly_credits: 'tasks.weeklyHint',
}
