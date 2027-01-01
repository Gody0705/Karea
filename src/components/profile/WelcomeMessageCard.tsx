'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, MessageCircleHeart, PencilLine } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import {
  WELCOME_MESSAGE_MAX_LENGTH,
  WELCOME_MESSAGE_MIN_LENGTH,
  classifyWelcomeSaveError,
  normalizeWelcomeMessage,
  type WelcomeSaveError,
} from '@/lib/newMen'
import type { MyWelcomeMessage } from '@/types/database'

const ERROR_KEYS = {
  contact: 'greeting.errorContact',
  length: 'greeting.errorLength',
  generic: 'greeting.errorGeneric',
} as const

/**
 * « Mon message d'accueil » (profil des femmes) : texte court envoyé tout seul par le serveur aux nouveaux hommes
 * quand elle est en ligne, marqué « Message d'accueil ». Enregistré par set_my_welcome_message (même filtre des
 * coordonnées que les messages) ; un texte vide l'efface. `editRequest` : chaque nouvelle valeur ouvre la case.
 */
export function WelcomeMessageCard({
  welcome,
  firstName,
  editRequest,
  onSaved,
}: {
  welcome: MyWelcomeMessage | null
  firstName: string
  editRequest: number
  onSaved: (next: MyWelcomeMessage) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()
  const maxLength = welcome?.max_length && welcome.max_length > 0 ? welcome.max_length : WELCOME_MESSAGE_MAX_LENGTH
  const body = welcome?.body ?? null

  const [isEditing, setIsEditing] = useState(false)
  const [text, setText] = useState(body ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<WelcomeSaveError | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const startEditing = () => {
    setText(body ?? '')
    setError(null)
    setJustSaved(false)
    setIsEditing(true)
  }

  // Ouverture demandée par le bandeau ou la notification de rappel : case ouverte (pendant le rendu, quand la demande
  // change), puis rendue visible et prête à écrire
  const [handledRequest, setHandledRequest] = useState(0)
  if (editRequest !== handledRequest) {
    setHandledRequest(editRequest)
    if (editRequest > 0) startEditing()
  }
  useEffect(() => {
    if (editRequest <= 0) return
    const timer = setTimeout(() => {
      sectionRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      inputRef.current?.focus({ preventScroll: true })
    }, 50)
    return () => clearTimeout(timer)
  }, [editRequest])

  useEffect(() => {
    if (!justSaved) return
    const timer = setTimeout(() => setJustSaved(false), 2500)
    return () => clearTimeout(timer)
  }, [justSaved])

  const normalized = normalizeWelcomeMessage(text)
  const tooShort = normalized.length > 0 && normalized.length < WELCOME_MESSAGE_MIN_LENGTH
  const unchanged = normalized === (body ?? '')

  const save = async () => {
    if (tooShort) {
      setError('length')
      return
    }
    setIsSaving(true)
    setError(null)
    const { data, error: saveError } = await supabase.rpc('set_my_welcome_message', { p_body: normalized })
    setIsSaving(false)
    if (saveError || !data) {
      console.warn('[message d’accueil] Enregistrement refusé :', saveError?.message)
      setError(classifyWelcomeSaveError(saveError?.message))
      return
    }
    onSaved(data)
    setIsEditing(false)
    setJustSaved(true)
  }

  return (
    <section ref={sectionRef} className="mt-4 px-4" data-testid="welcome-card">
      <div className="rounded-3xl bg-[var(--app-surface-subtle)] p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
            <MessageCircleHeart aria-hidden="true" className="h-5 w-5" />
          </span>
          <h3 className="min-w-0 flex-1 text-base font-bold text-[var(--app-text-primary)]">{t('greeting.cardTitle')}</h3>
          {!isEditing && (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-[var(--app-primary)] cursor-pointer touch-manipulation"
              data-testid="welcome-edit"
            >
              <PencilLine aria-hidden="true" className="h-4 w-4" />
              {body ? t('greeting.edit') : t('greeting.write')}
            </button>
          )}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[var(--app-text-secondary)]">{t('greeting.cardHint')}</p>

        {isEditing ? (
          <div className="mt-3 space-y-2">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value.slice(0, maxLength + 20))
                setError(null)
              }}
              rows={3}
              maxLength={maxLength + 20}
              placeholder={t('greeting.placeholder', { name: firstName })}
              aria-label={t('greeting.cardTitle')}
              className="w-full resize-none rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-3 text-base text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:outline-none focus:border-[var(--app-primary)]"
              data-testid="welcome-input"
            />
            <div className="flex items-start justify-between gap-3 text-xs text-[var(--app-text-muted)]">
              <span>{t('greeting.rule')}</span>
              <span className={`shrink-0 tabular-nums ${normalized.length > maxLength ? 'font-bold text-red-500' : ''}`} data-testid="welcome-count">
                {normalized.length} / {maxLength}
              </span>
            </div>
            {error && (
              <p role="alert" className="text-sm font-medium text-red-500" data-testid="welcome-error" data-error={error}>
                {t(ERROR_KEYS[error], { max: maxLength, min: WELCOME_MESSAGE_MIN_LENGTH })}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={isSaving}
                className="min-h-12 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] text-base font-bold text-[var(--app-text-primary)] cursor-pointer disabled:opacity-50"
                data-testid="welcome-cancel"
              >
                {t('greeting.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={isSaving || unchanged || normalized.length > maxLength}
                className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--app-primary)] text-base font-bold text-white cursor-pointer disabled:opacity-50"
                data-testid="welcome-save"
              >
                {isSaving && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                {t('greeting.save')}
              </button>
            </div>
          </div>
        ) : body ? (
          <p
            className="mt-3 rounded-2xl rounded-bl-md bg-[var(--app-surface)] px-3.5 py-3 text-base leading-relaxed text-[var(--app-text-primary)] shadow-sm break-words"
            data-testid="welcome-body"
          >
            {body}
          </p>
        ) : (
          <p className="mt-3 text-sm italic text-[var(--app-text-muted)]" data-testid="welcome-empty">
            {t('greeting.cardEmpty')}
          </p>
        )}

        {justSaved && (
          <p role="status" className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-600" data-testid="welcome-saved">
            <Check aria-hidden="true" className="h-4 w-4" />
            {body ? t('greeting.saved') : t('greeting.deleted')}
          </p>
        )}
      </div>
    </section>
  )
}
