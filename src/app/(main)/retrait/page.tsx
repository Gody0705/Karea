'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Loader2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react'
import type { Profile, Withdrawal, WithdrawalMethod, WithdrawalStatus, WithdrawalStatusInfo } from '@/types/database'
import { formatUsdAsLocal, loadLocalCurrency, loadWithdrawalRateUsd, type LocalCurrency } from '@/lib/currency'
import {
  MOBILE_MONEY_COUNTRIES,
  WITHDRAWAL_METHODS,
  WITHDRAWAL_METHOD_LABELS,
  WITHDRAWAL_STATUS_LABELS,
  formatDollars,
  formatPhone,
  formatWithdrawalAmount,
  internationalPhone,
  isValidAccount,
  isValidPhone,
  loadMyWithdrawalStatus,
  mobileMoneyCountry,
  withdrawalErrorMessage,
  withdrawalMinimumSentence,
} from '@/lib/withdrawals'

const HISTORY_LIMIT = 20
/** Choix « Autre réseau » : la membre écrit le nom de son réseau */
const OTHER_NETWORK = '__other__'
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const collapseSpaces = (value: string) => value.replace(/\s+/g, ' ').trim()
const formatUsd = (value: number) => `${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`

const FIELD =
  'w-full px-4 py-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-[var(--app-text-primary)] text-xs placeholder-[var(--app-text-muted)] focus:outline-none focus:border-emerald-500'
const LABEL = 'text-xs font-bold text-[var(--app-text-secondary)]'

/** Demande vérifiée, en attente de confirmation */
interface PendingRequest {
  method: WithdrawalMethod
  details: Record<string, string>
  tokens: number
  title: string
  lines: { label: string; value: string }[]
  estimate: string | null
}

/** Icône du mode de retrait : téléphone pour Mobile Money, logos officiels pour Binance et ePay. */
function MethodIcon({ method, size = 36 }: { method: WithdrawalMethod; size?: number }) {
  if (method === 'mobile_money') {
    return (
      <span className="shrink-0 rounded-xl bg-emerald-500/15 flex items-center justify-center" style={{ width: size, height: size }}>
        <Smartphone className="w-1/2 h-1/2 text-emerald-500" />
      </span>
    )
  }
  const logo = WITHDRAWAL_METHODS.find((m) => m.key === method)?.logo ?? ''
  return (
    <span
      className={`shrink-0 rounded-xl overflow-hidden flex items-center justify-center ${method === 'binance' ? 'bg-[#181A20]' : ''}`}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- petit logo SVG local */}
      <img src={logo} alt="" className={method === 'binance' ? 'w-[62%] h-[62%]' : 'w-full h-full'} />
    </span>
  )
}

function StatusBadge({ status }: { status: WithdrawalStatus }) {
  const styles: Record<WithdrawalStatus, string> = {
    pending: 'border-amber-500/40 bg-amber-500/10 text-amber-500',
    paid: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500',
    rejected: 'border-red-500/40 bg-red-500/10 text-red-500',
  }
  const Icon = status === 'paid' ? CheckCircle2 : status === 'rejected' ? XCircle : Clock3
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${styles[status]}`}
      data-testid="withdrawal-status"
    >
      <Icon className="w-3 h-3" />
      {WITHDRAWAL_STATUS_LABELS[status]}
    </span>
  )
}

function HistoryItem({ withdrawal: w }: { withdrawal: Withdrawal }) {
  const local = formatWithdrawalAmount(w.local_amount, w.currency_code)
  const usd = formatUsd(Number(w.amount))
  const title =
    w.method === 'mobile_money'
      ? [WITHDRAWAL_METHOD_LABELS[w.method], w.details.network].filter(Boolean).join(' · ')
      : WITHDRAWAL_METHOD_LABELS[w.method]
  const subtitle =
    w.method === 'mobile_money'
      ? [w.details.phone ? formatPhone(w.details.phone) : null, w.details.full_name].filter(Boolean).join(' · ')
      : w.details.account

  return (
    <li className="p-4 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] space-y-2" data-testid="withdrawal-item" data-status={w.status}>
      <div className="flex items-start gap-3">
        <MethodIcon method={w.method} size={34} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[var(--app-text-primary)] truncate">{title}</p>
          <p className="text-[11px] text-[var(--app-text-muted)] truncate">{subtitle}</p>
        </div>
        <StatusBadge status={w.status} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[11px]">
        <span className="font-bold text-[var(--app-text-primary)]">
          {w.tokens} crédit{w.tokens > 1 ? 's' : ''} · {local ?? usd}
          {local && <span className="font-normal text-[var(--app-text-muted)]"> ({usd})</span>}
        </span>
        <span className="text-[var(--app-text-muted)]">{dateTimeFormat.format(new Date(w.created_at))}</span>
      </div>
      {w.status === 'rejected' && (
        <p className="text-[11px] text-[var(--app-text-secondary)]">{w.tokens > 1 ? `Les ${w.tokens} crédits ont été rendus à votre solde.` : 'Le crédit a été rendu à votre solde.'}</p>
      )}
      {w.note && (
        <p className="rounded-xl bg-[var(--app-bg)] border border-[var(--app-border)] px-3 py-2 text-[11px] text-[var(--app-text-secondary)] whitespace-pre-line break-words" data-testid="withdrawal-note">
          <span className="font-bold text-[var(--app-text-primary)]">{w.status === 'rejected' ? 'Motif : ' : 'Message de Karea : '}</span>
          {w.note}
        </p>
      )}
    </li>
  )
}

export default function RetraitPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  // Valeur d'un crédit au retrait (app_config, en dollars par crédit) et monnaie locale de la membre
  const [payout, setPayout] = useState<{ rateUsd: number | null; currency: LocalCurrency | null }>({ rateUsd: null, currency: null })
  // Minimum de retrait en dollars, progression et ce qui manque : calculés par la base (get_my_withdrawal_status)
  const [status, setStatus] = useState<WithdrawalStatusInfo | null>(null)
  const [history, setHistory] = useState<Withdrawal[]>([])

  const [method, setMethod] = useState<WithdrawalMethod>('mobile_money')
  const [country, setCountry] = useState('')
  const [network, setNetwork] = useState('')
  const [otherNetwork, setOtherNetwork] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [binanceAccount, setBinanceAccount] = useState('')
  const [epayAccount, setEpayAccount] = useState('')
  const [amountTokens, setAmountTokens] = useState('')
  // Monnaie de chaque pays Mobile Money déjà consulté (estimation du montant)
  const [currencies, setCurrencies] = useState<Record<string, LocalCurrency | null>>({})

  const [pending, setPending] = useState<PendingRequest | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadHistory = (userId: string) =>
    supabase
      .from('withdrawals')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT)
      .then(({ data }) => (data ?? []) as Withdrawal[])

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

        const [rateUsd, currency, withdrawalStatus, rows] = await Promise.all([
          loadWithdrawalRateUsd(supabase),
          loadLocalCurrency(supabase, p.country),
          // Femmes seulement : la base refuse pour les autres comptes
          p.gender === 'female' ? loadMyWithdrawalStatus(supabase) : Promise.resolve(null),
          supabase
            .from('withdrawals')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(HISTORY_LIMIT)
            .then(({ data }) => (data ?? []) as Withdrawal[]),
        ])

        // Formulaire prérempli avec les informations de la dernière demande de chaque mode
        const lastMobile = rows.find((r) => r.method === 'mobile_money')
        const lastCountry = mobileMoneyCountry(lastMobile?.details.country) ?? mobileMoneyCountry(p.country)
        const countryCurrency = lastCountry ? await loadLocalCurrency(supabase, lastCountry.code) : null

        if (!isMounted) return
        setProfile(p)
        setPayout({ rateUsd, currency })
        setStatus(withdrawalStatus)
        setHistory(rows)
        setAmountTokens(String(Math.floor(Number(p.earned_tokens || 0))))
        if (rows[0]) setMethod(rows[0].method)
        if (lastCountry) {
          setCountry(lastCountry.code)
          setCurrencies({ [lastCountry.code]: countryCurrency })
        }
        if (lastMobile) {
          const savedNetwork = lastMobile.details.network ?? ''
          if (lastCountry?.networks.includes(savedNetwork)) setNetwork(savedNetwork)
          else if (savedNetwork) {
            setNetwork(OTHER_NETWORK)
            setOtherNetwork(savedNetwork)
          }
          setFullName(lastMobile.details.full_name ?? '')
          const savedPhone = lastMobile.details.phone ?? ''
          setPhone(lastCountry && savedPhone.startsWith(`+${lastCountry.dial}`) ? savedPhone.slice(lastCountry.dial.length + 1) : savedPhone)
        }
        setBinanceAccount(rows.find((r) => r.method === 'binance')?.details.account ?? '')
        setEpayAccount(rows.find((r) => r.method === 'epay')?.details.account ?? '')
        setIsLoading(false)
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

  // Arrivée depuis la page Crédits (#compte ou #historique) : défiler jusqu'à la section une fois chargée
  useEffect(() => {
    if (isLoading) return
    const target = window.location.hash.slice(1)
    if (target === 'compte' || target === 'historique') document.getElementById(target)?.scrollIntoView({ block: 'start' })
  }, [isLoading])

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev))
    }, 4000)
  }

  const chooseCountry = (code: string) => {
    setCountry(code)
    setNetwork('')
    setOtherNetwork('')
    setFormError(null)
    if (code && !(code in currencies)) {
      void loadLocalCurrency(supabase, code).then((c) => setCurrencies((prev) => ({ ...prev, [code]: c })))
    }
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
  // Équivalent estimé : crédits × valeur d'un crédit (app_config), converti dans la monnaie locale
  const estimatedAmount = payout.rateUsd !== null ? formatUsdAsLocal(earnedTokens * payout.rateUsd, payout.currency) : null

  const selectedCountry = mobileMoneyCountry(country)
  const requestedTokens = /^\d+$/.test(amountTokens.trim()) ? Number(amountTokens.trim()) : NaN
  // Montant de la demande : même calcul que la base (monnaie du pays Mobile Money, sinon celle du profil)
  const requestCurrency = method === 'mobile_money' && selectedCountry ? (currencies[selectedCountry.code] ?? null) : payout.currency
  const requestEstimate =
    payout.rateUsd !== null && requestedTokens > 0 ? formatUsdAsLocal(requestedTokens * payout.rateUsd, requestCurrency) : null
  const ready = status?.available ? status : null
  const minimum = ready ? { minUsd: ready.min_usd, minTokens: ready.min_tokens } : null
  // Plus petite demande acceptée par la base (au moins 1 crédit)
  const requestMin = ready?.request_min_tokens ?? 1
  const isUnavailable = payout.rateUsd === null || !ready
  const cannotWithdraw = !ready || !ready.can_withdraw
  const showMinimum = !!ready && (ready.min_usd > 0 || ready.needs_real_earnings)

  /** Vérifie le formulaire ; renvoie la demande à confirmer ou un message d'erreur. */
  const prepareRequest = (): PendingRequest | { error: string } => {
    let details: Record<string, string>
    let title = WITHDRAWAL_METHOD_LABELS[method]
    let lines: { label: string; value: string }[]

    if (method === 'mobile_money') {
      if (!selectedCountry) return { error: 'Choisissez votre pays.' }
      const chosenNetwork = network === OTHER_NETWORK ? collapseSpaces(otherNetwork) : network
      if (chosenNetwork.length < 2 || chosenNetwork.length > 40) return { error: 'Choisissez votre réseau Mobile Money.' }
      const name = collapseSpaces(fullName)
      if (name.length < 3 || name.length > 80) return { error: 'Indiquez votre nom complet (comme sur votre compte Mobile Money).' }
      const fullPhone = internationalPhone(phone, selectedCountry.dial)
      if (!isValidPhone(fullPhone)) return { error: 'Numéro invalide : vérifiez votre numéro Mobile Money.' }
      details = { country: selectedCountry.code, network: chosenNetwork, full_name: name, phone: fullPhone }
      title = `${title} · ${chosenNetwork}`
      lines = [
        { label: 'Pays', value: selectedCountry.name },
        { label: 'Nom complet', value: name },
        { label: 'Numéro', value: formatPhone(fullPhone) },
      ]
    } else {
      const account = (method === 'binance' ? binanceAccount : epayAccount).trim()
      if (!isValidAccount(account)) {
        return {
          error:
            method === 'binance'
              ? 'Identifiant invalide : indiquez votre Binance ID ou votre e-mail Binance.'
              : 'Identifiant invalide : indiquez votre ID ou votre e-mail ePay.',
        }
      }
      details = { account }
      lines = [{ label: method === 'binance' ? 'Identifiant Binance' : 'Identifiant ePay', value: account }]
    }

    if (!(requestedTokens > 0)) return { error: 'Indiquez un nombre de crédits entier, supérieur à 0.' }
    if (requestedTokens < requestMin) {
      return { error: minimum && minimum.minUsd > 0 ? withdrawalMinimumSentence(minimum) : `Indiquez au moins ${requestMin} crédit${requestMin > 1 ? 's' : ''}.` }
    }
    if (requestedTokens > earnedTokens) return { error: `Solde insuffisant : vous pouvez retirer au plus ${earnedTokens} crédit${earnedTokens > 1 ? 's' : ''}.` }

    return { method, details, tokens: requestedTokens, title, lines, estimate: requestEstimate }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const request = prepareRequest()
    if ('error' in request) setFormError(request.error)
    else setPending(request)
  }

  const sendRequest = async () => {
    if (!pending || !profile) return
    const request = pending
    setIsSubmitting(true)
    const { data, error } = await supabase.rpc('request_withdrawal', {
      p_method: request.method,
      p_details: request.details,
      p_tokens: request.tokens,
    })
    setIsSubmitting(false)
    setPending(null)
    if (error || !data) {
      setFormError(withdrawalErrorMessage(error, request.method, minimum))
      return
    }
    const remaining = Math.floor(Number(data.earned_tokens))
    setProfile((prev) => (prev ? { ...prev, earned_tokens: Number(data.earned_tokens) } : prev))
    setAmountTokens(remaining > 0 ? String(remaining) : '')
    showToast('Demande envoyée. Vos retraits sont réglés sous 48 heures.')
    const [rows, nextStatus] = await Promise.all([loadHistory(profile.id), loadMyWithdrawalStatus(supabase)])
    setHistory(rows)
    setStatus(nextStatus)
  }

  return (
    <main className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-bg)] text-[var(--app-text-primary)] flex flex-col relative pb-10 transition-colors duration-200">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 max-w-xs w-full px-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div
            className="p-3.5 rounded-2xl bg-[var(--app-surface)] border border-emerald-500/50 text-emerald-300 text-xs font-semibold shadow-2xl backdrop-blur-xl flex items-center gap-2.5"
            role="status"
            data-testid="withdrawal-toast"
          >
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
          onClick={() => router.push('/credits')}
          aria-label="Retour"
          data-testid="withdrawal-back"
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

      <div className="p-5 space-y-5 flex-1 relative">
        {/* Carte des gains */}
        <div className="p-5 rounded-3xl bg-[var(--app-surface)] border border-[var(--app-border)] shadow-xl space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
            <TrendingUp className="w-4 h-4" />
            <span>Solde Retirable</span>
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-3xl font-black text-emerald-400 font-mono" data-testid="withdrawal-balance">{earnedTokens}</p>
            <span className="text-sm font-bold text-emerald-500">Crédits gagnés</span>
          </div>
          <p className="text-xs text-[var(--app-text-secondary)] font-medium pt-1">
            Équivalent estimé :{' '}
            <span className="font-bold text-[var(--app-text-primary)]">{estimatedAmount ?? '—'}</span>
          </p>

          {/* Minimum de retrait et progression : valeurs calculées par la base */}
          {showMinimum && ready && (
            <div className="pt-3 mt-1 border-t border-[var(--app-border)] space-y-2" data-testid="withdrawal-minimum">
              {ready.min_usd > 0 && (
                <>
                  <p className="text-sm font-extrabold text-[var(--app-text-primary)]" data-testid="withdrawal-minimum-title">
                    Retrait possible à partir de {formatDollars(ready.min_usd)}
                  </p>
                  <div
                    role="progressbar"
                    aria-label="Progression vers le minimum de retrait"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={ready.progress_percent}
                    aria-valuetext={`${formatDollars(ready.progress_usd)} sur ${formatDollars(ready.min_usd)}`}
                    className="h-2.5 w-full rounded-full bg-[var(--app-surface-subtle)] overflow-hidden"
                    data-testid="withdrawal-progress"
                  >
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, ready.progress_percent))}%` }}
                    />
                  </div>
                  <p className="flex items-center justify-between gap-3 text-[11px] font-medium text-[var(--app-text-secondary)]">
                    <span data-testid="withdrawal-progress-amount">
                      {formatDollars(ready.progress_usd)} sur {formatDollars(ready.min_usd)}
                    </span>
                    <span className="font-bold text-[var(--app-text-primary)]" data-testid="withdrawal-progress-missing">
                      {ready.can_withdraw ? 'Minimum atteint' : `Encore ${formatDollars(ready.missing_usd)}`}
                    </span>
                  </p>
                </>
              )}
              {ready.needs_real_earnings && (
                <p className="text-[11px] leading-relaxed text-[var(--app-text-secondary)]" data-testid="withdrawal-bonus-rule">
                  Le bonus de bienvenue compte, mais pas seul : au moins {formatDollars(ready.real_required_usd)} doivent venir de vos appels et
                  des cadeaux reçus (vous en avez {formatDollars(ready.real_usd)}).
                </p>
              )}
            </div>
          )}
        </div>

        {/* Formulaire de retrait */}
        <form id="compte" onSubmit={handleSubmit} className="space-y-4 scroll-mt-24" noValidate>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[var(--app-text-secondary)] uppercase tracking-wider">Mode de retrait</p>
            <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Mode de retrait">
              {WITHDRAWAL_METHODS.map((m) => {
                const selected = method === m.key
                return (
                  <button
                    key={m.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setMethod(m.key)
                      setFormError(null)
                    }}
                    className={`p-3 rounded-2xl border text-[11px] font-bold flex flex-col items-center gap-2 transition-all cursor-pointer ${
                      selected
                        ? 'bg-[var(--app-surface)] border-emerald-500 text-[var(--app-text-primary)] shadow-lg ring-1 ring-emerald-500/40'
                        : 'bg-[var(--app-surface)]/70 border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
                    }`}
                    data-testid={`withdrawal-method-${m.key}`}
                  >
                    <MethodIcon method={m.key} size={32} />
                    <span className="text-center leading-tight">{m.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {method === 'mobile_money' && (
            <div className="space-y-4" data-testid="withdrawal-mobile-fields">
              <div className="space-y-1.5">
                <label htmlFor="withdrawal-country" className={LABEL}>Pays</label>
                <select
                  id="withdrawal-country"
                  value={country}
                  onChange={(e) => chooseCountry(e.target.value)}
                  className={`${FIELD} cursor-pointer`}
                  data-testid="withdrawal-country"
                >
                  <option value="">Choisissez votre pays</option>
                  {MOBILE_MONEY_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedCountry && (
                <div className="space-y-1.5">
                  <p className={LABEL}>Réseau</p>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Réseau Mobile Money">
                    {[...selectedCountry.networks, OTHER_NETWORK].map((n) => {
                      const selected = network === n
                      return (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            setNetwork(n)
                            setFormError(null)
                          }}
                          className={`px-3.5 py-2 rounded-full border text-[11px] font-bold transition-all cursor-pointer ${
                            selected
                              ? 'border-emerald-500 bg-emerald-500/15 text-[var(--app-text-primary)]'
                              : 'border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)]'
                          }`}
                          data-testid="withdrawal-network"
                        >
                          {n === OTHER_NETWORK ? 'Autre réseau' : n}
                        </button>
                      )
                    })}
                  </div>
                  {network === OTHER_NETWORK && (
                    <input
                      type="text"
                      value={otherNetwork}
                      onChange={(e) => {
                    setOtherNetwork(e.target.value.slice(0, 40))
                    setFormError(null)
                  }}
                      placeholder="Nom de votre réseau"
                      aria-label="Nom de votre réseau"
                      className={FIELD}
                      data-testid="withdrawal-other-network"
                    />
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="withdrawal-name" className={LABEL}>Nom complet</label>
                <input
                  id="withdrawal-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value.slice(0, 80))
                    setFormError(null)
                  }}
                  placeholder="Prénom et nom du compte Mobile Money"
                  className={FIELD}
                  data-testid="withdrawal-full-name"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="withdrawal-phone" className={LABEL}>Numéro Mobile Money</label>
                <div className="flex items-stretch gap-2">
                  {selectedCountry && (
                    <span className="shrink-0 px-3 rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border)] text-xs font-bold text-[var(--app-text-secondary)] flex items-center font-mono">
                      +{selectedCountry.dial}
                    </span>
                  )}
                  <input
                    id="withdrawal-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => {
                    setPhone(e.target.value.slice(0, 24))
                    setFormError(null)
                  }}
                    placeholder={selectedCountry ? 'Votre numéro' : 'Choisissez d’abord votre pays'}
                    className={`${FIELD} font-mono`}
                    data-testid="withdrawal-phone"
                  />
                </div>
              </div>
            </div>
          )}

          {method === 'binance' && (
            <div className="space-y-1.5">
              <label htmlFor="withdrawal-binance" className={LABEL}>Identifiant Binance</label>
              <input
                id="withdrawal-binance"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={binanceAccount}
                onChange={(e) => {
                    setBinanceAccount(e.target.value.slice(0, 100))
                    setFormError(null)
                  }}
                placeholder="Binance ID ou e-mail Binance"
                className={FIELD}
                data-testid="withdrawal-account"
              />
            </div>
          )}

          {method === 'epay' && (
            <div className="space-y-1.5">
              <label htmlFor="withdrawal-epay" className={LABEL}>Identifiant ePay</label>
              <input
                id="withdrawal-epay"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={epayAccount}
                onChange={(e) => {
                    setEpayAccount(e.target.value.slice(0, 100))
                    setFormError(null)
                  }}
                placeholder="ID ou e-mail du compte ePay"
                className={FIELD}
                data-testid="withdrawal-account"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="withdrawal-tokens" className={LABEL}>Nombre de crédits à retirer</label>
              {earnedTokens > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAmountTokens(String(earnedTokens))
                    setFormError(null)
                  }}
                  className="text-[11px] font-bold text-emerald-500 hover:underline cursor-pointer"
                >
                  Tout retirer
                </button>
              )}
            </div>
            <input
              id="withdrawal-tokens"
              type="number"
              inputMode="numeric"
              min={requestMin}
              max={earnedTokens}
              step={1}
              value={amountTokens}
              onChange={(e) => {
                setAmountTokens(e.target.value)
                setFormError(null)
              }}
              className={`${FIELD} font-mono`}
              data-testid="withdrawal-tokens"
            />
            <p className="text-[11px] text-[var(--app-text-muted)]">
              {requestEstimate && (
                <>
                  Vous recevrez environ <span className="font-bold text-[var(--app-text-primary)]" data-testid="withdrawal-estimate">{requestEstimate}</span>
                  {minimum && minimum.minUsd > 0 ? ' · ' : ''}
                </>
              )}
              {minimum && minimum.minUsd > 0 && `Minimum : ${formatDollars(minimum.minUsd)} (${minimum.minTokens.toLocaleString('fr-FR')} crédits)`}
            </p>
          </div>

          {formError && (
            <p className="flex items-start gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-500" role="alert" data-testid="withdrawal-error">
              <AlertCircle className="mt-px h-4 w-4 shrink-0" />
              {formError}
            </p>
          )}

          {cannotWithdraw && (
            <p className="text-[11px] text-[var(--app-text-secondary)] text-center" data-testid="withdrawal-blocked">
              {isUnavailable || !ready
                ? 'Les retraits sont momentanément indisponibles.'
                : ready.restricted
                  ? 'Votre compte est suspendu : les retraits sont bloqués pour le moment.'
                  : `Encore ${formatDollars(ready.missing_usd)} de gains avant de pouvoir demander un retrait.`}
            </p>
          )}

          <button
            type="submit"
            disabled={isUnavailable || cannotWithdraw}
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-extrabold text-xs shadow-xl shadow-emerald-950/40 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
            data-testid="withdrawal-submit"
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
          <p>Vos retraits sont réglés sous 48 heures.</p>
        </div>

        {/* Historique */}
        <section id="historique" className="space-y-2.5 scroll-mt-24" aria-label="Mes demandes de retrait">
          <h2 className="text-xs font-bold text-[var(--app-text-secondary)] uppercase tracking-wider">Mes demandes de retrait</h2>
          {history.length > 0 ? (
            <ul className="space-y-2.5" data-testid="withdrawal-history">
              {history.map((w) => (
                <HistoryItem key={w.id} withdrawal={w} />
              ))}
            </ul>
          ) : (
            <p className="p-4 rounded-2xl bg-[var(--app-surface)]/60 border border-[var(--app-border)] text-xs text-[var(--app-text-muted)] text-center" data-testid="withdrawal-history-empty">
              Aucune demande pour l’instant.
            </p>
          )}
        </section>
      </div>

      {/* Confirmation avant l'envoi */}
      {pending && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => !isSubmitting && setPending(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmer le retrait"
            className="w-full max-w-md space-y-4 rounded-t-3xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[var(--app-text-primary)] shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
            data-testid="withdrawal-confirm"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-extrabold">Confirmer le retrait</h2>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={isSubmitting}
                className="rounded-full p-1 text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <MethodIcon method={pending.method} size={40} />
              <p className="text-sm font-bold">{pending.title}</p>
            </div>

            <dl className="space-y-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-bg)] p-4 text-xs">
              {pending.lines.map((line) => (
                <div key={line.label} className="flex justify-between gap-3">
                  <dt className="text-[var(--app-text-muted)]">{line.label}</dt>
                  <dd className="font-semibold text-right break-all">{line.value}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--app-text-muted)]">Crédits</dt>
                <dd className="font-semibold font-mono">{pending.tokens}</dd>
              </div>
              {pending.estimate && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--app-text-muted)]">Vous recevrez environ</dt>
                  <dd className="font-extrabold text-emerald-500">{pending.estimate}</dd>
                </div>
              )}
            </dl>

            <p className="text-[11px] leading-relaxed text-[var(--app-text-secondary)]">
              Vérifiez bien ces informations. Les crédits quittent votre solde dès l’envoi ; si la demande est refusée, ils vous sont rendus.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={isSubmitting}
                className="min-h-11 rounded-2xl border border-[var(--app-border)] bg-[var(--app-bg)] text-xs font-bold text-[var(--app-text-secondary)] cursor-pointer disabled:opacity-50"
              >
                Modifier
              </button>
              <button
                type="button"
                onClick={() => void sendRequest()}
                disabled={isSubmitting}
                className="min-h-11 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                data-testid="withdrawal-confirm-submit"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Envoyer la demande
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
