'use client'

import { BadgeCheck, ChevronRight, ClipboardList, Coins, Crown, MessageCircleMore, Pencil, Settings, Star, UserPlus, UserRound, Wallet, type LucideIcon } from 'lucide-react'
import { CountryFlag } from '@/components/gallery/CountryFlag'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import type { MessageKey } from '@/lib/i18n/translate'
import { RATE_EXAMPLE_CREDITS, formatUsdFloor } from '@/lib/currency'
import { formatAverage } from '@/lib/ratings'
import { calculateAge } from '@/lib/utils/age'
import { countryName, toCountryCode } from '@/lib/utils/country'
import { ProfileCompletionBanner } from '@/components/profile/ProfileCompletionBanner'
import { WelcomeMessageCard } from '@/components/profile/WelcomeMessageCard'
import type { MyWelcomeMessage, Profile } from '@/types/database'

interface Tile {
  id: string
  label: string
  icon: LucideIcon
  tint: string
  /** Pas encore construit : « Bientôt disponible » */
  soon?: boolean
  value?: string
  onClick?: () => void
}

/**
 * Haut du profil des femmes : photo, prénom et âge, pays, badge « Vérifiée »,
 * grande carte des crédits (→ page Crédits), grille de 6 cases et carte « Mon message d'accueil ».
 * Tant que la bio ou le message d'accueil manque, un bandeau en haut ouvre la case à remplir.
 */
export function WomanProfileHome({
  profile,
  counts,
  onEdit,
  onSettings,
  onCredits,
  rateUsd,
  level,
  onLevel,
  tasksToClaim,
  onTasks,
  ratingAverage,
  onRating,
  onChatSettings,
  onInvite,
  onToast,
  welcome,
  welcomeEditRequest,
  onWelcomeSaved,
  onCompleteBio,
  onCompleteWelcome,
}: {
  profile: Profile
  counts: { fans: number; following: number } | null
  onEdit: () => void
  onSettings: () => void
  onCredits: () => void
  /** Valeur d'un crédit au retrait, en dollars (app_config) ; null tant qu'elle n'est pas chargée ou illisible */
  rateUsd: number | null
  /** Niveau calculé par le serveur ; null tant qu'il n'est pas chargé */
  level: number | null
  onLevel: () => void
  /** Tâches finies pas encore réclamées ; null tant qu'elles ne sont pas chargées */
  tasksToClaim: number | null
  onTasks: () => void
  /** Note moyenne calculée par le serveur ; null avant le nombre minimal de notes */
  ratingAverage: number | null
  onRating: () => void
  onChatSettings: () => void
  onInvite: () => void
  onToast: (message: string) => void
  /** Message d'accueil et ce qui manque au profil (serveur) ; null tant qu'il n'est pas chargé */
  welcome: MyWelcomeMessage | null
  /** Chaque nouvelle valeur ouvre la case du message d'accueil */
  welcomeEditRequest: number
  onWelcomeSaved: (next: MyWelcomeMessage) => void
  onCompleteBio: () => void
  onCompleteWelcome: () => void
}) {
  const { t, locale } = useI18n()
  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)
  const name = profile.first_name || t('gallery.noName')
  const age = profile.birthdate ? calculateAge(profile.birthdate) : NaN
  const countryCode = toCountryCode(profile.country)
  const country = countryCode ? countryName(countryCode, locale, (key) => t(key as MessageKey)) : null
  const credits = Math.floor(Number(profile.earned_tokens ?? 0))
  const tokens = Math.floor(Number(profile.token_balance ?? 0))
  // Valeur en dollars du solde et ligne « 100 crédits = 1 $ » : même calcul que la page Crédits
  const creditsUsd = rateUsd !== null ? formatUsdFloor(credits * rateUsd, locale, 2) : null
  const rateLine =
    rateUsd !== null
      ? t('me.creditsRate', { credits: formatNumber(RATE_EXAMPLE_CREDITS), amount: formatUsdFloor(RATE_EXAMPLE_CREDITS * rateUsd, locale, 0) })
      : null

  const tiles: Tile[] = [
    {
      id: 'tasks',
      label: t('me.tasks'),
      icon: ClipboardList,
      tint: 'bg-amber-500/10 text-amber-600',
      value: tasksToClaim ? t('me.tasksToClaim', { count: formatNumber(tasksToClaim) }) : undefined,
      onClick: onTasks,
    },
    {
      id: 'tokens',
      label: t('me.tokens'),
      icon: Coins,
      tint: 'bg-yellow-500/15 text-yellow-600',
      value: formatNumber(tokens),
      onClick: () => onToast(t('me.tokensBalance', { count: formatNumber(tokens) })),
    },
    {
      id: 'chat',
      label: t('me.chatSettings'),
      icon: MessageCircleMore,
      tint: 'bg-sky-500/10 text-sky-600',
      value: profile.price_per_minute ? t('me.priceValue', { price: formatNumber(Math.floor(Number(profile.price_per_minute))) }) : undefined,
      onClick: onChatSettings,
    },
    {
      id: 'level',
      label: t('me.level'),
      icon: Crown,
      tint: 'bg-violet-500/10 text-violet-600',
      value: level !== null ? formatNumber(level) : undefined,
      onClick: onLevel,
    },
    {
      id: 'rating',
      label: t('me.rating'),
      icon: Star,
      tint: 'bg-orange-500/10 text-orange-500',
      value: ratingAverage !== null ? t('me.ratingValue', { average: formatAverage(ratingAverage, locale) }) : undefined,
      onClick: onRating,
    },
    { id: 'invite', label: t('me.invite'), icon: UserPlus, tint: 'bg-emerald-500/10 text-emerald-600', onClick: onInvite },
  ]

  const iconButton =
    'flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]'

  return (
    <>
      {/* Crayon (modifier le profil) et roue (paramètres) en haut à droite */}
      <div className="flex justify-end gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onEdit} aria-label={t('me.edit')} className={iconButton} data-testid="profile-edit">
          <Pencil aria-hidden="true" className="h-6 w-6" strokeWidth={1.75} />
        </button>
        <button type="button" onClick={onSettings} aria-label={t('me.settings')} className={iconButton} data-testid="profile-settings">
          <Settings aria-hidden="true" className="h-7 w-7" strokeWidth={1.5} />
        </button>
      </div>

      {/* Bio ou message d'accueil vide : bandeau qui ouvre directement la case à remplir */}
      <ProfileCompletionBanner missing={welcome?.missing} onBio={onCompleteBio} onWelcome={onCompleteWelcome} className="mx-4 mb-4" />

      {/* Photo ronde, prénom et âge, drapeau et pays, badge « Vérifiée » */}
      <section className="flex items-center gap-4 px-5" data-testid="profile-header">
        <button
          type="button"
          onClick={onEdit}
          aria-label={t('me.edit')}
          className="h-24 w-24 shrink-0 overflow-hidden rounded-full bg-[var(--app-surface-subtle)] ring-4 ring-[#FE2B72]/20 cursor-pointer touch-manipulation"
          data-testid="profile-avatar-button"
        >
          {profile.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" data-testid="profile-avatar" />
          ) : (
            <span className="flex h-full w-full items-center justify-center">
              <UserRound aria-hidden="true" className="h-12 w-12 text-[var(--app-text-muted)]" strokeWidth={1.5} />
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl font-bold" data-testid="profile-name">
            {Number.isFinite(age) && age > 0 ? t('me.nameAge', { name, age }) : name}
          </h2>
          {countryCode && country && (
            <p className="mt-1 flex items-center gap-2 text-base text-[var(--app-text-primary)]" data-testid="profile-country">
              <CountryFlag code={countryCode} round className="h-5 w-5 shrink-0" />
              <span className="truncate">{country}</span>
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {profile.is_verified && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-2.5 py-1 text-xs font-bold text-white shadow-sm"
                data-testid="profile-verified"
              >
                <BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" />
                {t('me.verified')}
              </span>
            )}
            <span className="text-sm text-[var(--app-text-muted)]" data-testid="profile-counts">
              {counts ? `${formatNumber(counts.fans)} ${t('me.fans')} · ${formatNumber(counts.following)} ${t('me.following')}` : null}
            </span>
          </div>
        </div>
      </section>

      {/* Grande carte des crédits : ouvre la page Crédits */}
      <div className="mt-6 px-4">
        <button
          type="button"
          onClick={onCredits}
          className={`flex w-full flex-col gap-1 rounded-3xl ${BRAND_GRADIENT} p-5 text-start text-white shadow-lg shadow-[#FE2B72]/25 cursor-pointer touch-manipulation transition-transform active:scale-[0.98]`}
          data-testid="profile-credits"
        >
          <span className="flex w-full items-center gap-2 text-base font-semibold text-white/90">
            <Wallet aria-hidden="true" className="h-5 w-5" />
            {t('me.creditsCard')}
            <ChevronRight aria-hidden="true" className="ms-auto h-5 w-5 rtl:rotate-180" />
          </span>
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-5xl font-black tracking-tight" data-testid="profile-credits-value">
              {formatNumber(credits)}
            </span>
            {creditsUsd && (
              <span className="rounded-full bg-white/20 px-3 py-1 text-lg font-bold" data-testid="profile-credits-usd">
                ≈ {creditsUsd}
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-white/85">
            {rateLine && (
              <>
                <span data-testid="profile-credits-rate">{rateLine}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{t('me.creditsCardHint')}</span>
          </span>
        </button>
      </div>

      {/* Grille de 6 cases */}
      <ul className="mt-4 grid grid-cols-3 gap-3 px-4" data-testid="profile-grid">
        {tiles.map((tile) => (
          <li key={tile.id}>
            <button
              type="button"
              onClick={tile.soon ? () => onToast(t('me.soon')) : tile.onClick}
              className="flex h-full min-h-28 w-full flex-col items-center justify-center gap-1.5 rounded-2xl bg-[var(--app-surface-subtle)] px-2 py-3 text-center cursor-pointer touch-manipulation transition-transform active:scale-[0.97]"
              data-testid={`profile-tile-${tile.id}`}
              data-soon={tile.soon ? 'true' : undefined}
            >
              <span className={`flex h-11 w-11 items-center justify-center rounded-full ${tile.tint}`}>
                <tile.icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="text-sm font-semibold leading-tight text-[var(--app-text-primary)]">{tile.label}</span>
              {tile.value !== undefined && (
                <span className="text-xs font-bold text-[var(--app-text-secondary)]" data-testid={`profile-tile-${tile.id}-value`}>
                  {tile.value}
                </span>
              )}
              {tile.soon && <span className="text-[11px] font-medium text-[var(--app-text-muted)]">{t('me.soonTag')}</span>}
            </button>
          </li>
        ))}
      </ul>

      {/* Mon message d'accueil (envoyé par le serveur aux nouveaux hommes quand elle est en ligne) */}
      {welcome && <WelcomeMessageCard welcome={welcome} firstName={name} editRequest={welcomeEditRequest} onSaved={onWelcomeSaved} />}
    </>
  )
}
