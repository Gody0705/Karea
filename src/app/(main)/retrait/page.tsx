'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  ArrowLeft,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  Building,
  Smartphone,
  AlertCircle,
  Coins,
  CheckCircle2,
} from 'lucide-react'
import type { Profile } from '@/types/database'
import { formatUsdAsLocal, loadLocalCurrency, loadWithdrawalRateUsd, type LocalCurrency } from '@/lib/currency'

export default function RetraitPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [method, setMethod] = useState<'mobile' | 'bank'>('mobile')
  const [phone, setPhone] = useState('')
  const [bankInfo, setBankInfo] = useState('')
  const [amountTokens, setAmountTokens] = useState('')
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  // Taux de retrait (app_config, en dollars par token) et monnaie locale de la membre
  const [payout, setPayout] = useState<{ rateUsd: number | null; currency: LocalCurrency | null }>({ rateUsd: null, currency: null })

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

        if (!p) {
          router.push('/onboarding')
          return
        }

        // RÈGLE : La page de retrait est strictement réservée aux femmes
        if (p.gender === 'male') {
          router.push('/profile')
          return
        }

        const [rateUsd, currency] = await Promise.all([loadWithdrawalRateUsd(supabase), loadLocalCurrency(supabase, p.country)])

        if (isMounted) {
          setProfile(p)
          setPayout({ rateUsd, currency })
          setAmountTokens(String(Math.floor(Number(p.earned_tokens || 0))))
          setIsLoading(false)
        }
      } catch (err) {
        console.error('Erreur profil retrait:', err)
        if (isMounted) setIsLoading(false)
      }
    }

    loadProfile()

    return () => {
      isMounted = false
    }
  }, [router, supabase])

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev))
    }, 4000)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    showToast('Retrait bientôt disponible')
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <div
          className="w-9 h-9 rounded-full border-2 border-t-transparent animate-spin"
          style={{ borderColor: 'var(--app-primary)', borderTopColor: 'transparent' }}
        />
        <p className="text-xs text-[var(--app-text-muted)] font-medium">Chargement de votre portefeuille...</p>
      </div>
    )
  }

  const earnedTokens = Math.floor(Number(profile?.earned_tokens || 0))
  // Équivalent estimé : tokens × taux de retrait (app_config), converti dans la monnaie locale
  const estimatedAmount = payout.rateUsd !== null ? formatUsdAsLocal(earnedTokens * payout.rateUsd, payout.currency) : null

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-10 transition-colors duration-200">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-xs w-full px-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-emerald-500/50 text-emerald-300 text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Ambiance */}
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
            Retrait des Gains
          </h1>
          <p className="text-[10px] text-[var(--app-text-muted)] font-medium">Transfert sécurisé</p>
        </div>

        <div className="w-9" />
      </header>

      <div className="p-5 space-y-5 flex-1">
        {/* Carte des gains */}
        <div className="p-5 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
            <TrendingUp className="w-4 h-4" />
            <span>Solde Retirable</span>
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-3xl font-black text-emerald-400 font-mono">{earnedTokens}</p>
            <span className="text-sm font-bold text-emerald-500">Tokens gagnés</span>
          </div>
          <p className="text-xs text-[var(--app-text-secondary)] font-medium pt-1">
            Équivalent estimé :{' '}
            <span className="font-bold text-[var(--app-text-primary)]">{estimatedAmount ?? '—'}</span>
          </p>
        </div>

        {/* Formulaire de retrait */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--app-text-secondary)] uppercase tracking-wider">
              Mode de paiement
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMethod('mobile')}
                className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  method === 'mobile'
                    ? 'bg-[var(--app-surface)] border-emerald-500 text-[var(--app-text-primary)] shadow-lg ring-1 ring-emerald-500/40'
                    : 'bg-[var(--app-surface)]/70 border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
              >
                <Smartphone className="w-5 h-5 text-emerald-400" />
                <span>Mobile Money</span>
              </button>

              <button
                type="button"
                onClick={() => setMethod('bank')}
                className={`p-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                  method === 'bank'
                    ? 'bg-[var(--app-surface)] border-emerald-500 text-[var(--app-text-primary)] shadow-lg ring-1 ring-emerald-500/40'
                    : 'bg-[var(--app-surface)]/70 border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                }`}
              >
                <Building className="w-5 h-5 text-emerald-400" />
                <span>Compte Bancaire</span>
              </button>
            </div>
          </div>

          {method === 'mobile' ? (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--app-text-secondary)]">
                Numéro Mobile Money (Orange, Wave, M-Pesa, MTN, Airtel)
              </label>
              <input
                type="tel"
                placeholder="+243 ... ou +225 ..."
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-xs placeholder-[var(--app-text-muted)] focus:outline-none focus:border-emerald-500"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--app-text-secondary)]">
                IBAN / Coordonnées bancaires
              </label>
              <input
                type="text"
                placeholder="FR76 ... ou Code Banque"
                value={bankInfo}
                onChange={(e) => setBankInfo(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-xs placeholder-[var(--app-text-muted)] focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--app-text-secondary)]">Nombre de tokens à retirer</label>
            <input
              type="number"
              value={amountTokens}
              onChange={(e) => setAmountTokens(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-xs placeholder-[var(--app-text-muted)] focus:outline-none focus:border-emerald-500 font-mono"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-extrabold text-xs shadow-xl shadow-emerald-950/40 transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <span>Confirmer la demande de retrait</span>
          </button>
        </form>

        {/* Sécurité */}
        <div className="p-4 rounded-2xl bg-[var(--app-surface)]/60 border border-[var(--app-border)] space-y-2 text-[var(--app-text-secondary)] text-[11px] leading-relaxed">
          <div className="flex items-center gap-1.5 text-[var(--app-text-primary)] font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Sécurité des paiements Karea</span>
          </div>
          <p>
            Les retraits sont traités du lundi au vendredi. Aucun frais caché n’est prélevé sur vos
            40 % de commissions d’appel et cadeaux.
          </p>
        </div>
      </div>
    </main>
  )
}
