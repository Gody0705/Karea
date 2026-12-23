'use client'

import { useId, type Ref } from 'react'
import { AlertCircle } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { LEGAL_PATHS } from '@/content/legal/constants'

/**
 * Case obligatoire de l'inscription (une seule case, pour tous) : « J'accepte les Conditions d'utilisation et la
 * Charte des créatrices ». La Charte est la première partie des Conditions. Les liens s'ouvrent dans un nouvel
 * onglet pour ne pas perdre ce qui est déjà rempli.
 */
export function TermsCheckbox({
  ref,
  checked,
  onChange,
  error,
  tone,
}: {
  ref?: Ref<HTMLInputElement>
  checked: boolean
  onChange: (checked: boolean) => void
  error?: string | null
  /** dark : pages d'inscription (fond sombre) ; app : onboarding (couleurs du thème) */
  tone: 'dark' | 'app'
}) {
  const { t } = useI18n()
  const id = useId()
  const errorId = `${id}-error`

  const box =
    tone === 'dark'
      ? `border ${error ? 'border-red-500/60 bg-red-950/30' : 'border-stone-800 bg-stone-900/70'} text-stone-200`
      : `border ${error ? 'border-red-500/60 bg-red-500/10' : 'border-[var(--app-border)] bg-[var(--app-surface)]'} text-[var(--app-text-primary)]`
  const link = tone === 'dark' ? 'font-semibold text-amber-300 underline underline-offset-2' : 'font-semibold text-[var(--app-primary)] underline underline-offset-2'

  return (
    <div className="space-y-2" data-testid="terms-box">
      {/* Toute la boîte est cliquable (grande cible au doigt) ; les liens restent des liens */}
      <label htmlFor={id} className={`flex min-h-11 cursor-pointer items-start gap-1.5 rounded-2xl p-2 pe-3.5 ${box}`} data-testid="terms-label">
        {/* Zone de 44 px autour de la case : un doigt qui la touche coche toujours la case, jamais un lien */}
        <span className="flex h-11 w-11 shrink-0 items-center justify-center" data-testid="terms-hit">
          <input
            ref={ref}
            id={id}
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="h-6 w-6 cursor-pointer accent-[#E05A47]"
            data-testid="terms-checkbox"
          />
        </span>
        <span className="py-2.5 text-sm leading-relaxed">
          {t.rich('common.acceptTerms', {
            terms: (chunk) => (
              <a href={LEGAL_PATHS.terms} target="_blank" rel="noopener noreferrer" className={link}>
                {chunk}
              </a>
            ),
            charter: (chunk) => (
              <a href={LEGAL_PATHS.charter} target="_blank" rel="noopener noreferrer" className={link}>
                {chunk}
              </a>
            ),
          })}
        </span>
      </label>
      {error && (
        <p id={errorId} role="alert" className="flex items-start gap-2 text-sm text-red-400" data-testid="terms-error">
          <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
