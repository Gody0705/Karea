'use client'

import React from 'react'
import Image from 'next/image'
import { Video, Sparkles, MapPin, Heart, MessageCircle } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import type { Profile } from '@/types/database'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { useOnlineIds } from '@/contexts/PresenceContext'

interface GalleryProfileCardProps {
  profile: Profile
  isFollowed?: boolean
  canCall?: boolean
  onCallClick: (profile: Profile) => void
  onMessageClick?: (profile: Profile) => void
  onProfileClick?: (profile: Profile) => void
  onToggleFollow?: (profile: Profile) => void
}

export const GalleryProfileCard: React.FC<GalleryProfileCardProps> = ({
  profile,
  isFollowed = false,
  canCall = true,
  onCallClick,
  onMessageClick,
  onProfileClick,
  onToggleFollow,
}) => {
  const { currentTheme } = useTheme()
  const onlineIds = useOnlineIds()
  const isOccupied = isProfileOccupied(profile, onlineIds)
  const isOnline = isProfileOnline(profile, onlineIds)

  const getStatusBadge = () => {
    if (isOccupied) {
      return {
        dotColor: 'bg-rose-400',
        bgColor: 'bg-rose-950/70 border-rose-400/40 text-rose-200',
        label: 'Occupé',
        animate: false,
      }
    }
    if (isOnline) {
      return {
        dotColor: 'bg-emerald-400',
        bgColor: 'bg-emerald-950/70 border-emerald-400/40 text-emerald-200',
        label: 'En ligne',
        animate: true,
      }
    }
    return {
      dotColor: 'bg-slate-400',
      bgColor: 'bg-slate-900/70 border-slate-600/40 text-slate-300',
      label: 'Hors ligne',
      animate: false,
    }
  }

  const badge = getStatusBadge()
  const displayName = profile.first_name || 'Utilisatrice'
  const locationText = profile.city || profile.country || null
  const initials = displayName.slice(0, 2).toUpperCase()

  return (
    <div
      onClick={() => onProfileClick?.(profile)}
      className="group relative rounded-3xl overflow-hidden bg-[var(--app-surface)] border border-[var(--app-border)] aspect-[3/4.6] flex flex-col justify-between shadow-[0_4px_20px_rgba(0,0,0,0.06)] hover:shadow-xl transition-all duration-300 cursor-pointer"
    >
      {/* 1. Photo de profil plein format ou fallback élégant */}
      {profile.avatar_url ? (
        <Image
          src={profile.avatar_url}
          alt={displayName}
          fill
          className="object-cover transition-transform duration-500 group-hover:scale-105"
          sizes="(max-width: 768px) 50vw, 240px"
        />
      ) : (
        <div className="absolute inset-0 bg-[var(--app-surface-subtle)] flex flex-col items-center justify-center p-4">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-extrabold text-white shadow-md border-2 border-white/20"
            style={{ backgroundImage: currentTheme.buttonGradient }}
          >
            {initials}
          </div>
          <span className="text-[10px] text-[var(--app-text-muted)] mt-2.5 flex items-center gap-1 font-semibold">
            <Sparkles className="w-3 h-3 text-[var(--app-primary)]" />
            Profil vérifié
          </span>
        </div>
      )}

      {/* 2. Dégradés subtils pour garantir une lisibilité optimale sur toute photo */}
      <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/60 via-black/20 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none" />

      {/* 3. En-tête de carte : Statut de connexion à gauche + Suivre à droite */}
      <div className="relative z-10 p-2.5 flex justify-between items-center">
        {/* Statut de connexion directement sur la photo */}
        <div
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border backdrop-blur-md text-[9px] font-bold tracking-wide shadow-sm ${badge.bgColor}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${badge.dotColor} ${
              badge.animate ? 'animate-pulse' : ''
            }`}
          />
          <span>{badge.label}</span>
        </div>

        {/* Bouton Suivre */}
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
            <Heart
              className={`w-3.5 h-3.5 transition-colors ${
                isFollowed ? 'text-white fill-white' : 'text-white'
              }`}
            />
          </button>
        )}
      </div>

      {/* 4. Informations et boutons d'appel vidéo en bas */}
      <div className="relative z-10 p-3 flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          {/* Prénom */}
          <h3 className="text-sm font-extrabold text-white truncate drop-shadow-md">
            {displayName}
          </h3>

          {/* Ville / Pays */}
          {locationText && (
            <p className="text-[11px] text-white/90 flex items-center gap-1 mt-0.5 truncate font-medium drop-shadow-sm">
              <MapPin className="w-3 h-3 text-[var(--app-primary)] shrink-0" />
              <span className="truncate">{locationText}</span>
            </p>
          )}

          {/* Tarif en tokens/minute */}
          {profile.gender === 'female' && (
            <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 border border-white/20 text-white text-[10px] font-extrabold backdrop-blur-md shadow-sm">
              <Sparkles className="w-2.5 h-2.5 text-[var(--app-primary)]" />
              <span>{profile.price_per_minute ?? 25} tokens/min</span>
            </div>
          )}
        </div>

        {/* Actions : Message + Bouton d'Appel Vidéo Dynamique */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onMessageClick && (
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

          {/* Bouton d'Appel Vidéo : harmonisé avec le thème sélectionné */}
          {canCall && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onCallClick(profile)
              }}
              className="w-9 h-9 rounded-full text-white flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer shrink-0 border border-white/30"
              style={{ backgroundImage: currentTheme.buttonGradient }}
              title="Lancer un appel vidéo"
              aria-label={`Appeler ${displayName}`}
            >
              <Video className="w-4 h-4 fill-white/10" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
