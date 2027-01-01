'use client'

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  BadgeCheck,
  Bell,
  ChevronRight,
  Coins,
  Download,
  Gift,
  Headset,
  Loader2,
  Pencil,
  Settings,
  ShieldCheck,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getSessionUser } from '@/lib/auth/currentAccount'
import { BottomNav } from '@/components/navigation/BottomNav'
import { SignOutButton } from '@/components/auth/SignOutButton'
import { CountryFlag } from '@/components/gallery/CountryFlag'
import { WomanProfileHome } from '@/components/profile/WomanProfileHome'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { subscribeAvatarChanges } from '@/lib/photos/avatarSync'
import { countryName, toCountryCode } from '@/lib/utils/country'
import { needsVerification } from '@/lib/verification'
import { fetchSupportWhatsapp, whatsappHref } from '@/lib/support'
import { loadWithdrawalRateUsd } from '@/lib/currency'
import { useInstall } from '@/components/install/InstallButton'
import { PROFILE_EDIT_BIO_PATH, fetchMyWelcomeMessage } from '@/lib/newMen'
import type { MyWelcomeMessage, Profile } from '@/types/database'
import { fetchMyProfile, mergeProfileUpdate } from '@/lib/profile/publicProfile'
import { LEGAL_PATHS } from '@/content/legal/constants'

/**
 * Ligne « Admin » : affichée seulement quand le serveur a répondu oui à is_admin().
 * Pour les autres comptes, le serveur répond non et la ligne n'existe pas.
 */
function AdminRow({ isAdmin, className, icon, label, chevron }: { isAdmin: Promise<boolean>; className: string; icon: string; label: string; chevron: ReactNode }) {
  if (!use(isAdmin)) return null
  return (
    <li>
      <Link href="/admin" className={className} data-testid="profile-admin">
        <span className={`${icon} bg-indigo-500/10 text-indigo-600`}>
          <ShieldCheck aria-hidden="true" className="h-5 w-5" />
        </span>
        {label}
        {chevron}
      </Link>
    </li>
  )
}

/**
 * Mon profil : photo, prénom, identifiant, pays, Fans / Suivis, Tokens (et Crédits pour les femmes), liste courte.
 * `isAdmin` vient du serveur (src/app/(main)/profile/page.tsx).
 */
export function MyProfileView({ isAdmin }: { isAdmin: Promise<boolean> }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [counts, setCounts] = useState<{ fans: number; following: number } | null>(null)
  // Niveau des femmes, calculé par le serveur (case « Niveau » de la grille)
  const [femaleLevel, setFemaleLevel] = useState<number | null>(null)
  // Tâches finies pas encore réclamées (case « Tâches »), calculées par le serveur
  const [tasksToClaim, setTasksToClaim] = useState<number | null>(null)
  // Note moyenne (case « Notation ») : null avant le nombre minimal de notes
  const [ratingAverage, setRatingAverage] = useState<number | null>(null)
  // Valeur d'un crédit au retrait (app_config) : valeur en dollars sur la carte des crédits
  const [withdrawalRateUsd, setWithdrawalRateUsd] = useState<number | null>(null)
  const [supportNumber, setSupportNumber] = useState<string | null>(null)
  // Message d'accueil et ce qui manque au profil (bio, message d'accueil), décidés par le serveur
  const [welcome, setWelcome] = useState<MyWelcomeMessage | null>(null)
  // Chaque nouvelle valeur ouvre la case du message d'accueil (bandeau, notification de rappel)
  const [welcomeEditRequest, setWelcomeEditRequest] = useState(0)
  // Arrivée par la notification de rappel ou un lien (/profile?edit=welcome), même si le Profil est déjà ouvert :
  // useSearchParams suit aussi les navigations internes. La demande est comptée une fois par arrivée (pendant le
  // rendu), puis l'adresse est nettoyée.
  const searchParams = useSearchParams()
  const editParam = searchParams.get('edit')
  const [seenEditParam, setSeenEditParam] = useState<string | null>(null)
  if (editParam !== seenEditParam) {
    setSeenEditParam(editParam)
    if (editParam === 'welcome') setWelcomeEditRequest((n) => n + 1)
  }
  useEffect(() => {
    if (editParam === 'welcome') router.replace('/profile', { scroll: false })
  }, [editParam, router])
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string) => {
    setToastMessage(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastMessage(null), 4000)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    []
  )

  // Installer Karea : caché si Karea est déjà installé (ou sur un ordinateur sans installation)
  const install = useInstall({ onAccepted: () => showToast(t('install.installed')) })

  // 1. Chargement : mon profil, mes Fans / Suivis et le numéro du service client
  useEffect(() => {
    let isMounted = true

    async function load() {
      try {
        // Session lue sur le téléphone (partagée, sans aller-retour au serveur) : les 4 lectures partent tout de suite
        const user = await getSessionUser(supabase)
        if (!user) {
          router.push('/login')
          return
        }

        const [{ data: p }, fans, following, support] = await Promise.all([
          fetchMyProfile(supabase, user.id),
          supabase.from('follows').select('id', { count: 'exact', head: true }).eq('following_id', user.id),
          supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', user.id),
          fetchSupportWhatsapp(supabase),
        ])
        if (!isMounted) return

        if (!p?.gender) {
          router.push('/onboarding')
          return
        }
        setProfile(p)
        if (p.gender === 'female') {
          // Sans bloquer l'affichage : le serveur recalcule le niveau (et remet le prix dans les limites)
          void supabase.rpc('get_my_female_level').then(({ data, error }) => {
            if (!isMounted) return
            if (error || !data) {
              console.error('[profil] Niveau indisponible :', error)
              return
            }
            setFemaleLevel(data.level)
            setProfile((prev) => (prev ? { ...prev, price_per_minute: data.price_per_minute } : prev))
          })
          void supabase.rpc('get_my_female_tasks').then(({ data, error }) => {
            if (!isMounted) return
            if (error || !data) {
              console.error('[profil] Tâches indisponibles :', error)
              return
            }
            setTasksToClaim(data.claimable_count)
          })
          void supabase.rpc('get_my_rating').then(({ data, error }) => {
            if (!isMounted) return
            if (error || !data) {
              console.error('[profil] Notation indisponible :', error)
              return
            }
            setRatingAverage(data.enough ? data.average : null)
          })
          // Message d'accueil : carte du profil et bandeau « Ajoute ta bio / ton message d'accueil »
          void fetchMyWelcomeMessage(supabase).then((data) => {
            if (!isMounted || !data) return
            setWelcome(data)
          })
          // Illisible : la carte montre seulement le nombre de crédits, sans valeur en dollars
          void loadWithdrawalRateUsd(supabase)
            .then((rate) => {
              if (isMounted) setWithdrawalRateUsd(rate)
            })
            .catch((err) => console.error('[profil] Valeur des crédits indisponible :', err))
        }
        if (fans.error || following.error) console.error('[profil] Fans / Suivis indisponibles :', fans.error ?? following.error)
        else setCounts({ fans: fans.count ?? 0, following: following.count ?? 0 })
        setSupportNumber(support)
      } catch (err) {
        console.error('[profil] Chargement impossible :', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // 2. Solde, gains et photo à jour en direct
  const profileId = profile?.id
  useEffect(() => {
    if (!profileId) return
    const channel = supabase
      .channel(`karea_my_profile_${profileId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${profileId}` }, (payload) => {
        // Complète mon profil sans effacer ce que le message ne contient pas (solde et gains : get_my_profile)
        if (payload.new) setProfile((prev) => (prev ? mergeProfileUpdate(prev, payload.new as Record<string, unknown>) : prev))
      })
      .subscribe()
    const unsubscribe = subscribeAvatarChanges((userId, avatarUrl) => {
      if (userId === profileId) setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev))
    })
    return () => {
      unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [supabase, profileId])

  if (isLoading || !profile) {
    return (
      <div
        lang={locale}
        dir={dir}
        role="status"
        className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3"
      >
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
        <BottomNav />
      </div>
    )
  }

  const isFemale = profile.gender === 'female'
  const isMan = profile.gender === 'male'
  const displayName = profile.first_name || t('gallery.noName')
  const shortId = profile.id.slice(0, 8).toUpperCase()
  const countryCode = toCountryCode(profile.country)
  const country = countryCode ? countryName(countryCode, locale, (key) => t(key as MessageKey)) : null
  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)
  const tokenBalance = Math.floor(Number(profile.token_balance ?? 0))

  const ROW = 'flex min-h-14 w-full items-center gap-4 px-4 py-2 text-start text-lg font-medium text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)] transition-colors'
  const ICON = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full'
  const CARD = 'flex min-h-24 flex-col justify-between gap-2 rounded-2xl bg-[var(--app-surface-subtle)] p-4 text-start'
  const chevron = <ChevronRight aria-hidden="true" className="ms-auto h-5 w-5 shrink-0 text-[var(--app-text-muted)] rtl:rotate-180" />

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom))]"
    >
      <h1 className="sr-only">{t('me.title')}</h1>

      {isFemale ? (
        // Femmes : photo + prénom et âge + pays + « Vérifiée », carte des crédits, grille de 6 cases
        <WomanProfileHome
          profile={profile}
          counts={counts}
          onEdit={() => router.push('/profile/edit')}
          onSettings={() => router.push('/settings')}
          onCredits={() => router.push('/credits')}
          rateUsd={withdrawalRateUsd}
          level={femaleLevel}
          onLevel={() => router.push('/niveau')}
          tasksToClaim={tasksToClaim}
          onTasks={() => router.push('/taches')}
          ratingAverage={ratingAverage}
          onRating={() => router.push('/notation')}
          onChatSettings={() => router.push('/parametres-chat')}
          onInvite={() => router.push('/inviter')}
          onToast={showToast}
          welcome={welcome}
          welcomeEditRequest={welcomeEditRequest}
          onWelcomeSaved={setWelcome}
          onCompleteBio={() => router.push(PROFILE_EDIT_BIO_PATH)}
          onCompleteWelcome={() => setWelcomeEditRequest((n) => n + 1)}
        />
      ) : (
        <>
        {/* Roue des réglages en haut à droite */}
        <div className="flex justify-end px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={() => router.push('/settings')}
            aria-label={t('me.settings')}
            className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation"
            data-testid="profile-settings"
          >
            <Settings aria-hidden="true" className="h-7 w-7" strokeWidth={1.5} />
          </button>
        </div>

        {/* En haut : photo ronde (crayon → modifier), prénom, identifiant court, drapeau + pays */}
        <section className="flex flex-col items-center px-6 text-center">
          <button
            type="button"
            onClick={() => router.push('/profile/edit')}
            aria-label={t('me.edit')}
            className="relative h-28 w-28 shrink-0 cursor-pointer touch-manipulation"
            data-testid="profile-edit"
          >
            <span className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-[var(--app-surface-subtle)]">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" data-testid="profile-avatar" />
              ) : (
                <UserRound aria-hidden="true" className="h-14 w-14 text-[var(--app-text-muted)]" strokeWidth={1.5} />
              )}
            </span>
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -end-1 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[var(--app-surface)] bg-[#FE2B72] text-white shadow-md"
            >
              <Pencil className="h-4 w-4" strokeWidth={2.5} />
            </span>
          </button>

          <h2 className="mt-4 flex max-w-full items-center gap-1.5 text-2xl font-bold" data-testid="profile-name">
            <span className="truncate">{displayName}</span>
          </h2>
          <p className="mt-1 font-mono text-sm text-[var(--app-text-muted)]" data-testid="profile-id">
            {t('me.id', { id: shortId })}
          </p>
          {countryCode && country && (
            <p className="mt-2 flex items-center gap-2 text-base text-[var(--app-text-primary)]" data-testid="profile-country">
              <CountryFlag code={countryCode} round className="h-5 w-5" />
              <span>{country}</span>
            </p>
          )}

          {/* Deux chiffres : Fans et Suivis */}
          <dl className="mt-6 grid w-full max-w-xs grid-cols-2" data-testid="profile-counts">
            {(
              [
                ['fans', 'me.fans', counts?.fans],
                ['following', 'me.following', counts?.following],
              ] as const
            ).map(([id, label, value]) => (
              <div key={id} className="flex flex-col-reverse items-center gap-0.5" data-testid={`profile-${id}`}>
                <dt className="text-sm text-[var(--app-text-muted)]">{t(label)}</dt>
                <dd className="text-2xl font-bold">{value === undefined ? '–' : formatNumber(value)}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Carte Tokens (boutique) */}
        <section className="mt-6 grid gap-3 px-4 grid-cols-1">
          {isMan ? (
            <button
              type="button"
              onClick={() => router.push('/recharge')}
              className={`${CARD} cursor-pointer touch-manipulation active:scale-[0.98] transition-transform`}
              data-testid="profile-tokens"
            >
              <span className="flex w-full items-center gap-2 text-base font-medium text-[var(--app-text-muted)]">
                <Coins aria-hidden="true" className="h-5 w-5 text-amber-500" />
                {t('me.tokens')}
                {chevron}
              </span>
              <span className="text-3xl font-bold text-[var(--app-text-primary)]" data-testid="profile-tokens-value">
                {formatNumber(tokenBalance)}
              </span>
            </button>
          ) : (
            <div className={CARD} data-testid="profile-tokens">
              <span className="flex items-center gap-2 text-base font-medium text-[var(--app-text-muted)]">
                <Coins aria-hidden="true" className="h-5 w-5 text-amber-500" />
                {t('me.tokens')}
              </span>
              <span className="text-3xl font-bold text-[var(--app-text-primary)]" data-testid="profile-tokens-value">
                {formatNumber(tokenBalance)}
              </span>
            </div>
          )}
        </section>
        </>
      )}

      {/* Liste courte : une icône + un mot (pour les femmes, « Inviter » est dans la grille) */}
      <nav aria-label={t('me.title')} className="mt-6 px-4">
        <ul className="divide-y divide-[var(--app-border-subtle)] overflow-hidden rounded-2xl bg-[var(--app-surface-subtle)]" data-testid="profile-list">
          {isMan && (
            <li>
              <button type="button" onClick={() => router.push('/bonus')} className={ROW} data-testid="profile-bonus">
                <span className={`${ICON} bg-[#FE2B72]/10 text-[#FE2B72]`}>
                  <Gift aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('me.bonus')}
                {chevron}
              </button>
            </li>
          )}
          {!isFemale && (
            <li>
              {/* Page Inviter des hommes : son code, son lien et ses bonus de parrainage (parrainage_hommes.sql) */}
              <button type="button" onClick={() => router.push('/inviter')} className={ROW} data-testid="profile-invite">
                <span className={`${ICON} bg-sky-500/10 text-sky-600`}>
                  <UserPlus aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('me.invite')}
                {chevron}
              </button>
            </li>
          )}
          {install.visible && install.mode !== 'installed' && (
            <li>
              <button
                type="button"
                onClick={() => void install.start()}
                disabled={install.isPrompting}
                className={ROW}
                data-testid="profile-install"
                data-mode={install.mode}
              >
                <span className={`${ICON} bg-violet-500/10 text-violet-600`}>
                  <Download aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('install.button')}
                {chevron}
              </button>
              {install.sheet}
            </li>
          )}
          {needsVerification(profile) && (
            <li>
              <button type="button" onClick={() => router.push('/verification')} className={ROW} data-testid="profile-verification">
                <span className={`${ICON} bg-amber-500/10 text-amber-600`}>
                  <BadgeCheck aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('me.verification')}
                {chevron}
              </button>
            </li>
          )}
          <li>
            <button type="button" onClick={() => router.push('/notifications')} className={ROW} data-testid="profile-notifications">
              <span className={`${ICON} bg-rose-500/10 text-rose-600`}>
                <Bell aria-hidden="true" className="h-5 w-5" />
              </span>
              {t('push.title')}
              {chevron}
            </button>
          </li>
          <li>
            {supportNumber ? (
              <a
                href={whatsappHref(supportNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className={ROW}
                data-testid="profile-support"
              >
                <span className={`${ICON} bg-emerald-500/10 text-emerald-600`}>
                  <Headset aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('me.support')}
                {chevron}
              </a>
            ) : (
              <button type="button" onClick={() => showToast(t('me.supportSoon'))} className={ROW} data-testid="profile-support">
                <span className={`${ICON} bg-emerald-500/10 text-emerald-600`}>
                  <Headset aria-hidden="true" className="h-5 w-5" />
                </span>
                {t('me.support')}
                {chevron}
              </button>
            )}
          </li>
          {/* Admin : seulement pour les comptes administrateurs (vérifié côté serveur) */}
          <Suspense fallback={null}>
            <AdminRow isAdmin={isAdmin} className={ROW} icon={ICON} label={t('me.admin')} chevron={chevron} />
          </Suspense>
        </ul>
      </nav>

      {/* Informations légales : discrètes, sous la liste (comme en bas de la page d'accueil) */}
      <nav aria-label={t('common.legalNav')} className="mt-4 px-4" data-testid="profile-legal">
        <ul className="flex flex-wrap items-center justify-center gap-x-4 text-sm text-[var(--app-text-muted)]">
          {(
            [
              ['terms', 'common.terms'],
              ['privacy', 'common.privacy'],
              ['safety', 'common.safety'],
              // Femmes : la Charte des créatrices qu'elles ont acceptée
              ...(isFemale ? ([['charter', 'common.charter']] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <li key={key}>
              <Link
                href={LEGAL_PATHS[key]}
                className="inline-flex min-h-11 items-center px-1.5 underline-offset-2 hover:text-[var(--app-text-primary)] hover:underline"
                data-testid={`profile-legal-${key}`}
              >
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Se déconnecter : texte rouge discret, tout en bas (fenêtre de confirmation) */}
      <SignOutButton className="mt-2 px-4 pb-4" />

      {/* Message passager : en bas, au-dessus de la barre */}
      {toastMessage && (
        <div className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="profile-toast">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 ps-4 text-base text-[var(--app-text-primary)] shadow-2xl">
            <span className="font-medium [overflow-wrap:anywhere]">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t('me.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <BottomNav />
    </main>
  )
}
