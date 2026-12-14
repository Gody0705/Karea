'use client'

import React from 'react'
import Image from 'next/image'
import { Video, Sparkles, Heart, MessageCircle, Hourglass } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import type { Profile } from '@/types/database'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { VerifiedBadge } from '@/components/verification/VerifiedBadge'
import { DefaultAvatar } from '@/components/photos/DefaultAvatar'
import { useI18n } from '@/components/i18n/I18nProvider'
import { needsVerification } from '@/lib/verification'
import { getLocalizedCountry } from '@/lib/utils/country'
import { calculateAge } from '@/lib/utils/age'
import type { MessageKey } from '@/lib/i18n/translate'

interface GalleryProfileCardProps {
  profile: Profile
  /** Photo affichée : photo de profil, sinon première photo de la galerie (null = avatar par défaut) */
  photoUrl?: string | null
  isFollowed?: boolean
  canCall?: boolean
  onCallClick: (profile: Profile) => void
  onMessageClick?: (profile: Profile) => void
  onProfileClick?: (profile: Profile) => void
  onToggleFollow?: (profile: Profile) => void
}

const STATUS: Record<'online' | 'busy' | 'offline', { dot: string; label: MessageKey; pulse: boolean }> = {
  online: { dot: 'bg-emerald-400', label: 'gallery.online', pulse: true },
  busy: { dot: 'bg-pink-400', label: 'gallery.busy', pulse: false },
  offline: { dot: 'bg-gray-400', label: 'gallery.offline', pulse: false },
}

export const GalleryProfileCard: React.FC<GalleryProfileCardProps> = ({
  profile,
  photoUrl = profile.avatar_url,
  isFollowed = false,
  canCall = true,
  onCallClick,
  onMessageClick,
  onProfileClick,
  onToggleFollow,
}) => {
  const { currentTheme } = useTheme()
  const { t, locale } = useI18n()
  const onlineIds = useOnlineIds()

  const status = isProfileOccupied(profile, onlineIds)
    ? STATUS.busy
    : isProfileOnline(profile, onlineIds)
      ? STATUS.online
      : STATUS.offline
  const displayName = profile.first_name || 'Utilisatrice'
  const country = getLocalizedCountry(profile.country, locale, (key) => t(key as MessageKey))
  // Femme dont le profil n'est pas encore validé : retirée de la galerie (base + Discover) ;
  // garde-fou si une telle carte était quand même affichée : pas d'appel possible
  const isPendingVerification = needsVerification(profile)
  const callLabel = t('gallery.call', { name: displayName })
  const age = profile.birthdate ? calculateAge(profile.birthdate) : null
  const openProfile = () => onProfileClick?.(profile)

  return (
    <div
      onClick={openProfile}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          openProfile()
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={displayName}
      data-testid="gallery-card"
      className="group relative aspect-[3/4.6] overflow-hidden rounded-3xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-[0_4px_20px_rgba(0,0,0,0.06)] transition-all duration-300 hover:shadow-xl cursor-pointer"
    >
      {/* 1. Photo de profil plein cadre, ou avatar par défaut */}
      {photoUrl ? (
        <Image
          src={photoUrl}
          alt={displayName}
          fill
          className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
          sizes="(max-width: 448px) 50vw, 224px"
        />
      ) : (
        <DefaultAvatar variant="card" label={t('gallery.noPhoto')} />
      )}

      {/* 2. Léger dégradé sombre en bas pour la lisibilité du texte (voile discret en haut) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/35 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

      {/* 3. En haut : statut à gauche, suivre à droite */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between p-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2 py-1 text-[10px] font-bold leading-none text-white shadow-sm backdrop-blur-md">
          <span className={`h-2 w-2 rounded-full ${status.dot} ${status.pulse ? 'animate-pulse' : ''}`} />
          {t(status.label)}
        </span>

        {onToggleFollow && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleFollow(profile)
            }}
            className={`p-1.5 rounded-full border backdrop-blur-md transition-all duration-200 cursor-pointer shadow-md active:scale-95 ${
              isFollowed
                ? 'bg-rose-500/80 border-rose-400 text-white'
                : 'bg-black/40 border-white/30 text-white hover:bg-black/60'
            }`}
            title={isFollowed ? 'Ne plus suivre' : 'Suivre ce profil'}
            aria-label={isFollowed ? 'Ne plus suivre' : 'Suivre'}
          >
            <Heart className={`w-3.5 h-3.5 transition-colors ${isFollowed ? 'text-white fill-white' : 'text-white'}`} />
          </button>
        )}
      </div>

      {/* 4. En bas : prénom + pays à gauche, appel vidéo à droite */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2 p-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex min-w-0 items-center gap-1 text-[15px] font-extrabold leading-tight text-white drop-shadow-md">
            <span className="truncate">{displayName}</span>
            {age !== null && age > 0 && <span className="shrink-0 font-semibold text-white/85">{age}</span>}
            {profile.gender === 'female' && profile.is_verified && (
              <VerifiedBadge variant="icon" className="h-4 w-4 shrink-0" />
            )}
          </h3>

          {country && (
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-white/85 drop-shadow-sm">
              <span className="text-sm leading-none">{country.flag}</span>
              <span className="truncate">{country.name}</span>
            </p>
          )}

          {canCall && isPendingVerification ? (
            <p className="mt-1.5 inline-flex max-w-full items-start gap-1 rounded-xl border border-amber-300/30 bg-black/45 px-2 py-0.5 text-[10px] font-semibold leading-tight text-amber-200 backdrop-blur-md">
              <Hourglass className="mt-px h-2.5 w-2.5 shrink-0" />
              <span>{t('gallery.verificationPending')}</span>
            </p>
          ) : (
            profile.gender === 'female' && (
              <div className="mt-1.5 inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-full bg-black/40 border border-white/20 text-white text-[10px] font-extrabold backdrop-blur-md shadow-sm">
                <Sparkles className="w-2.5 h-2.5 text-[var(--app-primary)]" />
                <span>{profile.price_per_minute ?? 25} tokens/min</span>
              </div>
            )
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {/* Côté femme (pas d’appel) : raccourci message. Côté homme : seul le bouton d’appel, le message est sur la page profil */}
          {!canCall && onMessageClick && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onMessageClick(profile)
              }}
              className="w-8 h-8 rounded-full bg-black/40 border border-white/25 text-white flex items-center justify-center shadow-md backdrop-blur-md hover:bg-black/60 active:scale-95 transition-all duration-200 cursor-pointer"
              title={`Discuter avec ${displayName}`}
              aria-label={`Envoyer un message à ${displayName}`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-white" />
            </button>
          )}

          {/* Bouton rond d'appel vidéo (côté homme) : grisé tant que le profil n'est pas vérifié */}
          {canCall && (
            <button
              type="button"
              disabled={isPendingVerification}
              onClick={(e) => {
                e.stopPropagation()
                onCallClick(profile)
              }}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border shadow-lg transition-all duration-200 ${
                isPendingVerification
                  ? 'cursor-not-allowed border-white/15 bg-white/15 text-white/45 backdrop-blur-md'
                  : 'cursor-pointer border-white/30 text-white hover:scale-105 active:scale-95'
              }`}
              style={isPendingVerification ? undefined : { backgroundImage: currentTheme.buttonGradient }}
              title={isPendingVerification ? t('gallery.verificationPending') : 'Lancer un appel vidéo'}
              aria-label={isPendingVerification ? `${callLabel} — ${t('gallery.verificationPending')}` : callLabel}
            >
              <Video className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
