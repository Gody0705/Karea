'use client'

import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  ArrowLeft,
  Coins,
  Sparkles,
  Flame,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Zap,
  Calendar,
  Gift,
} from 'lucide-react'
import type { Profile } from '@/types/database'

interface DailyBonusStatus {
  success: boolean
  is_eligible?: boolean
  enabled?: boolean
  today?: string
  claimed_today?: boolean
  current_streak?: number
  next_streak?: number
  next_amount?: number
  amount_normal?: number
  amount_streak?: number
  streak_target?: number
  error?: string
}

export default function BonusPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [profile, setProfile] = useState<Profile | null>(null)
  const [status, setStatus] = useState<DailyBonusStatus | null>(null)
  const [tokenBalance, setTokenBalance] = useState<number>(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isClaiming, setIsClaiming] = useState(false)
  const [claimSuccessMessage, setClaimSuccessMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const loadBonusData = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        router.push('/login')
        return
      }

      // 1. Profil
      const { data: p } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle<Profile>()

      if (!p) {
        router.push('/onboarding')
        return
      }

      // RÈGLE : Le bonus quotidien est réservé aux comptes hommes
      if (p.gender === 'female') {
        router.push('/profile')
        return
      }

      setProfile(p)
      setTokenBalance(Math.floor(Number(p.token_balance || 0)))

      // 2. Statut du bonus via RPC get_daily_bonus_status
      const { data: statusData, error: statusErr } = await supabase.rpc('get_daily_bonus_status')

      if (statusErr) {
        console.warn('Erreur get_daily_bonus_status:', statusErr.message)
      } else if (statusData) {
        setStatus(statusData as DailyBonusStatus)
      }
    } catch (err) {
      console.error('Erreur chargement bonus:', err)
    } finally {
      setIsLoading(false)
    }
  }, [router, supabase])

  useEffect(() => {
    loadBonusData()
  }, [loadBonusData])

  const handleClaim = async () => {
    if (isClaiming || status?.claimed_today) return
    setIsClaiming(true)
    setErrorMessage(null)
    setClaimSuccessMessage(null)

    try {
      const { data, error } = await supabase.rpc('claim_daily_bonus')

      if (error) {
        setErrorMessage(error.message)
        return
      }

      const res = data as any
      if (!res?.success) {
        setErrorMessage(res?.error || 'Impossible de réclamer le bonus.')
        return
      }

      // Mise à jour du solde local
      if (typeof res.new_balance === 'number') {
        setTokenBalance(res.new_balance)
      } else if (res.amount) {
        setTokenBalance((prev) => prev + Number(res.amount))
      }

      // Notification visuelle
      setClaimSuccessMessage(`+${res.amount} pièces ajoutées à votre solde ! 🎁`)

      // Recharger le statut pour mettre à jour la frise
      await loadBonusData()
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erreur lors de la réclamation.')
    } finally {
      setIsClaiming(false)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0D0B0B] text-stone-100 flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 rounded-full border-2 border-[#E05A47] border-t-transparent animate-spin" />
        <p className="text-xs text-stone-400 font-medium">Chargement du bonus quotidien...</p>
      </div>
    )
  }

  const streakTarget = status?.streak_target || 3
  const currentStreak = status?.current_streak || 0
  const claimedToday = Boolean(status?.claimed_today)
  const nextAmount = status?.next_amount || 2
  const amountNormal = status?.amount_normal || 2
  const amountStreak = status?.amount_streak || 3

  // Le jour actif dans le cycle de 3 jours (1 à 3)
  const displayedDayNumber = claimedToday
    ? Math.min(currentStreak, streakTarget)
    : Math.min((status?.next_streak || 1), streakTarget)

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-10 transition-colors duration-200">
      {/* Ambiance lumineuse */}
      <div
        className="absolute top-0 -left-20 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-15"
        style={{ background: 'var(--app-primary)' }}
      />
      <div
        className="absolute top-1/4 -right-20 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-10"
        style={{ background: 'var(--app-accent)' }}
      />

      {/* En-tête */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center justify-between">
        <button
          type="button"
          onClick={() => router.push('/profile')}
          className="w-9 h-9 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:border-[var(--app-border-hover)] transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <h1 className="text-base font-extrabold tracking-tight text-[var(--app-text-primary)]">
            Bonus Quotidien
          </h1>
          <p className="text-[10px] text-[var(--app-text-muted)] font-medium">Récompense de fidélité</p>
        </div>

        <div className="w-9" />
      </header>

      <div className="p-5 space-y-5 flex-1">
        {/* Message de succès après réclamation */}
        {claimSuccessMessage && (
          <div className="p-4 rounded-3xl bg-[var(--app-surface)] border border-emerald-500/50 text-emerald-300 text-xs font-bold shadow-2xl flex items-center justify-between animate-in zoom-in-95 duration-300">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-emerald-400 animate-spin" />
              <span>{claimSuccessMessage}</span>
            </div>
            <span className="text-emerald-400 font-black font-mono">✓</span>
          </div>
        )}

        {/* Message d'erreur */}
        {errorMessage && (
          <div className="p-4 rounded-3xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs font-semibold shadow-xl">
            {errorMessage}
          </div>
        )}

        {/* Solde actuel de l'utilisateur */}
        <div className="p-4 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shadow-inner">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider font-bold text-[var(--app-text-muted)]">
                Mon solde de tokens
              </span>
              <p className="text-xl font-black text-[var(--app-text-primary)] font-mono leading-tight">
                {tokenBalance}{' '}
                <span className="text-xs font-semibold text-amber-400">Tokens</span>
              </p>
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-full bg-[var(--app-bg)] border border-[var(--app-border)] text-[var(--app-text-secondary)] text-[11px] font-bold flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-[var(--app-primary)]" />
            <span>Série : {currentStreak} j</span>
          </div>
        </div>

        {/* Carte principale de la Série */}
        <div className="p-5 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-primary)]/40 shadow-2xl space-y-4 relative overflow-hidden">
          {/* Ruban en haut */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div
                style={{ background: 'var(--app-button-gradient)' }}
                className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-md shadow-black/30"
              >
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-[var(--app-text-primary)]">
                  {claimedToday ? 'Bonus du jour récupéré !' : 'Réclamez votre bonus'}
                </h2>
                <p className="text-[11px] text-[var(--app-text-muted)] font-medium">
                  {claimedToday
                    ? 'Revenez demain pour continuer votre série'
                    : `Série actuelle : Jour ${displayedDayNumber} sur ${streakTarget}`}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 font-black text-xs font-mono">
              <Flame className="w-3 h-3 text-amber-400 fill-amber-400" />
              <span>
                Jour {displayedDayNumber}/{streakTarget}
              </span>
            </div>
          </div>

          {/* Frise visuelle des 3 jours consécutifs */}
          <div className="pt-2">
            <div className="grid grid-cols-3 gap-2.5">
              {[1, 2, 3].map((day) => {
                const isCompleted = claimedToday
                  ? currentStreak >= day
                  : currentStreak >= day
                const isCurrent = claimedToday
                  ? currentStreak === day
                  : (status?.next_streak || 1) === day
                const dayReward = day >= streakTarget ? amountStreak : amountNormal

                return (
                  <div
                    key={day}
                    className={`relative p-3.5 rounded-2xl border flex flex-col items-center text-center gap-1.5 transition-all ${
                      isCompleted
                        ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200 shadow-md shadow-emerald-950/30'
                        : isCurrent && !claimedToday
                        ? 'bg-[var(--app-bg)] border-[var(--app-primary)] text-[var(--app-text-primary)] shadow-lg ring-2 ring-[var(--app-primary)]/40 scale-[1.02]'
                        : 'bg-[var(--app-bg)]/60 border-[var(--app-border)] text-[var(--app-text-muted)] opacity-70'
                    }`}
                  >
                    {/* Badge jour */}
                    <span className="text-[10px] uppercase font-bold tracking-wider">
                      Jour {day}
                    </span>

                    {/* Icône & Récompense */}
                    <div
                      style={isCurrent && !claimedToday ? { background: 'var(--app-button-gradient)' } : undefined}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center font-black ${
                        isCompleted
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : isCurrent && !claimedToday
                          ? 'text-white shadow'
                          : 'bg-[var(--app-surface)] text-[var(--app-text-muted)]'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : day === 3 ? (
                        <Flame className="w-5 h-5 text-amber-400 fill-amber-400" />
                      ) : (
                        <Coins className="w-5 h-5 text-amber-400" />
                      )}
                    </div>

                    {/* Montant */}
                    <span className="text-xs font-black font-mono">
                      +{dayReward} {dayReward > 1 ? 'pièces' : 'pièce'}
                    </span>

                    {/* Statut sous la carte */}
                    <span className="text-[9px] font-semibold">
                      {isCompleted
                        ? 'Reçu'
                        : isCurrent && !claimedToday
                        ? 'Aujourd’hui'
                        : 'À venir'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Bouton d'action principal */}
          <div className="pt-2">
            {claimedToday ? (
              <button
                type="button"
                disabled
                className="w-full py-3.5 px-4 rounded-2xl bg-[var(--app-bg)] border border-[var(--app-border)] text-[var(--app-text-muted)] font-extrabold text-xs shadow-lg flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
              >
                <Clock className="w-4 h-4 text-[var(--app-text-muted)]" />
                <span>Reviens demain</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClaim}
                disabled={isClaiming}
                style={{ background: 'var(--app-button-gradient)' }}
                className="w-full py-3.5 px-4 rounded-2xl hover:scale-[1.02] active:scale-95 text-white font-black text-xs shadow-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isClaiming ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Récupération...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                    <span>
                      Récupérer mon bonus (+{nextAmount} {nextAmount > 1 ? 'pièces' : 'pièce'})
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Règles du Bonus */}
        <div className="p-4 rounded-2xl bg-[var(--app-surface)]/60 border border-[var(--app-border)] space-y-2.5 text-[var(--app-text-secondary)] text-[11px] leading-relaxed">
          <div className="flex items-center gap-1.5 text-[var(--app-text-primary)] font-bold">
            <Zap className="w-4 h-4 text-amber-400" />
            <span>Règles du jeu Karea</span>
          </div>
          <ul className="space-y-1.5 list-disc pl-4 text-[var(--app-text-secondary)]">
            <li>
              <strong className="text-[var(--app-text-primary)]">Jours 1 et 2</strong> : gagnez +{amountNormal} pièces par jour.
            </li>
            <li>
              <strong className="text-[var(--app-text-primary)]">À partir du Jour 3 consécutif</strong> : gagnez +{amountStreak} pièces chaque jour où vous revenez !
            </li>
            <li>
              Si vous manquez un jour, la série repart à 1.
            </li>
            <li>
              Le changement de journée est calculé selon l’heure locale de{' '}
              <strong className="text-[var(--app-text-primary)]">Kinshasa (Africa/Kinshasa)</strong>.
            </li>
          </ul>
        </div>
      </div>
    </main>
  )
}
