'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Eye, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BottomNav } from '@/components/navigation/BottomNav'
import { AvatarEditor } from '@/components/photos/AvatarEditor'
import { ProfileGallery } from '@/components/photos/ProfileGallery'
import { ProfileAboutEditor } from '@/components/profile/ProfileAboutEditor'
import { VerificationStatusCard } from '@/components/verification/VerificationStatusCard'
import { useMyVerification } from '@/lib/hooks/useMyVerification'
import { publishAvatarChange, subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { profileHref } from '@/lib/profile/navigation'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { Profile } from '@/types/database'
import { fetchMyProfile } from '@/lib/profile/publicProfile'

/** « Modifier mon profil » : photo de profil, galerie de photos et « À propos » (déplacés depuis la page Profil). */
export default function EditProfilePage() {
  // useSearchParams (case de la bio ouverte par le bandeau) : dans un Suspense, comme la page Messages
  return (
    <Suspense fallback={<EditProfileLoading />}>
      <EditProfileContent />
    </Suspense>
  )
}

function EditProfileLoading() {
  const { t, locale, dir } = useI18n()
  return (
    <div
      lang={locale}
      dir={dir}
      role="status"
      className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3"
    >
      <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
      <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
    </div>
  )
}

function EditProfileContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  // Arrivée par le bandeau « Ajoute ta bio » du profil ou par le rappel (/profile/edit?edit=bio) : case de la bio ouverte.
  // Lu par useSearchParams : juste après une navigation interne, window.location n'a pas encore la nouvelle adresse.
  const openBio = searchParams.get('edit') === 'bio'
  const { verification, refresh: refreshVerification } = useMyVerification(profile?.gender === 'female')

  useEffect(() => {
    let isMounted = true

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) {
          router.push('/login')
          return
        }
        const { data: p } = await fetchMyProfile(supabase, user.id)
        if (!isMounted) return
        if (!p?.gender) {
          router.push('/onboarding')
          return
        }
        setProfile(p)
      } catch (err) {
        console.error('[modifier le profil] Chargement impossible :', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // Photo de profil modifiée ailleurs (autre onglet…) : affichage à jour sans rechargement
  useEffect(
    () =>
      subscribeAvatarChanges((userId, avatarUrl) => {
        setProfile((prev) => (prev && prev.id === userId && prev.avatar_url !== avatarUrl ? { ...prev, avatar_url: avatarUrl } : prev))
      }),
    []
  )

  // Nouvelle photo de profil : écran à jour et annonce aux autres écrans (profil, galerie…)
  const profileId = profile?.id
  const handleAvatarChange = useCallback(
    (avatarUrl: string | null) => {
      setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev))
      if (profileId) publishAvatarChange(profileId, avatarUrl)
    },
    [profileId]
  )

  if (isLoading || !profile) return <EditProfileLoading />

  const isFemale = profile.gender === 'female'
  const displayName = profile.first_name || t('gallery.noName')

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom))]"
    >
      <header className="sticky top-0 z-30 flex items-center gap-2 bg-[var(--app-bg)] px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => router.push('/profile')}
          aria-label={t('me.back')}
          className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation"
          data-testid="edit-back"
        >
          <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
        </button>
        <h1 className="text-xl font-bold">{t('me.edit')}</h1>
      </header>

      <div className="flex-1 space-y-5 px-4 pt-2">
        {/* Photo de profil : choisir dans la galerie, importer (recadrage) ou supprimer */}
        <section className="flex flex-col items-center gap-3 rounded-3xl bg-[var(--app-surface)] p-5">
          <AvatarEditor userId={profile.id} avatarUrl={profile.avatar_url} displayName={displayName} onAvatarChange={handleAvatarChange} />
          {!profile.avatar_url && <p className="text-center text-sm text-[var(--app-text-muted)]">{t('photos.fallbackHint')}</p>}
          <Link
            href={profileHref(profile.id)}
            className="flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-medium text-[var(--app-primary)]"
            data-testid="view-public-profile"
          >
            <Eye aria-hidden="true" className="h-5 w-5" />
            {t('photos.viewPublic')}
          </Link>
        </section>

        {/* Vérification du profil (femmes) : changer de photo de profil demande un nouveau selfie */}
        {isFemale && <VerificationStatusCard verification={verification} />}

        <ProfileGallery
          userId={profile.id}
          editable
          avatarUrl={profile.avatar_url}
          onAvatarChange={handleAvatarChange}
          onPhotosChange={isFemale ? () => void refreshVerification() : undefined}
        />

        <ProfileAboutEditor
          profile={profile}
          autoEdit={openBio}
          onSaved={(patch) => setProfile((prev) => (prev ? { ...prev, ...patch } : prev))}
        />
      </div>

      <BottomNav />
    </main>
  )
}
