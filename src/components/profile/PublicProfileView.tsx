'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  CalendarDays,
  Flag,
  Heart,
  Hourglass,
  Loader2,
  MapPin,
  MessageCircle,
  PencilLine,
  Sparkles,
  UserX,
  Video,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useTheme } from '@/contexts/ThemeContext'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { VerifiedBadge } from '@/components/verification/VerifiedBadge'
import { PhotoLightbox } from '@/components/photos/PhotoLightbox'
import { ProfilePhotoCarousel, type CarouselSlide } from './ProfilePhotoCarousel'
import { ReportDialog } from '@/components/reports/ReportDialog'
import { isAccountRestricted } from '@/lib/account'
import { fetchGalleryPhotos, isProfilePhoto, type GalleryPhoto } from '@/lib/photos/profilePhotos'
import { subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'
import { needsVerification } from '@/lib/verification'
import { recordProfileVisit } from '@/lib/visitors'
import { getLocalizedCountry } from '@/lib/utils/country'
import { getInterestEmoji, getProfileInterests } from '@/lib/profile/interests'
import { discoverCallHref, isProfileId, openedFromDiscover } from '@/lib/profile/navigation'
import { badgeLabel } from '@/lib/ratings'
import type { Profile, RatingBadgeCount } from '@/types/database'
import { PUBLIC_PROFILE_COLUMNS, fetchMyProfile, fetchProfileAge, mergeProfileUpdate, type PublicProfile } from '@/lib/profile/publicProfile'

type LoadState = 'loading' | 'ready' | 'notFound'

const STATUS = {
  online: { dot: 'bg-emerald-400 animate-pulse', label: 'gallery.online' },
  busy: { dot: 'bg-pink-400', label: 'gallery.busy' },
  offline: { dot: 'bg-gray-400', label: 'gallery.offline' },
} as const

/** Page profil d'un membre : photos en carrousel, informations, tarif, appel et message. */
export function PublicProfileView({ profileId }: { profileId: string }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { currentTheme } = useTheme()
  const { t, locale } = useI18n()
  const onlineIds = useOnlineIds()

  const [state, setState] = useState<LoadState>(isProfileId(profileId) ? 'loading' : 'notFound')
  const [me, setMe] = useState<Profile | null>(null)
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  // Âge calculé par le serveur (get_profile_age) : la date de naissance n'est jamais lue
  const [age, setAge] = useState<number | null>(null)
  const [photos, setPhotos] = useState<GalleryPhoto[]>([])
  const [isFollowed, setIsFollowed] = useState(false)
  const [isFollowBusy, setIsFollowBusy] = useState(false)
  const [followFailed, setFollowFailed] = useState(false)
  const followFailedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const [isReportOpen, setIsReportOpen] = useState(false)
  // Badges les plus reçus (calculés par le serveur)
  const [topBadges, setTopBadges] = useState<RatingBadgeCount[]>([])

  // 1. Chargement : moi, le profil consulté, ses photos et l'abonnement
  useEffect(() => {
    if (!isProfileId(profileId)) return
    let cancelled = false

    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (cancelled) return
      if (!user) {
        router.replace('/login')
        return
      }

      // Moi : profil complet (get_my_profile) ; le profil consulté : colonnes permises seulement ; son âge : serveur
      const [mine, target, follow, targetAge] = await Promise.all([
        fetchMyProfile(supabase, user.id),
        supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', profileId).maybeSingle<PublicProfile>(),
        supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', user.id)
          .eq('following_id', profileId)
          .maybeSingle(),
        fetchProfileAge(supabase, profileId),
      ])
      if (cancelled) return

      if (!mine.data?.gender) {
        router.replace('/onboarding')
        return
      }
      setMe(mine.data)
      if (!target.data) {
        setState('notFound')
        return
      }
      setProfile(target.data)
      setAge(targetAge)
      setIsFollowed(Boolean(follow.data))
      setState('ready')

      // Visiteurs : homme ↔ femme seulement (la base vérifie aussi le reste)
      if (target.data.id !== user.id && target.data.gender !== mine.data.gender) {
        recordProfileVisit(supabase, target.data.id)
      }

      fetchGalleryPhotos(supabase, profileId)
        .then((list) => !cancelled && setPhotos(list))
        .catch((err) => console.error('[profil] Galerie indisponible :', err))

      // Femme : ses 3 badges les plus reçus (liste vide tant qu'elle n'a pas assez de notes)
      setTopBadges([])
      if (target.data.gender === 'female') {
        void supabase.rpc('get_profile_top_badges', { p_user_id: profileId }).then(({ data, error }) => {
          if (cancelled) return
          if (error) console.error('[profil] Badges indisponibles :', error)
          else setTopBadges(Array.isArray(data) ? data : [])
        })
      }
    }

    load().catch((err) => {
      console.error('[profil] Chargement impossible :', err)
      if (!cancelled) setState('notFound')
    })
    return () => {
      cancelled = true
    }
  }, [supabase, router, profileId])

  // 2. Mises à jour en direct : photo de profil, statut, tarif…
  useEffect(() => {
    if (!isProfileId(profileId)) return
    const channel = supabase
      .channel(`karea_profile_view_${profileId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profileId}` },
        (payload) => {
          // Complète le profil affiché (colonnes permises seulement), sans effacer ce que le message ne contient pas
          const updated = payload.new as Record<string, unknown>
          setProfile((prev) => (prev ? mergeProfileUpdate(prev, updated, { publicOnly: true }) : prev))
        }
      )
      .subscribe()

    const unsubscribe = subscribeAvatarChanges((userId, avatarUrl) => {
      if (userId === profileId) setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev))
    })

    return () => {
      unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [supabase, profileId])

  // Photos : la photo de profil en premier, puis la galerie (sans doublon)
  const slides = useMemo<CarouselSlide[]>(() => {
    if (!profile) return []
    const oldest = [...photos].sort((a, b) => a.position - b.position)[0]
    const coverPhoto = profile.avatar_url ? photos.find((p) => isProfilePhoto(p, profile.avatar_url)) : oldest
    const coverUrl = profile.avatar_url ?? oldest?.fullUrl ?? null
    return [
      { key: 'cover', url: coverUrl },
      ...photos.filter((p) => p !== coverPhoto).map((p) => ({ key: p.id, url: p.fullUrl })),
    ]
  }, [profile, photos])

  const lightboxPhotos = useMemo<GalleryPhoto[]>(
    () =>
      slides
        .filter((s): s is CarouselSlide & { url: string } => Boolean(s.url))
        .map((s, i) => ({
          id: s.key,
          userId: profileId,
          storagePath: '',
          position: i,
          thumbUrl: s.url,
          fullUrl: s.url,
          width: null,
          height: null,
          createdAt: '',
          updatedAt: '',
        })),
    [slides, profileId]
  )

  const goBack = () => {
    if (openedFromDiscover(profileId) && window.history.length > 1) router.back()
    else router.push('/discover')
  }

  useEffect(
    () => () => {
      if (followFailedTimer.current) clearTimeout(followFailedTimer.current)
    },
    []
  )

  // Suivre / ne plus suivre. La base n'accepte que : un homme qui suit une femme vérifiée, ou une femme qui suit un homme.
  const toggleFollow = async () => {
    if (!me || !profile || isFollowBusy) return
    const next = !isFollowed
    setIsFollowed(next)
    setIsFollowBusy(true)
    setFollowFailed(false)
    const { error } = next
      ? await supabase.from('follows').insert({ follower_id: me.id, following_id: profile.id })
      : await supabase.from('follows').delete().match({ follower_id: me.id, following_id: profile.id })
    setIsFollowBusy(false)
    // Déjà suivie (par exemple depuis un autre appareil) : c'est bien le résultat voulu
    if (error && !(next && error.code === '23505')) {
      setIsFollowed(!next)
      setFollowFailed(true)
      if (followFailedTimer.current) clearTimeout(followFailedTimer.current)
      followFailedTimer.current = setTimeout(() => setFollowFailed(false), 3500)
    }
  }

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--app-primary)]" />
        <p className="text-xs text-[var(--app-text-muted)] font-medium">{t('profileView.loading')}</p>
      </div>
    )
  }

  // Compte suspendu ou banni : profil indisponible pour les autres membres
  const isHidden = !!profile && profile.id !== me?.id && isAccountRestricted(profile)

  if (state === 'notFound' || !profile || isHidden) {
    return (
      <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="w-14 h-14 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-primary)]">
          <UserX className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold">{t('profileView.notFoundTitle')}</h1>
          <p className="text-xs text-[var(--app-text-muted)]">{t('profileView.notFoundText')}</p>
        </div>
        <button
          type="button"
          onClick={() => router.push('/discover')}
          className="px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-md cursor-pointer"
          style={{ backgroundImage: currentTheme.buttonGradient }}
        >
          {t('profileView.backToDiscover')}
        </button>
      </main>
    )
  }

  const isSelf = me?.id === profile.id
  const displayName = profile.first_name || t('profileView.member')
  const country = getLocalizedCountry(profile.country, locale, (key) => t(key as MessageKey))
  const isFemale = profile.gender === 'female'
  const isVerified = isFemale && profile.is_verified === true
  const isPending = needsVerification(profile)
  const canInteract = !isSelf && !!me && me.gender !== profile.gender
  const canCall = canInteract && me?.gender === 'male' && isFemale
  // Suivre (même règle que la base, suivre_femmes_hommes.sql) : un homme suit une femme vérifiée, une femme suit un homme
  const viewerIsWoman = me?.gender === 'female'
  const canFollow = (canCall && isVerified) || (canInteract && viewerIsWoman && profile.gender === 'male')
  const interests = getProfileInterests(profile)
  const status = isProfileOccupied(profile, onlineIds)
    ? STATUS.busy
    : isProfileOnline(profile, onlineIds)
      ? STATUS.online
      : STATUS.offline
  const memberSince = profile.created_at
    ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(profile.created_at))
    : null

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-28 transition-colors duration-200">
      {/* 1. Photos en grand */}
      <div className="relative w-full aspect-[4/5] max-h-[78vh] bg-stone-900 overflow-hidden shrink-0">
        <ProfilePhotoCarousel
          slides={slides}
          alt={t('profileView.photosOf', { name: displayName })}
          noPhotoLabel={t('gallery.noPhoto')}
          previousLabel={t('profileView.previousPhoto')}
          nextLabel={t('profileView.nextPhoto')}
          onSlideClick={(i) => {
            const url = slides[i]?.url
            const idx = lightboxPhotos.findIndex((p) => p.fullUrl === url)
            if (idx >= 0) setViewerIndex(idx)
          }}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/55 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

        <button
          type="button"
          onClick={goBack}
          className="absolute top-5 left-4 z-20 w-10 h-10 rounded-full bg-black/45 border border-white/20 text-white flex items-center justify-center backdrop-blur-md hover:bg-black/65 cursor-pointer"
          aria-label={t('profileView.back')}
          data-testid="profile-back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        {canFollow && (
          <>
            <button
              type="button"
              onClick={() => void toggleFollow()}
              aria-pressed={isFollowed}
              aria-busy={isFollowBusy}
              className={`absolute top-4 right-4 z-20 flex h-12 items-center gap-2 rounded-full px-5 text-base font-semibold shadow-md cursor-pointer touch-manipulation active:scale-95 transition-colors ${
                isFollowed ? 'bg-white text-[#FE2B72]' : 'bg-black/45 text-white backdrop-blur-md'
              }`}
              data-testid="profile-follow"
            >
              <Heart aria-hidden="true" className="h-5 w-5" fill={isFollowed ? 'currentColor' : 'none'} strokeWidth={2} />
              {/* « Suivie » (une femme) ou « Suivi » (un homme) */}
              {isFollowed ? t(isFemale ? 'profileView.following' : 'profileView.followingHim') : t('profileView.follow')}
            </button>
            {followFailed && (
              <p
                role="status"
                className="absolute top-[4.75rem] right-4 z-20 max-w-[16rem] rounded-xl bg-black/75 px-3 py-2 text-sm text-white"
                data-testid="profile-follow-error"
              >
                {t(viewerIsWoman ? 'profileView.followFailedWoman' : 'profileView.followFailed')}
              </p>
            )}
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-5 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-bold leading-none text-white backdrop-blur-md">
              <span className={`h-2 w-2 rounded-full ${status.dot}`} />
              {t(status.label)}
            </span>
            {/* Badge « Choisie par Karea » (donné par l'équipe, ce n'est pas une note) */}
            {isFemale && profile.is_karea_pick === true && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-1 text-[11px] font-bold leading-none text-stone-950 shadow-sm"
                data-testid="profile-karea-pick"
              >
                <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
                {t('gallery.kareaPick')}
              </span>
            )}
          </div>

          <h1 className="flex items-center gap-2 text-3xl font-extrabold text-white drop-shadow-md leading-tight">
            <span className="truncate" data-testid="profile-view-name">{displayName}</span>
            {age !== null && age > 0 && (
              <span className="shrink-0 font-semibold text-white/85" data-testid="profile-age">
                {age}
              </span>
            )}
            {isVerified && <VerifiedBadge variant="icon" className="h-6 w-6" />}
          </h1>

          {(country || profile.city) && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-white/90 drop-shadow">
              {country ? <span className="text-base leading-none">{country.flag}</span> : <MapPin className="w-4 h-4" />}
              <span className="truncate">{[profile.city, country?.name].filter(Boolean).join(', ')}</span>
            </p>
          )}
        </div>
      </div>

      {/* 2. Informations */}
      <div className="p-5 space-y-5">
        {isSelf && (
          <p className="text-xs font-semibold text-[var(--app-text-secondary)] bg-[var(--app-primary-subtle)] border border-[var(--app-primary)]/30 rounded-2xl px-3 py-2.5">
            {t('profileView.selfPreview')}
          </p>
        )}

        {isFemale && (
          <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-sm">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
                style={{ backgroundImage: currentTheme.buttonGradient }}
              >
                <Video className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--app-text-muted)] rtl:tracking-normal">
                  {t('profileView.videoCall')}
                </p>
                <p className="text-xl font-black text-[var(--app-text-primary)]" data-testid="profile-price">
                  {t('profileView.pricePerMinute', { price: profile.price_per_minute ?? 25 })}
                </p>
              </div>
            </div>
            {isVerified ? (
              <VerifiedBadge />
            ) : (
              isPending && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-500">
                  <Hourglass className="w-3 h-3" />
                  {t('gallery.verificationPending')}
                </span>
              )
            )}
          </div>
        )}

        {isFemale && topBadges.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 rtl:tracking-normal">
              {t('profileView.topBadges')}
            </h2>
            <ul className="flex flex-wrap gap-2" data-testid="profile-top-badges">
              {topBadges.map((badge) => (
                <li
                  key={badge.badge_key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-sm font-semibold text-[var(--app-text-primary)]"
                  data-testid={`profile-top-badge-${badge.badge_key}`}
                >
                  {badge.emoji && <span aria-hidden="true">{badge.emoji}</span>}
                  {t('rating.badgeTimes', { name: badgeLabel(badge.labels, locale), count: new Intl.NumberFormat(locale).format(badge.count) })}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 rtl:tracking-normal">
            {t('profileView.about')}
          </h2>
          <p
            className={`text-sm leading-relaxed whitespace-pre-line p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] ${
              profile.bio ? 'text-[var(--app-text-primary)]' : 'text-[var(--app-text-muted)] italic'
            }`}
          >
            {profile.bio || t('profileView.bioNone')}
          </p>
        </section>

        {interests.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 rtl:tracking-normal">
              {t('profileView.interests')}
            </h2>
            <div className="flex flex-wrap gap-2" data-testid="profile-interests">
              {interests.map((key) => (
                <span
                  key={key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--app-text-secondary)]"
                >
                  <span aria-hidden="true">{getInterestEmoji(key)}</span>
                  {t(`interests.${key}` as MessageKey)}
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 rtl:tracking-normal">
            {t('profileView.details')}
          </h2>
          <ul className="rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] divide-y divide-[var(--app-border-subtle)] text-sm">
            {(country || profile.city) && (
              <li className="flex items-center gap-3 px-4 py-3">
                <MapPin className="w-4 h-4 text-[var(--app-primary)] shrink-0" />
                <span className="text-[var(--app-text-secondary)]">
                  {[profile.city, country?.name].filter(Boolean).join(', ')}
                </span>
              </li>
            )}
            {memberSince && (
              <li className="flex items-center gap-3 px-4 py-3">
                <CalendarDays className="w-4 h-4 text-[var(--app-primary)] shrink-0" />
                <span className="text-[var(--app-text-secondary)]">{t('profileView.memberSince', { date: memberSince })}</span>
              </li>
            )}
          </ul>
        </section>

        {me && me.id !== profile.id && (
          <button
            type="button"
            onClick={() => setIsReportOpen(true)}
            className="mx-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--app-text-muted)] hover:text-red-500 cursor-pointer"
            data-testid="profile-report"
          >
            <Flag className="w-3.5 h-3.5" />
            {t('report.reportProfile')}
          </button>
        )}
      </div>

      {/* 3. Actions principales */}
      <div className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="max-w-md mx-auto px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[var(--app-bg)] via-[var(--app-bg)] to-transparent pointer-events-auto">
          {isSelf ? (
            <button
              type="button"
              onClick={() => router.push('/profile/edit')}
              className="w-full py-3.5 rounded-2xl text-white text-sm font-bold flex items-center justify-center gap-2 shadow-xl cursor-pointer active:scale-[0.98] transition-transform"
              style={{ backgroundImage: currentTheme.buttonGradient }}
            >
              <PencilLine className="w-4 h-4" />
              {t('profileView.editProfile')}
            </button>
          ) : canInteract ? (
            <div className="space-y-2">
              <div className="flex items-stretch gap-3">
                {canCall && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => router.push(discoverCallHref(profile.id))}
                    className={`flex-1 min-w-0 px-2 py-3.5 rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 transition-all ${
                      isPending
                        ? 'bg-[var(--app-surface-subtle)] border border-[var(--app-border)] text-[var(--app-text-muted)] cursor-not-allowed'
                        : 'text-white shadow-xl cursor-pointer active:scale-[0.98]'
                    }`}
                    style={isPending ? undefined : { backgroundImage: currentTheme.buttonGradient }}
                    data-testid="profile-call"
                  >
                    <Video className="w-5 h-5" />
                    {t('profileView.callAction')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => router.push(`/messages?partner=${profile.id}`)}
                  className={`flex-1 min-w-0 px-2 py-3.5 rounded-2xl font-bold flex items-center justify-center gap-1.5 border cursor-pointer active:scale-[0.98] transition-all ${
                    canCall
                      ? 'text-[13px] bg-[var(--app-surface)] border-[var(--app-border)] text-[var(--app-text-primary)]'
                      : 'text-sm text-white border-white/20 shadow-xl'
                  }`}
                  style={canCall ? undefined : { backgroundImage: currentTheme.buttonGradient }}
                  title={t('profileView.messageAction')}
                  data-testid="profile-message"
                >
                  <MessageCircle className={`w-5 h-5 shrink-0 ${canCall ? 'text-[var(--app-primary)]' : ''}`} />
                  <span className="truncate">{t('profileView.messageAction')}</span>
                </button>
              </div>
              {canCall && isPending && (
                <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-amber-500">
                  <Hourglass className="w-3.5 h-3.5" />
                  {t('gallery.verificationPending')}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={goBack}
              className="w-full py-3.5 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-sm font-bold cursor-pointer"
            >
              {t('profileView.backToDiscover')}
            </button>
          )}
        </div>
      </div>

      {isReportOpen && me && (
        <ReportDialog
          reporterId={me.id}
          reportedId={profile.id}
          reportedName={displayName}
          onClose={() => setIsReportOpen(false)}
        />
      )}

      <PhotoLightbox
        photos={lightboxPhotos}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onIndexChange={setViewerIndex}
      />
    </main>
  )
}
