'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Flag, Loader2, Star, UserRound, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { ReportDialog } from '@/components/reports/ReportDialog'
import { StarInput } from './Stars'
import { CALL_ENDED_EVENT, type CallEndedDetail } from '@/lib/reports'
import { RATING_CRITERIA, badgeLabel, ratingErrorKey } from '@/lib/ratings'
import type { MessageKey } from '@/lib/i18n/translate'
import type { CallRatingForm, RatingCriterion } from '@/types/database'

type RatingForm = Extract<CallRatingForm, { eligible: true }>

/** Premier essai juste après l'appel, puis nouveaux essais tant que le serveur n'a pas clos l'appel. */
const FIRST_CHECK_MS = 800
const RETRY_MS = 1500
const MAX_TRIES = 6
const THANKS_MS = 2000

/**
 * Après un appel vidéo, l'homme peut noter la femme (5 points de 1 à 5 étoiles et jusqu'à 3 badges)
 * ou passer. Le serveur décide si l'appel peut être noté (vrai appel, terminé, assez long, pas déjà noté)
 * et enregistre la note : la fenêtre ne fait qu'afficher et envoyer.
 */
export function CallRatingPrompt({ userId, gender, suspended }: { userId: string | null; gender: string | null | undefined; suspended: boolean }) {
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()
  const [form, setForm] = useState<RatingForm | null>(null)
  const [partnerName, setPartnerName] = useState('')
  const [scores, setScores] = useState<Partial<Record<RatingCriterion, number>>>({})
  const [badges, setBadges] = useState<string[]>([])
  const [isSending, setIsSending] = useState(false)
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null)
  const [isThanks, setIsThanks] = useState(false)
  const [isReporting, setIsReporting] = useState(false)
  // Appel en cours de vérification (un nouvel appel remplace le précédent)
  const pendingRef = useRef<string | null>(null)

  useEffect(() => {
    if (!userId || gender !== 'male') return
    let timer: ReturnType<typeof setTimeout> | null = null

    const check = async (sessionId: string, fallbackName: string, tries: number) => {
      if (pendingRef.current !== sessionId) return
      const { data, error } = await supabase.rpc('get_call_rating_form', { p_session_id: sessionId })
      if (pendingRef.current !== sessionId) return
      if (error || !data) {
        console.error('[notation] Fenêtre indisponible :', error)
        return
      }
      if (data.eligible) {
        pendingRef.current = null
        setScores({})
        setBadges([])
        setErrorKey(null)
        setIsThanks(false)
        setIsReporting(false)
        setPartnerName(data.woman.first_name || fallbackName)
        setForm(data)
        return
      }
      // L'appel vient de finir : le serveur ne l'a peut-être pas encore clos
      if (data.reason === 'not_ended' && tries < MAX_TRIES) {
        timer = setTimeout(() => void check(sessionId, fallbackName, tries + 1), RETRY_MS)
      }
    }

    const onCallEnded = (event: Event) => {
      const detail = (event as CustomEvent<CallEndedDetail>).detail
      if (!detail?.connected || !detail.sessionId) return
      if (timer) clearTimeout(timer)
      pendingRef.current = detail.sessionId
      timer = setTimeout(() => void check(detail.sessionId, detail.partnerName, 1), FIRST_CHECK_MS)
    }

    window.addEventListener(CALL_ENDED_EVENT, onCallEnded)
    return () => {
      window.removeEventListener(CALL_ENDED_EVENT, onCallEnded)
      if (timer) clearTimeout(timer)
      pendingRef.current = null
    }
  }, [supabase, userId, gender])

  // « Merci » quelques secondes, puis la fenêtre se ferme
  useEffect(() => {
    if (!isThanks) return
    const timer = setTimeout(() => setForm(null), THANKS_MS)
    return () => clearTimeout(timer)
  }, [isThanks])

  if (!form || !userId || suspended) return null

  const close = () => {
    if (isSending) return
    setForm(null)
    setIsReporting(false)
  }

  if (isReporting) {
    return (
      <ReportDialog
        reporterId={userId}
        reportedId={form.woman.id}
        reportedName={partnerName}
        callSessionId={form.session_id}
        onClose={() => {
          setIsReporting(false)
          setForm(null)
        }}
      />
    )
  }

  const maxBadges = form.max_badges
  const isComplete = RATING_CRITERIA.every(({ key }) => (scores[key] ?? 0) >= 1)

  const toggleBadge = (key: string) => {
    setErrorKey(null)
    setBadges((prev) => (prev.includes(key) ? prev.filter((b) => b !== key) : prev.length >= maxBadges ? prev : [...prev, key]))
  }

  const send = async () => {
    if (!isComplete || isSending) return
    setIsSending(true)
    setErrorKey(null)
    try {
      const { error } = await supabase.rpc('rate_call', {
        p_session_id: form.session_id,
        p_video: scores.video ?? 0,
        p_messages: scores.messages ?? 0,
        p_behavior: scores.behavior ?? 0,
        p_charm: scores.charm ?? 0,
        p_profile: scores.profile ?? 0,
        p_badges: badges,
      })
      if (error) {
        console.error('[notation] Note refusée :', error)
        setErrorKey(ratingErrorKey(error))
        return
      }
      setIsThanks(true)
    } catch (err) {
      console.error('[notation] Envoi impossible :', err)
      setErrorKey('rating.errorGeneric')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div lang={locale} dir={dir} className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-rating-title"
        className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-primary)] shadow-2xl sm:rounded-3xl"
        data-testid="call-rating"
      >
        {/* En-tête : photo, prénom, fermer (= passer) */}
        <div className="flex items-center gap-3 px-5 pt-5">
          {form.woman.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.woman.avatar_url} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--app-surface-subtle)] text-[var(--app-text-muted)]">
              <UserRound aria-hidden="true" className="h-6 w-6" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id="call-rating-title" className="text-lg font-extrabold leading-tight" data-testid="call-rating-title">
              {t('rating.promptTitle', { name: partnerName })}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--app-text-muted)]">{t('rating.promptSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={isSending}
            aria-label={t('rating.skip')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--app-text-secondary)] cursor-pointer touch-manipulation hover:bg-[var(--app-surface-subtle)] disabled:opacity-40"
            data-testid="call-rating-close"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {isThanks ? (
          <div className="space-y-3 px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-8 text-center" role="status" data-testid="call-rating-thanks">
            <CheckCircle2 aria-hidden="true" className="mx-auto h-14 w-14 text-emerald-500" />
            <p className="text-lg font-bold">{t('rating.thanks')}</p>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 pb-4 pt-4">
              {/* Les cinq points */}
              <ul className="space-y-1">
                {RATING_CRITERIA.map(({ key, label }) => (
                  <li key={key} className="flex flex-wrap items-center justify-between gap-x-3" data-testid={`call-rating-row-${key}`}>
                    <span className="min-w-0 py-1 text-base font-semibold">{t(label)}</span>
                    <StarInput
                      value={scores[key] ?? 0}
                      onChange={(value) => {
                        setErrorKey(null)
                        setScores((prev) => ({ ...prev, [key]: value }))
                      }}
                      label={t(label)}
                      testId={`call-rating-${key}`}
                      disabled={isSending}
                    />
                  </li>
                ))}
              </ul>

              {/* Badges positifs (facultatifs) */}
              {form.badges.length > 0 && (
                <section className="mt-5" aria-labelledby="call-rating-badges-title">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 id="call-rating-badges-title" className="text-base font-bold">
                      {t('rating.badgesTitle')}
                    </h3>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--app-text-muted)]" data-testid="call-rating-badge-count">
                      {t('rating.badgesCount', { count: badges.length, max: maxBadges })}
                    </span>
                  </div>
                  <p className="mb-3 text-sm text-[var(--app-text-muted)]">{t('rating.badgesHint', { max: maxBadges })}</p>
                  <div className="flex flex-wrap gap-2">
                    {form.badges.map((badge) => {
                      const isOn = badges.includes(badge.badge_key)
                      const isFull = !isOn && badges.length >= maxBadges
                      return (
                        <button
                          key={badge.badge_key}
                          type="button"
                          aria-pressed={isOn}
                          disabled={isFull || isSending}
                          onClick={() => toggleBadge(badge.badge_key)}
                          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold cursor-pointer touch-manipulation transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                            isOn
                              ? 'border-[#FE2B72] bg-[#FE2B72]/10 text-[#E11D5C]'
                              : 'border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-[var(--app-text-secondary)]'
                          }`}
                          data-testid={`call-rating-badge-${badge.badge_key}`}
                        >
                          {badge.emoji && <span aria-hidden="true">{badge.emoji}</span>}
                          {badgeLabel(badge.labels, locale)}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Envoyer / Passer */}
            <div className="border-t border-[var(--app-border)] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
              {errorKey ? (
                <p className="mb-2 text-center text-sm font-semibold text-red-500" role="alert" data-testid="call-rating-error">
                  {t(errorKey)}
                </p>
              ) : (
                !isComplete && (
                  <p className="mb-2 text-center text-sm text-[var(--app-text-muted)]" data-testid="call-rating-missing">
                    {t('rating.missingStars')}
                  </p>
                )
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={close}
                  disabled={isSending}
                  className="min-h-12 flex-1 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-subtle)] text-base font-bold text-[var(--app-text-secondary)] cursor-pointer touch-manipulation disabled:opacity-40"
                  data-testid="call-rating-skip"
                >
                  {t('rating.skip')}
                </button>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={!isComplete || isSending}
                  className={`inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-2xl ${BRAND_GRADIENT} text-base font-bold text-white shadow-md shadow-[#FE2B72]/25 cursor-pointer touch-manipulation transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50`}
                  data-testid="call-rating-send"
                >
                  {isSending ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Star aria-hidden="true" className="h-5 w-5" fill="currentColor" strokeWidth={0} />}
                  {t('rating.send')}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsReporting(true)}
                disabled={isSending}
                className="mx-auto mt-2 flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold text-red-500 cursor-pointer touch-manipulation disabled:opacity-40"
                data-testid="call-rating-report"
              >
                <Flag aria-hidden="true" className="h-4 w-4" />
                {t('rating.report', { name: partnerName })}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
