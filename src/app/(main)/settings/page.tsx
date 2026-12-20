'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { signOutAndGoOffline } from '@/lib/auth/signOut'
import { BottomNav } from '@/components/navigation/BottomNav'
import { useTheme } from '@/contexts/ThemeContext'
import {
  ArrowLeft,
  User,
  Image as ImageIcon,
  FileText,
  BadgeCheck,
  Lock,
  Palette,
  Globe,
  Bell,
  Sliders,
  HelpCircle,
  AlertTriangle,
  FileCode,
  Shield,
  LogOut,
  ChevronRight,
  Sparkles,
  Check,
  Loader2,
  Info,
  X,
} from 'lucide-react'
import type { Profile } from '@/types/database'
import { useI18n } from '@/components/i18n/I18nProvider'
import { useMyVerification } from '@/lib/hooks/useMyVerification'
import { LEGAL_PATHS } from '@/content/legal/constants'

export default function SettingsPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { currentTheme, themeId, setTheme, availableThemes } = useTheme()
  const { t, locale, dir } = useI18n()

  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const { verification } = useMyVerification(profile?.gender === 'female')
  const verificationStatus = verification?.status ?? 'not_submitted'
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Notifications toggle simulé
  const [notificationsEnabled, setNotificationsEnabled] = useState(true)

  useEffect(() => {
    let isMounted = true

    async function checkAuth() {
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

        if (isMounted) {
          setProfile(p)
          setIsLoading(false)
        }
      } catch (err) {
        console.error('Erreur chargement paramètres:', err)
        if (isMounted) setIsLoading(false)
      }
    }

    checkAuth()

    return () => {
      isMounted = false
    }
  }, [router, supabase])

  const showToast = (message: string) => {
    setToastMessage(message)
    setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current))
    }, 3500)
  }

  const handleSignOut = async () => {
    try {
      setIsLoggingOut(true)
      await signOutAndGoOffline(supabase)
      router.push('/login')
      router.refresh()
    } catch {
      setIsLoggingOut(false)
      showToast('Erreur lors de la déconnexion')
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-[var(--app-primary)] border-t-transparent animate-spin" />
        <p className="text-xs text-[var(--app-text-muted)] font-medium tracking-wide">
          Chargement de vos paramètres...
        </p>
      </div>
    )
  }

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-32 sm:pb-36 transition-colors duration-200">
      {/* Toast de notification */}
      {toastMessage && (
        <div className="fixed top-5 inset-x-4 max-w-md mx-auto z-50 animate-in fade-in slide-in-from-top duration-300">
          <div className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-primary)] text-[var(--app-text-primary)] text-xs flex items-center justify-between shadow-2xl backdrop-blur-xl gap-3">
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-[var(--app-primary)] shrink-0" />
              <span className="font-medium">{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* En-tête */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center justify-between transition-colors duration-200">
        <button
          type="button"
          onClick={() => router.push('/profile')}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text-secondary)] hover:text-[var(--app-primary)] hover:border-[var(--app-primary)] shadow-sm transition-all duration-200 active:scale-95 cursor-pointer"
          title="Retour au profil"
          aria-label="Retour au profil"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <h1 className="text-base font-extrabold tracking-tight text-[var(--app-text-primary)]">
            Paramètres
          </h1>
          <p className="text-[10px] text-[var(--app-text-muted)] font-medium">
            Personnalisez votre expérience Karea
          </p>
        </div>

        <div className="w-11 h-11" />
      </header>

      {/* Contenu principal */}
      <div className="p-4 space-y-6 flex-1">
        {/* SECTION A — MON COMPTE */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--app-text-muted)] px-2 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Mon compte</span>
          </h2>

          <div className="bg-[var(--app-surface)] rounded-3xl border border-[var(--app-border)] shadow-sm divide-y divide-[var(--app-border-subtle)] overflow-hidden transition-colors duration-200">
            {/* Modifier mon profil */}
            <button
              type="button"
              onClick={() => showToast('Modification du profil bientôt disponible')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <User className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Modifier mon profil
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Pseudo, bio et informations visibles
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Photos et médias */}
            <button
              type="button"
              onClick={() => showToast('Gestion des photos bientôt disponible')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Photos et médias
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Photo de profil et galerie personnelle
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Informations personnelles */}
            <button
              type="button"
              onClick={() => showToast('Informations personnelles bientôt disponibles')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Informations personnelles
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Email, profil ({profile?.gender === 'female' ? 'Femme' : 'Homme'}), pays ({profile?.country || 'CI'})
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Vérification du profil (femmes uniquement : les hommes n'ont aucune vérification) */}
            {profile?.gender === 'female' && (
              <button
                type="button"
                onClick={() => router.push(verificationStatus === 'verified' ? '/profile' : '/verification')}
                className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
              >
                <div lang={locale} dir={dir} className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      verificationStatus === 'verified'
                        ? 'bg-sky-500/15 text-sky-500'
                        : verificationStatus === 'rejected'
                          ? 'bg-red-500/15 text-red-500'
                          : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    <BadgeCheck className="w-4 h-4" />
                  </div>
                  <div className="text-start">
                    <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                      {t('verification.cardTitle')}
                    </span>
                    <span className="text-[10px] text-[var(--app-text-muted)] font-semibold">
                      {t(`verification.status.${verificationStatus}`)}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
              </button>
            )}

            {/* Confidentialité et sécurité */}
            <button
              type="button"
              onClick={() => showToast('Options de sécurité bientôt disponibles')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Confidentialité et sécurité
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Mot de passe et autorisations
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </section>

        {/* SECTION B — PRÉFÉRENCES & THÈMES (POUR HOMMES ET FEMMES) */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--app-text-muted)] px-2 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Préférences & Thèmes</span>
          </h2>

          <div className="bg-[var(--app-surface)] rounded-3xl border border-[var(--app-border)] shadow-sm divide-y divide-[var(--app-border-subtle)] overflow-hidden transition-colors duration-200">
            {/* Apparence et thèmes */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center">
                    <Palette className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                      Apparence et thèmes
                    </span>
                    <span className="text-[10px] text-[var(--app-text-muted)]">
                      {currentTheme.name} ({currentTheme.type === 'light' ? 'Clair' : 'Sombre'})
                    </span>
                  </div>
                </div>

                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[var(--app-primary-subtle)] text-[var(--app-primary)] font-bold border border-[var(--app-primary)]">
                  4 thèmes actifs
                </span>
              </div>

              {/* Grille de sélection des 4 thèmes officiels */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {availableThemes.map((theme) => {
                  const isSelected = themeId === theme.id

                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={async () => {
                        await setTheme(theme.id)
                        showToast(`Thème « ${theme.name} » activé avec succès`)
                      }}
                      className={`p-3 rounded-2xl border text-left flex flex-col justify-between transition-all duration-200 cursor-pointer ${
                        isSelected
                          ? 'border-[var(--app-primary)] bg-[var(--app-primary-subtle)] shadow-sm ring-2 ring-[var(--app-primary)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-primary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-sm"
                            style={{ backgroundColor: theme.primaryColor }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-sm"
                            style={{ backgroundColor: theme.bgColor }}
                          />
                        </div>
                        {isSelected && (
                          <div
                            className="w-4 h-4 rounded-full flex items-center justify-center text-white"
                            style={{ backgroundColor: theme.primaryColor }}
                          >
                            <Check className="w-2.5 h-2.5" />
                          </div>
                        )}
                      </div>

                      <div className="mt-2.5">
                        <span className="text-xs font-bold text-[var(--app-text-primary)] block leading-tight">
                          {theme.name}
                        </span>
                        <span className="text-[9px] text-[var(--app-text-muted)] font-medium">
                          {theme.type === 'light' ? 'Clair' : 'Sombre'} • {theme.description.split(',')[0]}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Langue de l'application */}
            <button
              type="button"
              onClick={() => showToast('Langue : Français (par défaut)')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Langue de l’application
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Français (langue principale)
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[var(--app-primary)]">FR</span>
            </button>

            {/* Notifications */}
            <div className="px-4 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Notifications
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Appels entrants, messages et cadeaux
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setNotificationsEnabled(!notificationsEnabled)
                  showToast(
                    !notificationsEnabled
                      ? 'Notifications activées'
                      : 'Notifications désactivées'
                  )
                }}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                  notificationsEnabled
                    ? 'bg-[var(--app-primary)] justify-end'
                    : 'bg-[var(--app-border)] justify-start'
                }`}
                aria-label="Activer ou désactiver les notifications"
              >
                <div className="w-5 h-5 rounded-full bg-white shadow-md" />
              </button>
            </div>

            {/* Préférences de découverte */}
            <button
              type="button"
              onClick={() => showToast('Filtres de découverte bientôt disponibles')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <Sliders className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Préférences de découverte
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Tranche d’âge, filtres de distance
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </section>

        {/* SECTION C — ASSISTANCE */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--app-text-muted)] px-2 flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Assistance</span>
          </h2>

          <div className="bg-[var(--app-surface)] rounded-3xl border border-[var(--app-border)] shadow-sm divide-y divide-[var(--app-border-subtle)] overflow-hidden transition-colors duration-200">
            {/* Centre d'aide */}
            <button
              type="button"
              onClick={() => showToast('Centre d’aide : support@karea.app')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Centre d’aide
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Questions fréquentes et guides Karea
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Signaler un problème */}
            <button
              type="button"
              onClick={() => showToast('Pour signaler un problème : contact@karea.app')}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Signaler un problème
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Bug technique ou comportement inapproprié
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Conditions d'utilisation */}
            <button
              type="button"
              onClick={() => router.push(LEGAL_PATHS.terms)}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <FileCode className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Conditions d’utilisation
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Règles de communauté et engagements
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Politique de confidentialité */}
            <button
              type="button"
              onClick={() => router.push(LEGAL_PATHS.privacy)}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--app-surface-subtle)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--app-primary-subtle)] text-[var(--app-primary)] flex items-center justify-center transition-transform group-hover:scale-105">
                  <Shield className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-bold text-[var(--app-text-primary)] block">
                    Politique de confidentialité
                  </span>
                  <span className="text-[10px] text-[var(--app-text-muted)]">
                    Protection des données personnelles
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--app-text-muted)] group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </section>

        {/* SECTION D — SESSION */}
        <section className="space-y-2 pt-2">
          <div className="bg-[var(--app-surface)] rounded-3xl border border-rose-500/20 shadow-sm overflow-hidden p-2 transition-colors duration-200">
            <button
              type="button"
              onClick={handleSignOut}
              disabled={isLoggingOut}
              className="w-full py-3.5 px-4 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 active:scale-[0.99] text-rose-500 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isLoggingOut ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                  <span>Déconnexion en cours...</span>
                </>
              ) : (
                <>
                  <LogOut className="w-4 h-4 text-rose-500" />
                  <span>Se déconnecter</span>
                </>
              )}
            </button>
          </div>

          <p className="text-center text-[10px] text-[var(--app-text-muted)] pt-1 font-medium">
            Karea App • Version 1.0.4
          </p>
        </section>
      </div>

      {/* Barre de navigation inférieure */}
      <BottomNav />
    </main>
  )
}
