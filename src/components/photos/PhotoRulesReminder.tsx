'use client'

import { ShieldAlert } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'

/** Rappel affiché là où l'on ajoute une photo : photos correctes, pas de lingerie ni de nudité. */
export function PhotoRulesReminder({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  return (
    <p
      role="note"
      className={`flex items-start gap-2 rounded-2xl bg-amber-500/10 px-3 py-2.5 text-start text-sm font-medium leading-snug text-[var(--app-text-primary)] ${className}`}
      data-testid="photo-rules"
    >
      <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <span>{t('photos.rules')}</span>
    </p>
  )
}
