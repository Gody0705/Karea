'use client'

import React from 'react'
import Image from 'next/image'
import { Video, MessageCircle, Sparkles } from 'lucide-react'
import type { PublicProfile } from '@/lib/profile/publicProfile'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { DefaultAvatar } from '@/components/photos/DefaultAvatar'
import { useI18n } from '@/components/i18n/I18nProvider'
import { needsVerification } from '@/lib/verification'
import { countryName, toCountryCode } from '@/lib/utils/country'
import type { MessageKey } from '@/lib/i18n/translate'
import { CountryFlag } from './CountryFlag'

interface GalleryProfileCardProps {
  profile: PublicProfile
  /** Photo affichée : photo de profil, sinon première photo de la galerie (null = avatar par défaut) */
  photoUrl?: string | null
  /** Le visiteur peut-il appeler (homme) ? */
  canCall?: boolean
  onCallClick: (profile: PublicProfile) => void
  onMessageClick: (profile: PublicProfile) => void
  onProfileClick?: (profile: PublicProfile) => void
}

/**
 * Carte de la galerie, photo verticale bord à bord :
 * - en haut à gauche, pastille « En ligne » (point vert) ou « Occupé » (point rose) ;
 * - en bas à gauche, le prénom puis le drapeau + le pays ;
 * - en bas à droite, un gros bouton rond blanc : caméra si elle est connectée (lance l'appel),
 *   bulle de message si elle est hors ligne (ouvre la conversation).
 */
export const GalleryProfileCard: React.FC<GalleryProfileCardProps> = ({
  profile,
  photoUrl = profile.avatar_url,
  canCall = true,
  onCallClick,
  onMessageClick,
  onProfileClick,
}) => {
  const { t, locale } = useI18n()
  const onlineIds = useOnlineIds()

  const busy = isProfileOccupied(profile, onlineIds)
  const online = !busy && isProfileOnline(profile, onlineIds)
  const displayName = profile.first_name || t('gallery.noName')
  const code = toCountryCode(profile.country)
  const country = code ? countryName(code, locale, (key) => t(key as MessageKey)) : profile.country?.trim() || null
  // Caméra dès qu'elle est connectée (si elle est occupée, l'appui le dit) ; message si elle est hors ligne
  const showCall = canCall && (online || busy) && !needsVerification(profile)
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
      data-status={busy ? 'busy' : online ? 'online' : 'offline'}
      className="relative aspect-[5/7] overflow-hidden rounded-[4px] bg-[var(--app-surface-subtle)] cursor-pointer touch-manipulation"
    >
      {photoUrl ? (
        <Image src={photoUrl} alt="" fill className="object-cover object-center" sizes="(max-width: 448px) 50vw, 224px" />
      ) : (
        <DefaultAvatar variant="card" label={t('gallery.noPhoto')} />
      )}

      {/* Voile sombre en bas pour lire le prénom */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/65 via-black/25 to-transparent" />

      {/* En haut à gauche : statut */}
      {(busy || online) && (
        <span
          className="absolute start-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-black/35 px-2 py-1 text-xs font-medium leading-none text-white backdrop-blur-sm"
          data-testid="gallery-status"
        >
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${busy ? 'bg-pink-400' : 'bg-emerald-400'}`} />
          {t(busy ? 'gallery.busy' : 'gallery.online')}
        </span>
      )}

      {/* En bas : badge éventuel sur toute la largeur, puis prénom + pays à gauche, gros bouton rond blanc à droite */}
      <div className="absolute inset-x-0 bottom-0 p-2.5">
        {/* Badge « Choisie par Karea » (donné par l'équipe, ce n'est pas une note) */}
        {profile.gender === 'female' && profile.is_karea_pick === true && (
          <span
            className="mb-1.5 flex w-fit max-w-full items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[11px] font-bold leading-tight text-stone-950 shadow-sm"
            data-testid="gallery-karea-pick"
          >
            <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate">{t('gallery.kareaPick')}</span>
          </span>
        )}
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold leading-tight text-white drop-shadow" data-testid="gallery-name">
              {displayName}
            </h3>
            {country && (
              <p className="mt-1 flex min-w-0 items-start gap-1.5 text-[13px] leading-tight text-white drop-shadow" data-testid="gallery-country">
                <CountryFlag code={code} round className="h-3.5 w-3.5" />
                <span className="line-clamp-2 break-words">{country}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (showCall) onCallClick(profile)
              else onMessageClick(profile)
            }}
            aria-label={t(showCall ? 'gallery.call' : 'gallery.message', { name: displayName })}
            title={t(showCall ? 'gallery.call' : 'gallery.message', { name: displayName })}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-[#FE2B72] shadow-md transition-transform duration-150 cursor-pointer active:scale-95"
            data-testid={showCall ? 'gallery-call' : 'gallery-message'}
          >
            {showCall ? (
              <Video aria-hidden="true" className="h-6 w-6" fill="currentColor" strokeWidth={1.5} />
            ) : (
              <MessageCircle aria-hidden="true" className="h-6 w-6" strokeWidth={2.2} />
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
