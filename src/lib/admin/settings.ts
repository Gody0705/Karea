/** Réglages de l'admin : libellés lisibles des clés de app_config et tarifs encore écrits dans le code. */

export type ConfigGroup = 'share' | 'rates' | 'moderation' | 'bonus' | 'other'

export interface ConfigMeta {
  label: string
  group: ConfigGroup
  unit?: string
  hint?: string
  /** Calculée automatiquement (non modifiable directement) */
  derived?: boolean
  /** Présente dans app_config mais lue par aucun code pour l'instant */
  unused?: boolean
}

export const CONFIG_GROUPS: { key: ConfigGroup; title: string; description?: string }[] = [
  { key: 'share', title: 'Partage des gains et retrait', description: 'Lus par les appels, les cadeaux et la page Retrait des femmes.' },
  { key: 'rates', title: 'Tarifs par minute', description: 'Prévus pour les niveaux des femmes : aucun code ne lit encore ces valeurs.' },
  { key: 'moderation', title: 'Modération' },
  { key: 'bonus', title: 'Bonus quotidien' },
  { key: 'other', title: 'Autres réglages' },
]

export const CONFIG_META: Record<string, ConfigMeta> = {
  female_share_percentage: { label: 'Part des femmes sur les appels', group: 'share', unit: '%', hint: 'La part de la plateforme (le reste) se met à jour toute seule.' },
  platform_share_percentage: { label: 'Part de la plateforme sur les appels', group: 'share', unit: '%', derived: true, hint: '100 − part des femmes.' },
  gift_female_share_percent: { label: 'Part des femmes sur les cadeaux', group: 'share', unit: '%' },
  withdrawal_rate_usd: { label: 'Taux de retrait (valeur d’un token pour la femme)', group: 'share', unit: '$ par token', hint: 'Sert à la dette envers les femmes et à la page Retrait.' },
  default_call_price_per_minute: { label: 'Tarif de départ', group: 'rates', unit: 'tokens/min', unused: true },
  min_call_price_per_minute: { label: 'Tarif minimum', group: 'rates', unit: 'tokens/min', unused: true },
  max_call_price_per_minute: { label: 'Tarif maximum', group: 'rates', unit: 'tokens/min', unused: true },
  call_price_step: { label: 'Palier entre deux tarifs', group: 'rates', unit: 'tokens/min', unused: true },
  min_precall_seconds_required: { label: 'Solde minimum avant un appel', group: 'rates', unit: 'secondes', unused: true },
  report_review_threshold: { label: 'Seuil « À étudier »', group: 'moderation', unit: 'personnes', hint: 'Nombre de personnes différentes qui signalent un membre (signalements rejetés exclus).' },
  message_retention_days: { label: 'Conservation des messages', group: 'moderation', unit: 'jours', hint: 'Les conversations signalées sont gardées jusqu’au traitement.' },
}

export function configMeta(key: string): ConfigMeta {
  if (CONFIG_META[key]) return CONFIG_META[key]
  if (key.startsWith('daily_bonus')) return { label: key, group: 'bonus' }
  return { label: key, group: 'other' }
}

/**
 * Tarifs encore écrits dans le code (pas dans app_config) : affichés en lecture seule.
 * Ils deviendront modifiables lors d'une étape « facturation » à part.
 */
export const HARDCODED_PRICES: { label: string; value: string; where: string }[] = [
  { label: 'Tarif du Hasard', value: '15 tokens/min', where: 'Fonction find_random_match (modifiée à la main en production) et page Hasard' },
  { label: 'Solde minimum pour lancer le Hasard', value: '3 tokens', where: 'Fonction find_random_match et page Hasard' },
  { label: 'Déblocage d’une conversation', value: '500', where: 'Valeur par défaut de la colonne conversations.unlock_price' },
  { label: 'Tarif minimum facturé par minute', value: '25 tokens/min', where: 'Fonction de facturation des appels (billing_per_minute)' },
]

/** Lecture d'une saisie numérique (virgule ou point, espaces ignorés) ; NaN si invalide. */
export function parseNumberInput(value: string): number {
  const cleaned = value.replace(/[\s  ]/g, '').replace(',', '.')
  if (cleaned === '' || !/^-?\d*\.?\d+$/.test(cleaned)) return Number.NaN
  return Number(cleaned)
}
