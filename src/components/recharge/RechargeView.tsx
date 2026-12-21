'use client'

import React, { useEffect, useState, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  Coins,
  ArrowLeft,
  Sparkles,
  Flame,
  ShieldCheck,
  Check,
  AlertCircle,
  CreditCard,
  Zap,
} from 'lucide-react'
import type { Profile } from '@/types/database'
import { countryName, toCountryCode } from '@/lib/utils/country'

interface CountryCurrency {
  country_code: string
  country_name: string
  currency_code: string
  currency_symbol: string
  usd_rate: number
  rounding_step: number
}

interface TokenPack {
  id?: string
  tokens: number
  price: number // USD
  currency?: string
  is_popular?: boolean
  display_order?: number
  is_active?: boolean
}

// Packs de secours par défaut conformes à la grille officielle
const FALLBACK_PACKS: TokenPack[] = [
  { tokens: 120, price: 1.75, is_popular: false, display_order: 1 },
  { tokens: 180, price: 2.49, is_popular: false, display_order: 2 },
  { tokens: 400, price: 4.79, is_popular: false, display_order: 3 },
  { tokens: 700, price: 7.79, is_popular: true, display_order: 4 },
  { tokens: 1440, price: 15.39, is_popular: false, display_order: 5 },
  { tokens: 3680, price: 38.19, is_popular: false, display_order: 6 },
  { tokens: 8000, price: 76.09, is_popular: false, display_order: 7 },
]

interface RechargeViewProps {
  /**
   * Boutique ouverte par-dessus un écran (ex. : pendant un appel vidéo) : la flèche retour
   * et les redirections ferment la boutique au lieu de changer de page, pour ne pas couper l’appel.
   */
  onClose?: () => void
}

export function RechargeView({ onClose }: RechargeViewProps = {}) {
  const router = useRouter()
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  const supabase = useMemo(() => createClient(), [])

  const [profile, setProfile] = useState<Profile | null>(null)
  const [currency, setCurrency] = useState<CountryCurrency>({
    country_code: '',
    country_name: '',
    currency_code: 'USD',
    currency_symbol: '$',
    usd_rate: 1,
    rounding_step: 0,
  })
  const [packs, setPacks] = useState<TokenPack[]>(FALLBACK_PACKS)
  const [selectedPack, setSelectedPack] = useState<TokenPack | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    // Boutique ouverte par-dessus un appel : on la ferme au lieu de quitter la page
    const leave = (path: string) => {
      if (onCloseRef.current) onCloseRef.current()
      else router.push(path)
    }

    async function loadData() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          leave('/login')
          return
        }

        // 1. Récupérer le profil
        const { data: p } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle<Profile>()

        if (!p) {
          leave('/onboarding')
          return
        }

        // RÈGLE : La page de recharge s'adresse aux hommes.
        if (p.gender === 'female') {
          leave('/profile')
          return
        }

        if (isMounted) setProfile(p)

        // 2. Déterminer la devise du pays. Pays sans devise dans country_currencies : prix en dollars,
        //    avec le nom du pays de la personne (et non « États-Unis »)
        const userCountry = toCountryCode(p.country) ?? ''
        let activeCurrency: CountryCurrency = {
          country_code: userCountry,
          country_name: userCountry ? countryName(userCountry, 'fr') : '',
          currency_code: 'USD',
          currency_symbol: '$',
          usd_rate: 1,
          rounding_step: 0,
        }

        try {
          const { data: currData } = await supabase
            .from('country_currencies')
            .select('*')
            .ilike('country_code', userCountry)
            .maybeSingle<CountryCurrency>()

          if (currData && currData.usd_rate) {
            activeCurrency = currData
          }
        } catch (cErr) {
          console.warn('Devise non trouvée, fallback USD:', cErr)
        }

        if (isMounted) setCurrency(activeCurrency)

        // JOURNAL CONSOLE REQUIS
        console.log(
          'PRIX : pays=' +
            userCountry +
            ', monnaie=' +
            activeCurrency.currency_code +
            ', taux=' +
            activeCurrency.usd_rate
        )

        // 3. Charger les packs de tokens
        try {
          const { data: packData } = await supabase
            .from('token_packs')
            .select('*')
            .eq('is_active', true)
            .order('display_order', { ascending: true })

          if (packData && packData.length > 0) {
            if (isMounted) {
              setPacks(packData)
              const popular = packData.find((pk) => pk.is_popular) || packData[0]
              setSelectedPack(popular)
            }
          } else {
            if (isMounted) {
              const popular = FALLBACK_PACKS.find((pk) => pk.is_popular) || FALLBACK_PACKS[0]
              setSelectedPack(popular)
            }
          }
        } catch (pkErr) {
          console.warn('Packs non chargés, fallback local:', pkErr)
          if (isMounted) {
            const popular = FALLBACK_PACKS.find((pk) => pk.is_popular) || FALLBACK_PACKS[0]
            setSelectedPack(popular)
          }
        }
      } catch (err) {
        console.error('Erreur chargement recharge:', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadData()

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

  // Calcul du pack le plus petit (pour le calcul des réductions relatives)
  const smallestPack = useMemo(() => {
    if (!packs.length) return null
    return [...packs].sort((a, b) => a.tokens - b.tokens)[0]
  }, [packs])

  // Formatage du prix local
  const formatLocalPrice = (priceUSD: number) => {
    const rawLocal = priceUSD * Number(currency.usd_rate)
    const step = Number(currency.rounding_step)

    if (step > 0) {
      const rounded = Math.round(rawLocal / step) * step
      // Format avec espace pour les milliers (ex: 17 900 CDF)
      return `${rounded.toLocaleString('fr-FR')} ${currency.currency_symbol || currency.currency_code}`
    } else {
      // Pas d'arrondi de pas : formatage type monétaire USD
      return `${currency.currency_symbol}${rawLocal.toFixed(2)}`
    }
  }

  // Calcul du pourcentage de réduction par rapport au plus petit pack
  const calculateDiscount = (pack: TokenPack) => {
    if (!smallestPack || pack.tokens === smallestPack.tokens) return 0
    const baseRate = smallestPack.price / smallestPack.tokens
    const currentRate = pack.price / pack.tokens
    const discount = Math.floor((1 - currentRate / baseRate) * 100)
    return discount > 0 ? discount : 0
  }

  const handleBuy = (pack: TokenPack) => {
    setSelectedPack(pack)
    showToast('Paiement bientôt disponible')
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <div
          className="w-9 h-9 rounded-full border-2 border-t-transparent animate-spin"
          style={{ borderColor: 'var(--app-primary)', borderTopColor: 'transparent' }}
        />
        <p className="text-xs text-[var(--app-text-muted)] font-medium">Chargement des packs de tokens...</p>
      </div>
    )
  }

  const currentBalance = Math.floor(Number(profile?.token_balance || 0))

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-10 transition-colors duration-200">
      {/* Toast de notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-xs w-full px-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-amber-500/50 text-amber-300 text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Ambiance lumineuse */}
      <div
        className="absolute top-0 -left-20 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-15"
        style={{ background: 'var(--app-primary)' }}
      />
      <div
        className="absolute top-1/4 -right-20 w-80 h-80 rounded-full blur-3xl pointer-events-none opacity-10"
        style={{ background: 'var(--app-accent)' }}
      />

      {/* En-tête avec bouton retour */}
      <header className="sticky top-0 z-30 bg-[var(--app-header-bg)] backdrop-blur-md px-5 pt-4 pb-3 border-b border-[var(--app-border)] flex items-center justify-between">
        <button
          type="button"
          onClick={() => (onClose ? onClose() : router.push('/profile'))}
          className="w-9 h-9 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] flex items-center justify-center text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] hover:border-[var(--app-border-hover)] transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <h1 className="text-base font-extrabold tracking-tight text-[var(--app-text-primary)]">
            Acheter des Tokens
          </h1>
          <p className="text-[10px] text-[var(--app-text-muted)] font-medium">Recharge instantanée</p>
        </div>

        <div className="w-9" />
      </header>

      <div className="p-5 space-y-5 flex-1">
        {/* Bandeau solde actuel */}
        <div className="p-4 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shadow-inner">
              <Coins className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider font-bold text-[var(--app-text-muted)]">
                Votre solde actuel
              </span>
              <p className="text-2xl font-black text-[var(--app-text-primary)] font-mono leading-tight">
                {currentBalance}{' '}
                <span className="text-sm font-semibold text-amber-400">Tokens</span>
              </p>
            </div>
          </div>

          {currency.country_name && (
            <div className="text-right">
              <span className="text-[10px] px-2.5 py-1 rounded-full bg-[var(--app-bg)] text-[var(--app-text-secondary)] border border-[var(--app-border)] font-medium" data-testid="recharge-country">
                {currency.country_name}
              </span>
            </div>
          )}
        </div>

        {/* Titre grille */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-[var(--app-primary)]" />
            <h2 className="text-xs uppercase tracking-wider font-extrabold text-[var(--app-text-secondary)]">
              Choisissez votre pack
            </h2>
          </div>
          <span className="text-[11px] text-[var(--app-text-muted)]">Paiement sécurisé</span>
        </div>

        {/* Grille des packs */}
        <div className="grid grid-cols-1 gap-3">
          {packs.map((pack) => {
            const isSelected = selectedPack?.tokens === pack.tokens
            const isPopular = pack.is_popular
            const discount = calculateDiscount(pack)

            return (
              <div
                key={pack.tokens}
                onClick={() => setSelectedPack(pack)}
                className={`relative p-4 rounded-3xl border transition-all duration-200 cursor-pointer flex items-center justify-between overflow-hidden ${
                  isPopular
                    ? 'bg-[var(--app-surface)] border-[var(--app-primary)] shadow-lg ring-1 ring-[var(--app-primary)]/40'
                    : isSelected
                    ? 'bg-[var(--app-surface)] border-[var(--app-primary)]/70 shadow-md ring-1 ring-[var(--app-primary)]/30'
                    : 'bg-[var(--app-surface)]/80 border-[var(--app-border)] hover:border-[var(--app-border-hover)] hover:bg-[var(--app-surface)]'
                }`}
              >
                {/* Badge "Plus populaire" */}
                {isPopular && (
                  <div
                    style={{ background: 'var(--app-button-gradient)' }}
                    className="absolute top-0 right-0 text-white text-[9px] font-black uppercase tracking-wider px-3 py-0.5 rounded-bl-xl shadow-md flex items-center gap-1"
                  >
                    <Flame className="w-3 h-3 fill-white" />
                    <span>Populaire</span>
                  </div>
                )}

                {/* Gauche : Quantité de tokens + Réduction */}
                <div className="flex items-center gap-3.5">
                  <div
                    style={isPopular ? { background: 'var(--app-button-gradient)' } : undefined}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black ${
                      isPopular
                        ? 'text-white shadow-md'
                        : 'bg-[var(--app-bg)] text-amber-400 border border-[var(--app-border)]'
                    }`}
                  >
                    <Coins className="w-6 h-6" />
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-black text-[var(--app-text-primary)] font-mono">
                        {pack.tokens.toLocaleString('fr-FR')}
                      </span>
                      <span className="text-xs font-bold text-amber-400">Tokens</span>

                      {/* Badge réduction */}
                      {discount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-black">
                          -{discount}%
                        </span>
                      )}
                    </div>

                    {/* Prix en USD facturé */}
                    <p className="text-[11px] text-[var(--app-text-muted)] font-medium">
                      Facturé {pack.price.toFixed(2).replace('.', ',')} $
                    </p>
                  </div>
                </div>

                {/* Droite : Prix en monnaie locale + Bouton d'achat */}
                <div className="flex flex-col items-end gap-1.5">
                  <span className="text-base font-black text-[var(--app-text-primary)] font-mono tracking-tight">
                    {formatLocalPrice(pack.price)}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleBuy(pack)
                    }}
                    style={isPopular ? { background: 'var(--app-button-gradient)' } : undefined}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer ${
                      isPopular
                        ? 'text-white hover:scale-105 active:scale-95'
                        : 'bg-[var(--app-bg)] text-[var(--app-text-secondary)] border border-[var(--app-border)] hover:bg-[var(--app-surface)] hover:text-[var(--app-text-primary)] active:scale-95'
                    }`}
                  >
                    Acheter
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Clause et informations légales */}
        <div className="p-4 rounded-2xl bg-[var(--app-surface)]/60 border border-[var(--app-border)] space-y-2 text-[var(--app-text-secondary)] text-[11px] leading-relaxed">
          <div className="flex items-center gap-1.5 text-[var(--app-text-primary)] font-semibold">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Garantie Karea</span>
          </div>
          <p>
            Les prix en devise locale ({currency.currency_code}) sont calculés automatiquement au
            taux indicatif en vigueur. La transaction finale est facturée en USD.
          </p>
          <p className="text-[var(--app-text-muted)] text-[10px]">
            Vos tokens sont crédités instantanément et utilisables pour tous les appels vidéo et
            cadeaux de la plateforme.
          </p>
        </div>
      </div>
    </main>
  )
}
