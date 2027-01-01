'use client'

import { ChevronRight, MessageCircleHeart, PencilLine } from 'lucide-react'
import { FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { profileCompletionTarget } from '@/lib/newMen'
import type { ProfileMissing } from '@/types/database'

/**
 * Bandeau en haut du profil d'une femme tant que sa bio ou son message d'accueil est vide (ce qui manque vient du
 * serveur, get_my_welcome_message). Il ouvre directement la case à remplir (la bio d'abord si les deux manquent)
 * et disparaît une fois rempli.
 */
export function ProfileCompletionBanner({
  missing,
  onBio,
  onWelcome,
  className = '',
}: {
  missing: ProfileMissing | null | undefined
  onBio: () => void
  onWelcome: () => void
  className?: string
}) {
  const { t } = useI18n()
  const target = profileCompletionTarget(missing)
  if (!target) return null

  const isBio = target === 'bio'
  const Icon = isBio ? PencilLine : MessageCircleHeart

  return (
    <div className={className}>
      <button
        type="button"
        onClick={isBio ? onBio : onWelcome}
        className={`flex w-full items-center gap-3 rounded-2xl border border-[var(--app-primary)]/30 bg-[var(--app-primary-subtle)] p-3.5 text-start cursor-pointer touch-manipulation transition-transform active:scale-[0.98] ${FOCUS_RING}`}
        data-testid="profile-complete-banner"
        data-target={target}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--app-primary)] text-white">
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold leading-snug text-[var(--app-text-primary)]" data-testid="profile-complete-banner-text">
            {isBio ? t('greeting.bannerBio') : t('greeting.bannerWelcome')}
          </span>
          <span className="mt-0.5 block text-sm font-bold text-[var(--app-primary)]">
            {isBio ? t('greeting.bannerBioAction') : t('greeting.bannerWelcomeAction')}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--app-primary)] rtl:rotate-180" />
      </button>
    </div>
  )
}
