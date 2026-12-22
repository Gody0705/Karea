'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, ExternalLink, Loader2, X } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { fetchPaymentStatus, forgetPayment } from '@/lib/saspay/client'
import type { MySaspayPayment } from '@/types/database'

/** Suivi : toutes les 3 secondes pendant 2 minutes, puis seulement au retour sur la page ou sur demande. */
const POLL_MS = 3000
const POLL_COUNT = 40

/** Statuts qui ne changeront plus (un échec peut encore être suivi d'un nouvel essai réussi sur la page SasPay). */
const isSettled = (status: MySaspayPayment['status'] | undefined) => status === 'succeeded' || status === 'review'

/**
 * Carte « Paiement en cours… » puis « Tokens ajoutés » (ou échoué, à vérifier, expiré).
 * Elle affiche seulement ce que renvoie le serveur (get_my_saspay_payment) : jamais de crédit dans le navigateur.
 * checkoutUrl : pendant un appel, la page SasPay s'ouvre dans un nouvel onglet depuis ce bouton (l'appel continue).
 */
export function PaymentStatusCard({
  paymentId,
  checkoutUrl,
  formatAmount,
  onCredited,
  onClose,
}: {
  paymentId: string
  checkoutUrl?: string | null
  formatAmount: (amount: number, currency: string) => string
  onCredited: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [payment, setPayment] = useState<MySaspayPayment | null>(null)
  const [isSlow, setIsSlow] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const creditedRef = useRef(false)
  const statusRef = useRef<MySaspayPayment['status'] | undefined>(undefined)
  const onCreditedRef = useRef(onCredited)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCreditedRef.current = onCredited
    onCloseRef.current = onClose
  }, [onCredited, onClose])

  const check = useCallback(async () => {
    const next = await fetchPaymentStatus(paymentId)
    if (next === undefined) return
    if (next === null) {
      // Pas un paiement de ce compte (ou inconnu) : rien à montrer
      forgetPayment(paymentId)
      onCloseRef.current()
      return
    }
    statusRef.current = next.status
    setPayment(next)
    if (next.status === 'succeeded' && !creditedRef.current) {
      creditedRef.current = true
      onCreditedRef.current()
    }
    if (isSettled(next.status) || next.status === 'expired') forgetPayment(paymentId)
  }, [paymentId])

  // Suivi régulier pendant 2 minutes
  useEffect(() => {
    let count = 0
    let timer: ReturnType<typeof setTimeout> | null = null
    let stopped = false
    const tick = async () => {
      await check()
      count += 1
      if (stopped || isSettled(statusRef.current)) return
      if (count >= POLL_COUNT) {
        setIsSlow(true)
        return
      }
      timer = setTimeout(tick, POLL_MS)
    }
    void tick()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
    }
  }, [check])

  // Retour sur la page (onglet SasPay fermé, appli rouverte) : on revérifie tout de suite
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !isSettled(statusRef.current)) void check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [check])

  const checkAgain = async () => {
    setIsChecking(true)
    await check()
    setIsChecking(false)
  }

  const status = payment?.status ?? 'pending'
  const tone =
    status === 'succeeded'
      ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
      : status === 'failed' || status === 'expired'
        ? 'border-rose-500/40 bg-rose-500/[0.08]'
        : status === 'review'
          ? 'border-amber-500/40 bg-amber-500/[0.08]'
          : 'border-[var(--app-primary)]/40 bg-[var(--app-surface)]'
  const Icon = status === 'succeeded' ? CheckCircle2 : status === 'pending' ? (checkoutUrl ? ExternalLink : Loader2) : status === 'review' ? Clock : AlertCircle
  const iconColor =
    status === 'succeeded' ? 'text-emerald-400' : status === 'review' ? 'text-amber-400' : status === 'pending' ? 'text-[var(--app-primary)]' : 'text-rose-400'

  const showReady = status === 'pending' && !!checkoutUrl
  const title = showReady ? t('shop.readyTitle') : t(`shop.${status}Title`)
  const body = showReady
    ? t('shop.readyText')
    : status === 'succeeded'
      ? t('shop.succeededText', { tokens: payment?.tokens ?? '' })
      : status === 'pending'
        ? isSlow
          ? t('shop.slowText')
          : t('shop.pendingText')
        : t(`shop.${status}Text`)

  return (
    <div className={`relative rounded-3xl border p-4 shadow-xl ${tone}`} data-testid="payment-status" data-status={status} role="status" aria-live="polite">
      <button
        type="button"
        onClick={() => {
          if (isSettled(status) || status === 'expired' || status === 'failed') forgetPayment(paymentId)
          onClose()
        }}
        className="absolute end-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] cursor-pointer"
        aria-label={t('shop.close')}
        data-testid="payment-status-close"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex items-start gap-3 pe-7">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor} ${status === 'pending' && !checkoutUrl ? 'animate-spin' : ''}`} />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-extrabold text-[var(--app-text-primary)]" data-testid="payment-status-title">
            {title}
          </p>
          {payment && (
            <p className="text-[11px] font-semibold text-[var(--app-text-secondary)]">
              {t('shop.summary', { tokens: payment.tokens.toLocaleString(), amount: formatAmount(Number(payment.amount), payment.currency) })}
            </p>
          )}
          <p className="text-xs leading-relaxed text-[var(--app-text-secondary)]">{body}</p>
        </div>
      </div>

      {showReady && (
        <a
          href={checkoutUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ background: 'var(--app-button-gradient)' }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold text-white shadow-md"
          data-testid="payment-open-checkout"
        >
          <ExternalLink className="h-4 w-4" />
          {t('shop.readyButton')}
        </a>
      )}

      {status === 'pending' && isSlow && (
        <button
          type="button"
          onClick={checkAgain}
          disabled={isChecking}
          className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-1.5 text-xs font-bold text-[var(--app-text-secondary)] hover:text-[var(--app-text-primary)] cursor-pointer disabled:opacity-60"
          data-testid="payment-check-again"
        >
          {isChecking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {t('shop.checkAgain')}
        </button>
      )}
    </div>
  )
}
