'use client'

import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { announceVerificationApproved } from '@/lib/verification'

type VerificationState = 'locked' | 'verified'
type ProfileFlags = { gender?: string | null; is_verified?: boolean | null } | null

const storageKey = (userId: string) => `karea:verification-state:${userId}`

function readState(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeState(key: string, state: VerificationState) {
  try {
    window.localStorage.setItem(key, state)
  } catch {
    // Navigation privée : pas de mémoire, le message s'affichera seulement en direct
  }
}

/**
 * Prévient une femme dès que l'équipe valide son selfie : en direct (Realtime sur son propre profil)
 * ou à sa prochaine visite (dernier état connu mémorisé dans ce navigateur). Rien pour les hommes.
 */
export function VerificationApprovedNotice({ userId }: { userId: string | null }) {
  const { t, locale, dir } = useI18n()
  const supabase = useMemo(() => createClient(), [])
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const key = storageKey(userId)

    const apply = (profile: ProfileFlags) => {
      if (cancelled || profile?.gender !== 'female' || typeof profile.is_verified !== 'boolean') return
      const current: VerificationState = profile.is_verified ? 'verified' : 'locked'
      const previous = readState(key)
      if (previous === current) return
      if (current === 'verified' && previous === 'locked') {
        setIsOpen(true)
        announceVerificationApproved()
      }
      writeState(key, current)
    }

    supabase
      .from('profiles')
      .select('gender, is_verified')
      .eq('id', userId)
      .maybeSingle<ProfileFlags>()
      .then(({ data }) => apply(data))

    const channel = supabase
      .channel(`karea_my_verification_${userId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` }, (payload) =>
        apply(payload.new as ProfileFlags)
      )
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [userId, supabase])

  if (!isOpen) return null

  return (
    <div className="fixed inset-x-0 top-4 z-[70] px-4 pointer-events-none" lang={locale} dir={dir}>
      <div
        role="status"
        data-testid="verification-approved"
        className="pointer-events-auto max-w-sm mx-auto p-4 rounded-2xl bg-[var(--app-surface)] border border-sky-500/40 shadow-2xl space-y-3 animate-in fade-in slide-in-from-top duration-300"
      >
        <div className="flex items-start gap-3">
          <BadgeCheck className="w-7 h-7 shrink-0 text-sky-500" />
          <div className="space-y-1">
            <p className="text-sm font-extrabold text-[var(--app-text-primary)]">{t('verification.approvedTitle')}</p>
            <p className="text-xs leading-relaxed text-[var(--app-text-secondary)]">{t('verification.approvedText')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold cursor-pointer active:scale-[0.98] transition-all"
        >
          {t('verification.approvedCta')}
        </button>
      </div>
    </div>
  )
}
