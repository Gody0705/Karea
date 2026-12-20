'use client'

import { Star } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'

/** Étoiles d'affichage d'une moyenne de 0 à 5 (la dernière étoile peut être remplie en partie). */
export function StarsDisplay({ value, size = 'h-5 w-5', label, testId }: { value: number; size?: string; label: string; testId?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label} data-testid={testId}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i))
        return (
          <span key={i} className={`relative inline-block shrink-0 ${size}`}>
            <Star aria-hidden="true" className={`absolute inset-0 ${size} text-[var(--app-border)]`} fill="currentColor" strokeWidth={0} />
            <span className="absolute inset-y-0 start-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star aria-hidden="true" className={`max-w-none ${size} text-amber-400`} fill="currentColor" strokeWidth={0} />
            </span>
          </span>
        )
      })}
    </span>
  )
}

/** Choix d'une note de 1 à 5 étoiles (boutons de 44 px pour le doigt). */
export function StarInput({ value, onChange, label, testId, disabled }: { value: number; onChange: (value: number) => void; label: string; testId: string; disabled?: boolean }) {
  const { t } = useI18n()
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 items-center" data-testid={testId} data-value={value || undefined}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={t('rating.starsLabel', { count: n })}
          disabled={disabled}
          onClick={() => onChange(n)}
          className="flex h-11 w-11 items-center justify-center rounded-full cursor-pointer touch-manipulation transition-transform active:scale-90 disabled:cursor-not-allowed"
          data-testid={`${testId}-${n}`}
        >
          <Star
            aria-hidden="true"
            className={`h-8 w-8 transition-colors ${n <= value ? 'text-amber-400' : 'text-[var(--app-border)]'}`}
            fill="currentColor"
            strokeWidth={0}
          />
        </button>
      ))}
    </div>
  )
}
