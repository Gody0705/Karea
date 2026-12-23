'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Copy, Loader2, RefreshCw, XCircle } from 'lucide-react'
import type { AdminSaspayStatus } from '@/lib/saspay/types'
import { BTN_GHOST, Badge, CARD } from './ui'

const CHECK_LABELS: Record<AdminSaspayStatus['check'], string> = {
  ok: 'Connexion à SasPay réussie',
  not_configured: 'Pas de clé : aucun appel à SasPay',
  unauthorized: 'Clé refusée par SasPay (absente, invalide ou expirée)',
  forbidden: 'Accès refusé par SasPay (compte suspendu ou droit « Encaisser » absent)',
  rate_limited: 'Trop d’appels à SasPay : réessayez dans une minute',
  unreachable: 'SasPay ne répond pas pour le moment',
  error: 'Réponse inattendue de SasPay',
}

function Present({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-xs">
      {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-red-400" />}
      <span className="text-white/80">{label}</span>
      <span className={ok ? 'text-emerald-300' : 'text-red-300'}>{ok ? 'présente' : 'absente'}</span>
    </li>
  )
}

/**
 * Admin › Réglages « SasPay » : mode (test ou réel), présence de la clé et du secret (jamais leur valeur),
 * adresse du webhook à créer dans le tableau de bord SasPay, réseaux d'encaissement ouverts sur le compte.
 */
export function AdminSaspaySettings() {
  const [status, setStatus] = useState<AdminSaspayStatus | null>(null)
  const [failed, setFailed] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  const load = useCallback(
    () =>
      fetch('/api/admin/saspay', { cache: 'no-store', credentials: 'same-origin' })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status))
          return (await res.json()) as AdminSaspayStatus
        })
        .then(
          (next) => {
            setStatus(next)
            setFailed(false)
            setIsLoading(false)
          },
          () => {
            setFailed(true)
            setIsLoading(false)
          }
        ),
    []
  )

  useEffect(() => {
    void load()
  }, [load])

  const copyUrl = async () => {
    if (!status) return
    try {
      await navigator.clipboard.writeText(status.webhookUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const mode = status?.environment
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="settings-saspay">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">SasPay (paiement des tokens)</h2>
          <p className="mt-0.5 text-[11px] text-white/45">
            Variables Vercel : SASPAY_API_KEY (sk_test_… = test, sk_live_… = réel) et SASPAY_WEBHOOK_SECRET. Leurs valeurs ne sont jamais affichées.
          </p>
        </div>
        <button
          type="button"
          className={BTN_GHOST}
          onClick={() => {
            setIsLoading(true)
            void load()
          }}
          disabled={isLoading}
          aria-label="Revérifier SasPay"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!status && isLoading && (
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        </div>
      )}
      {failed && !status && <p className="text-xs text-red-300">Vérification impossible pour le moment.</p>}

      {status && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/60">Mode :</span>
            {mode === 'live' ? (
              <Badge tone="pink">Réel (argent réel)</Badge>
            ) : mode === 'sandbox' ? (
              <Badge tone="sky">Test (aucun argent réel)</Badge>
            ) : status.hasApiKey ? (
              <Badge tone="red">Clé d’un format inconnu (ni sk_test_ ni sk_live_)</Badge>
            ) : (
              <Badge tone="neutral">Non configuré : la boutique affiche « Paiement momentanément indisponible »</Badge>
            )}
          </div>
          {mode && (
            <div className="flex flex-wrap items-center gap-2" data-testid="saspay-access">
              <span className="text-xs text-white/60">Qui peut payer :</span>
              {mode === 'live' && !status.oldAdminLock ? (
                <Badge tone="green">Tous les hommes</Badge>
              ) : (
                <Badge tone="amber">Comptes admin seulement</Badge>
              )}
            </div>
          )}
          {mode === 'live' && status.oldAdminLock && (
            <p className="text-[11px] font-semibold text-amber-300" data-testid="saspay-old-lock">
              La base a encore l’ancien verrou « admins seulement » : ré-exécutez supabase/sql/paiements_saspay.sql pour ouvrir le paiement à tous les hommes. En attendant, les
              autres voient « Paiement momentanément indisponible ».
            </p>
          )}
          {mode === 'sandbox' && (
            <p className="text-[11px] text-white/55">En mode test, seuls les comptes admin peuvent payer (numéros de test SasPay). Les autres membres voient « Paiement momentanément indisponible ».</p>
          )}

          <ul className="space-y-1.5">
            <Present ok={status.hasApiKey} label="Clé API SasPay" />
            <Present ok={status.hasWebhookSecret} label="Secret du webhook" />
            <Present ok={status.hasServiceKey} label="Clé du serveur Supabase" />
          </ul>

          <p className={`flex items-center gap-2 text-xs font-semibold ${status.check === 'ok' ? 'text-emerald-300' : status.check === 'not_configured' ? 'text-white/50' : 'text-red-300'}`} data-testid="saspay-check">
            {status.check === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            {CHECK_LABELS[status.check]}
          </p>

          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/45">Webhook à créer dans le tableau de bord SasPay</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <code className="break-all text-xs text-white/85" data-testid="saspay-webhook-url">
                {status.webhookUrl}
              </code>
              <button type="button" onClick={copyUrl} className={`${BTN_GHOST} px-2 py-1 text-[11px]`}>
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copiée' : 'Copier'}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-white/50">Événements : transaction.success, transaction.failed, et webhook.test pour l’essai. Frais : « déduits » (Paramètres → Frais).</p>
          </div>

          {status.check === 'ok' && (
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-white/45">Réseaux d’encaissement ouverts ({status.networks.length})</p>
              {status.networks.length === 0 ? (
                <p className="text-xs text-white/50">Aucun réseau d’encaissement ouvert sur ce compte.</p>
              ) : (
                <div className="max-h-72 overflow-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="sticky top-0 bg-[#141419] text-[10px] uppercase tracking-wider text-white/40">
                      <tr>
                        <th className="py-1.5 pe-3 font-bold">Pays</th>
                        <th className="py-1.5 pe-3 font-bold">Réseau</th>
                        <th className="py-1.5 pe-3 font-bold">Devise</th>
                        <th className="py-1.5 pe-3 font-bold">Frais</th>
                        <th className="py-1.5 font-bold">Code à demander</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]" data-testid="saspay-networks">
                      {status.networks.map((n) => (
                        <tr key={`${n.country_code}-${n.network_code}`}>
                          <td className="py-1.5 pe-3">{n.country_name ?? n.country_code}</td>
                          <td className="py-1.5 pe-3">
                            {n.network_name ?? n.network_code} <span className="text-white/35">{n.network_code}</span>
                          </td>
                          <td className="py-1.5 pe-3">{n.currency ?? '—'}</td>
                          <td className="py-1.5 pe-3 tabular-nums text-white/70">
                            {n.fee_percent ? `${n.fee_percent} %` : '—'}
                            {n.fee_fixed && Number(n.fee_fixed) > 0 ? ` + ${n.fee_fixed}` : ''}
                            {n.fee_charge_mode ? <span className="text-white/40"> · {n.fee_charge_mode === 'DEDUCTED' ? 'déduits' : n.fee_charge_mode === 'ADD_ON' ? 'en plus' : n.fee_charge_mode}</span> : null}
                          </td>
                          <td className="py-1.5">{n.otp_required ? 'Oui (OTP)' : 'Non'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
