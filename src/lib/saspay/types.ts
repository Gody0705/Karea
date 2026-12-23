/** Admin › Réglages « SasPay » : réponse de GET /api/admin/saspay (aucun secret, seulement leur présence). */

export interface AdminSaspayNetwork {
  country_code: string
  country_name: string | null
  currency: string | null
  network_code: string
  network_name: string | null
  otp_required: boolean
  /** Premier palier de frais d'encaissement (pourcentage, fixe, mode) */
  fee_percent: string | null
  fee_fixed: string | null
  fee_charge_mode: string | null
}

export interface AdminSaspayStatus {
  environment: 'sandbox' | 'live' | null
  hasApiKey: boolean
  hasWebhookSecret: boolean
  hasServiceKey: boolean
  /** La base a encore l'ancien verrou « admins seulement » (paiements_saspay.sql pas ré-exécuté) */
  oldAdminLock: boolean
  webhookUrl: string
  /** Résultat de GET /pricing/my-rates/ avec la clé */
  check: 'ok' | 'not_configured' | 'unauthorized' | 'forbidden' | 'rate_limited' | 'unreachable' | 'error'
  networks: AdminSaspayNetwork[]
}
