'use client'

import React, { useEffect, useState, useMemo } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { BottomNav } from '@/components/navigation/BottomNav'
import { SignOutButton } from '@/components/auth/SignOutButton'
import { getCountryFlag } from '@/lib/utils/country'
import { useTheme } from '@/contexts/ThemeContext'
import { ProfileGallery } from '@/components/photos/ProfileGallery'
import {
  User,
  Coins,
  Wallet,
  Sparkles,
  MapPin,
  Lock,
  ArrowUpRight,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Settings,
  Palette,
  ChevronRight,
} from 'lucide-react'
import type { Profile } from '@/types/database'

export default function ProfilePage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { currentTheme } = useTheme()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isMounted = true

    async function loadProfile() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          router.push('/login')
          return
        }

        const { data: p } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle<Profile>()

        if (!p?.gender) {
          router.push('/onboarding')
          return
        }

        if (isMounted) {
          setProfile(p)
          setIsLoading(false)
        }
      } catch {
        if (isMounted) setIsLoading(false)
      }
    }

    loadProfile()

    return () => {
      isMounted = false
    }
  }, [router, supabase])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-[var(--app-primary)] border-t-transparent animate-spin" />
        <p className="text-xs text-[var(--app-text-muted)] font-medium">Chargement du profil...</p>
      </div>
    )
  }

  const displayName = profile?.first_name || 'Utilisateur'
  const isFemale = profile?.gender === 'female'
  const countryInfo = getCountryFlag(profile?.country || profile?.city || 'CI')
  const formattedId = profile?.id ? `ID-${profile.id.slice(0, 8).toUpperCase()}` : 'ID-000000'

  // Soldes réels en base Supabase (entiers stricts)
  const tokenBalance = Math.floor(Number(profile?.token_balance || 0))
  const femaleEarnedTokens = Math.floor(Number(profile?.earned_tokens || 0))
  // Conversion illustrative en FCFA (par exemple 1 token = 20 FCFA ou affichage tokens)
  const femaleEarningsFCFA = Math.round(femaleEarnedTokens * 20)

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-32 sm:pb-36 transition-colors duration-200">
      {/* Halos lumineux d'ambiance adaptés au thème */}
      <div className="absolute top-0 -left-20 w-72 h-72 bg-[var(--app-halo-1)] rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 -right-20 w-72 h-72 bg-[var(--app-halo-2)] rounded-full blur-3xl pointer-events-none" />

      {/* En-tête */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center justify-between transition-colors duration-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-2xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] border border-[var(--app-primary)] flex items-center justify-center shadow-sm">
            <User className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-[var(--app-text-primary)]">
              Mon Profil
            </h1>
            <p className="text-[10px] text-[var(--app-text-muted)] font-medium">
              Paramètres du compte et portefeuille
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Bouton Paramètres (identique et disponible pour hommes et femmes) */}
          <button
            type="button"
            onClick={() => router.push('/settings')}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-secondary)] hover:text-[var(--app-primary)] hover:border-[var(--app-primary)] flex items-center justify-center shadow-sm transition-all duration-200 active:scale-95 cursor-pointer"
            title="Paramètres de l'application"
            aria-label="Accéder aux paramètres de l'application"
          >
            <Settings className="w-5 h-5 transition-transform duration-200 hover:rotate-45" />
          </button>

          <SignOutButton />
        </div>
      </header>

      {/* Contenu principal */}
      <div className="p-5 space-y-5 flex-1">
        {/* Carte d'identité principale */}
        <div className="p-5 rounded-3xl bg-[var(--app-card-gradient)] border border-[var(--app-border)] shadow-xl relative overflow-hidden space-y-4 transition-colors duration-200">
          <div className="flex items-center gap-4">
            {/* Photo de profil */}
            <div className="relative w-20 h-20 rounded-full border-2 border-[var(--app-primary)] overflow-hidden shrink-0 shadow-md">
              {profile?.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt={displayName}
                  fill
                  className="object-cover"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center text-2xl font-extrabold text-white"
                  style={{ backgroundImage: currentTheme.buttonGradient }}
                >
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            {/* Infos texte */}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-lg font-extrabold text-[var(--app-text-primary)] truncate drop-shadow">
                  {displayName}
                </h2>
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>

              <p className="text-xs font-mono text-[var(--app-text-muted)]">{formattedId}</p>

              {/* Pays avec drapeau */}
              <div className="flex items-center gap-1.5 pt-0.5">
                <span className="text-base leading-none">{countryInfo.flag}</span>
                <span className="text-xs text-[var(--app-text-secondary)] font-medium">
                  {profile?.city ? `${profile.city}, ` : ''}
                  {countryInfo.name}
                </span>
              </div>
            </div>
          </div>

          {/* Badge Genre verrouillé */}
          <div className="pt-2 border-t border-[var(--app-border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--app-text-muted)]">Genre (verrouillé)</span>
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--app-surface-subtle)] border border-[var(--app-border)] text-[var(--app-text-secondary)] font-semibold text-[11px]">
              <Lock className="w-3 h-3 text-[var(--app-accent)]" />
              <span>{isFemale ? 'Femme' : 'Homme'}</span>
            </div>
          </div>
        </div>

        {/* Section Ma galerie de photos */}
        {profile?.id && <ProfileGallery userId={profile.id} editable />}

        {/* Section Portefeuille / Tokens */}
        <div className="space-y-3">
          <h3 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Portefeuille & Soldes</span>
          </h3>

          <div className="grid grid-cols-1 gap-3">
            {/* CÔTÉ HOMME : Solde de Tokens + Bouton Recharger */}
            {!isFemale && (
              <>
                <div className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-between shadow-sm transition-colors duration-200">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--app-primary-subtle)] border border-[var(--app-primary)]/30 flex items-center justify-center text-[var(--app-primary)]">
                      <Coins className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--app-text-muted)] font-medium">Solde de Tokens</span>
                      <p className="text-lg font-black text-[var(--app-text-primary)]">{tokenBalance} Tokens</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => router.push('/recharge')}
                    className="px-4 py-2 rounded-xl text-white text-xs font-bold shadow-md hover:scale-105 active:scale-95 transition-all cursor-pointer"
                    style={{ backgroundImage: currentTheme.buttonGradient }}
                  >
                    Recharger
                  </button>
                </div>

                {/* Raccourci 🎁 Bonus Quotidien */}
                <div
                  onClick={() => router.push('/bonus')}
                  className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-primary)] transition-all flex items-center justify-between shadow-sm cursor-pointer group active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shadow-sm group-hover:scale-105 transition-transform text-white"
                      style={{ backgroundImage: currentTheme.buttonGradient }}
                    >
                      🎁
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[var(--app-text-primary)]">Bonus</span>
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--app-primary-subtle)] text-[var(--app-primary)] text-[10px] font-black border border-[var(--app-primary)]/30">
                          Quotidien
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--app-text-muted)] font-medium">
                        Récupérez vos pièces gratuites
                      </p>
                    </div>
                  </div>

                  <div className="px-3.5 py-1.5 rounded-xl bg-[var(--app-surface-subtle)] border border-[var(--app-border)] group-hover:bg-[var(--app-primary)] group-hover:border-[var(--app-primary)] group-hover:text-white text-[var(--app-text-secondary)] text-xs font-bold transition-all flex items-center gap-1">
                    <span>Récupérer</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </>
            )}

            {/* CÔTÉ FEMME : Gains Vidéo Générés + Bouton Retirer mes gains */}
            {isFemale && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/20 via-[var(--app-surface)] to-[var(--app-surface)] border border-emerald-500/30 flex items-center justify-between shadow-sm transition-colors duration-200">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] text-emerald-500 font-bold uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-emerald-500" />
                      Gains Vidéo Générés
                    </span>
                    <p className="text-xl font-black text-emerald-500">
                      {femaleEarnedTokens} <span className="text-sm font-semibold">tokens</span>
                    </p>
                    <p className="text-[11px] text-emerald-600 font-medium">
                      ≈ {femaleEarningsFCFA.toLocaleString('fr-FR')} FCFA
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => router.push('/retrait')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-950/40 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span>Retirer mes gains</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Section Accès Paramètres & Thèmes (visible et accessible pour Hommes et Femmes) */}
        <div className="space-y-3">
          <h3 className="text-xs uppercase tracking-wider font-bold text-[var(--app-text-muted)] px-1 flex items-center gap-1.5">
            <Settings className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Paramètres & Personnalisation</span>
          </h3>

          <div
            onClick={() => router.push('/settings')}
            className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-primary)] transition-all flex items-center justify-between shadow-sm cursor-pointer group active:scale-[0.99]"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center text-lg shadow-sm group-hover:scale-105 transition-transform">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[var(--app-text-primary)]">
                    Thème & Apparence
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-[var(--app-primary)] bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center gap-1">
                    <span
                      className="w-2 h-2 rounded-full inline-block"
                      style={{ backgroundColor: currentTheme.primaryColor }}
                    />
                    {currentTheme.name}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--app-text-muted)] font-medium">
                  Personnalisez l’ambiance parmi les 4 thèmes Karea
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 text-[var(--app-text-muted)] group-hover:text-[var(--app-primary)] transition-colors">
              <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
        </div>
      </div>

      {/* Barre de navigation du bas */}
      <BottomNav />
    </main>
  )
}
