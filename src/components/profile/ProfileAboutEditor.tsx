'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, PencilLine, Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import {
  BIO_MAX_LENGTH,
  INTERESTS,
  MAX_INTERESTS,
  getInterestEmoji,
  getProfileInterests,
  type InterestKey,
} from '@/lib/profile/interests'
import type { Profile } from '@/types/database'

interface ProfileAboutEditorProps {
  profile: Pick<Profile, 'id' | 'bio' | 'interests'>
  onSaved: (patch: { bio: string | null; interests?: InterestKey[] }) => void
  /** Ouvert directement sur la bio (bandeau « Ajoute ta bio » du profil des femmes) */
  autoEdit?: boolean
}

/** « À propos de moi » : bio et centres d'intérêt, affichés sur le profil public. */
export function ProfileAboutEditor({ profile, onSaved, autoEdit = false }: ProfileAboutEditorProps) {
  const supabase = useMemo(() => createClient(), [])
  const { t } = useI18n()
  const savedInterests = getProfileInterests(profile)

  const [isEditing, setIsEditing] = useState(false)
  const [bio, setBio] = useState(profile.bio ?? '')
  const [interests, setInterests] = useState<InterestKey[]>(savedInterests)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const bioRef = useRef<HTMLTextAreaElement>(null)

  const startEditing = () => {
    setBio(profile.bio ?? '')
    setInterests(getProfileInterests(profile))
    setError(null)
    setIsEditing(true)
  }

  // Arrivée par le bandeau « Ajoute ta bio » : case ouverte, visible et prête à écrire (une seule fois)
  const autoOpenedRef = useRef(false)
  useEffect(() => {
    if (!autoEdit || autoOpenedRef.current) return
    autoOpenedRef.current = true
    setIsEditing(true)
    const timer = setTimeout(() => {
      sectionRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      bioRef.current?.focus({ preventScroll: true })
    }, 80)
    return () => clearTimeout(timer)
  }, [autoEdit])

  const toggle = (key: InterestKey) => {
    setInterests((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : prev.length >= MAX_INTERESTS ? prev : [...prev, key]
    )
  }

  const save = async () => {
    setIsSaving(true)
    setError(null)
    const nextBio = bio.trim() ? bio.trim().slice(0, BIO_MAX_LENGTH) : null
    const interestsChanged =
      interests.length !== savedInterests.length || interests.some((k) => !savedInterests.includes(k))
    const patch = { bio: nextBio, ...(interestsChanged ? { interests } : {}) }

    const { error: updateError } = await supabase
      .from('profiles')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', profile.id)
    setIsSaving(false)

    if (updateError) {
      console.error('[profil] Enregistrement impossible :', updateError.message)
      setError(t('profileView.saveError'))
      return
    }
    onSaved(patch)
    setIsEditing(false)
  }

  const label = (key: InterestKey) => t(`interests.${key}` as MessageKey)

  return (
    <section ref={sectionRef} className="space-y-3" data-testid="about-editor">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] flex items-center gap-1.5 rtl:tracking-normal">
          <Sparkles className="w-3.5 h-3.5 text-[var(--app-primary)]" />
          <span>{t('profileView.aboutMe')}</span>
        </h3>
        {!isEditing && (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--app-primary)] cursor-pointer"
          >
            <PencilLine className="w-3.5 h-3.5" />
            {t('profileView.edit')}
          </button>
        )}
      </div>

      <div className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-sm space-y-4">
        {isEditing ? (
          <>
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">{t('profileView.bio')}</span>
              <textarea
                ref={bioRef}
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX_LENGTH))}
                rows={4}
                maxLength={BIO_MAX_LENGTH}
                placeholder={t('profileView.bioPlaceholder')}
                className="w-full resize-none rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] px-3 py-2.5 text-sm text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:outline-none focus:border-[var(--app-primary)]"
                data-testid="about-bio-input"
              />
              <span className="block text-end text-[10px] text-[var(--app-text-muted)]">
                {bio.length} / {BIO_MAX_LENGTH}
              </span>
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--app-text-secondary)]">{t('profileView.interests')}</span>
                <span className="text-[10px] font-semibold text-[var(--app-text-muted)]">
                  {interests.length} / {MAX_INTERESTS}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {INTERESTS.map(({ key, emoji }) => {
                  const selected = interests.includes(key)
                  const disabled = !selected && interests.length >= MAX_INTERESTS
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggle(key)}
                      disabled={disabled}
                      aria-pressed={selected}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                        selected
                          ? 'border-[var(--app-primary)] bg-[var(--app-primary-subtle)] text-[var(--app-primary)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-[var(--app-text-secondary)]'
                      }`}
                    >
                      <span aria-hidden="true">{emoji}</span>
                      {label(key)}
                      {selected && <Check className="w-3 h-3" />}
                    </button>
                  )
                })}
              </div>
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={isSaving}
                className="py-2.5 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {t('photos.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={isSaving}
                className="py-2.5 rounded-xl bg-[var(--app-primary)] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                data-testid="about-save"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t('photos.save')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p
              className={`text-sm leading-relaxed whitespace-pre-line ${
                profile.bio ? 'text-[var(--app-text-primary)]' : 'text-[var(--app-text-muted)] italic'
              }`}
            >
              {profile.bio || t('profileView.bioEmpty')}
            </p>
            {savedInterests.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedInterests.map((key) => (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-[var(--app-surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--app-text-secondary)]"
                  >
                    <span aria-hidden="true">{getInterestEmoji(key)}</span>
                    {label(key)}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
