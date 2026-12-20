'use client'

import { PhoneMissed, Video } from 'lucide-react'
import type { Message } from '@/types/database'
import type { Translator } from '@/lib/i18n/translate'
import { useI18n } from '@/components/i18n/I18nProvider'

type CallLogMessage = Pick<Message, 'content' | 'call_duration_seconds'>

/** Durée lisible dans la langue de l’appli : « 4 min 33 » ou « 45 s ». */
export function formatCallDuration(totalSeconds: number, t: Translator): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  if (total < 60) return t('call.durationSec', { s: total })
  return t('call.durationMinSec', { m: Math.floor(total / 60), s: String(total % 60).padStart(2, '0') })
}

/** Appel décroché : la base enregistre sa durée. Sans durée, c’est un appel manqué, refusé ou occupé. */
function isAnsweredCall(message: CallLogMessage): boolean {
  return typeof message.call_duration_seconds === 'number'
}

/**
 * Texte d’une ligne d’appel ajoutée par la base à la fin d’un appel
 * (supabase/sql/journal_appels_conversation.sql) : « Appel vidéo · 4 min 33 » ou « Appel manqué ».
 */
export function callLogLabel(message: CallLogMessage, t: Translator): string {
  if (isAnsweredCall(message)) {
    return t('call.logVideo', { duration: formatCallDuration(message.call_duration_seconds as number, t) })
  }
  // Texte enregistré par la base (en français) si la durée n’a pas été lue
  return message.content === 'Appel manqué' ? t('call.logMissed') : message.content
}

/** Ligne centrée dans la discussion, comme sur WhatsApp. */
export function CallLogLine({ message, time }: { message: CallLogMessage; time: string }) {
  const { t } = useI18n()
  const answered = isAnsweredCall(message)
  const missed = !answered && message.content === 'Appel manqué'

  return (
    <div className="my-1.5 flex justify-center" data-testid="call-log-line">
      <div className="inline-flex max-w-[85%] items-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-1.5 text-[11px] shadow-sm">
        {missed ? (
          <PhoneMissed className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden />
        ) : (
          <Video className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
        )}
        <span className={`font-semibold ${missed ? 'text-rose-500' : 'text-[var(--app-text-primary)]'}`}>
          {callLogLabel(message, t)}
        </span>
        <span className="text-[10px] text-[var(--app-text-muted)]">{time}</span>
      </div>
    </div>
  )
}
