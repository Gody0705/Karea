import type { Metadata } from 'next'
import { getLocale } from '@/lib/i18n/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadLegalContent } from '@/content/legal/load'
import { LEGAL_PATHS } from '@/content/legal/constants'
import type { LegalDocKey } from '@/content/legal/types'
import { publicPageMetadata, secondaryPageTitle } from '@/lib/seo'
import { SUPPORT_WHATSAPP_KEY, formatWhatsappNumber, whatsappDigits } from '@/lib/support'
import { configNumber } from '@/lib/currency'
import { LegalDocumentView, type CharterSettings } from './LegalDocumentView'

/** Parts des femmes citées dans la Charte (les mêmes réglages que la facturation, Admin › Réglages) */
const SHARE_KEYS = {
  callShare: 'female_share_percentage',
  hasardShare: 'hasard_female_share_percentage',
  giftShare: 'gift_female_share_percent',
} as const

interface LegalSettings {
  retentionDays: number | null
  supportWhatsapp: string | null
  charter: CharterSettings
}

/** Titre et description de la page, dans la langue de la personne. */
export async function legalMetadata(docKey: LegalDocKey): Promise<Metadata> {
  const locale = await getLocale()
  const doc = (await loadLegalContent(locale))[docKey]
  return publicPageMetadata({
    title: secondaryPageTitle(doc.title),
    description: doc.summary,
    path: LEGAL_PATHS[docKey],
    locale,
  })
}

/**
 * Réglages d'Admin › Réglages cités dans les textes, lus côté serveur (la page est publique, la table
 * n'est lisible que par les membres connectés) :
 * - durée de conservation des messages (app_config.message_retention_days) ;
 * - numéro WhatsApp du service client (app_config.support_whatsapp), écrit lisiblement ;
 * - Charte des créatrices : parts des femmes (appels, Hasard, cadeaux) et minimum de retrait en crédits
 *   (get_withdrawal_minimum : minimum en dollars withdrawal_min_usd, converti en crédits par la base).
 * null si un réglage ne peut pas être lu : le texte prend alors sa formule de repli.
 */
async function readLegalSettings(): Promise<LegalSettings> {
  const none: LegalSettings = {
    retentionDays: null,
    supportWhatsapp: null,
    charter: { callShare: null, hasardShare: null, giftShare: null, withdrawalMinTokens: null },
  }
  try {
    const admin = createAdminClient()
    if (!admin) return none
    const [{ data, error }, minimum] = await Promise.all([
      admin
        .from('app_config')
        .select('key, value')
        .in('key', ['message_retention_days', SUPPORT_WHATSAPP_KEY, ...Object.values(SHARE_KEYS)]),
      admin.rpc('get_withdrawal_minimum'),
    ])
    if (error || !data) return none
    const value = (key: string) => data.find((row) => row.key === key)?.value
    const days = Number(value('message_retention_days'))
    const digits = whatsappDigits(value(SUPPORT_WHATSAPP_KEY))
    return {
      retentionDays: Number.isInteger(days) && days > 0 ? days : null,
      supportWhatsapp: digits ? formatWhatsappNumber(digits) : null,
      charter: {
        callShare: configNumber(value(SHARE_KEYS.callShare)),
        hasardShare: configNumber(value(SHARE_KEYS.hasardShare)),
        giftShare: configNumber(value(SHARE_KEYS.giftShare)),
        // Minimum illisible : formule de repli du texte (null) ; minimum à 0 : « aucun »
        withdrawalMinTokens: minimum.error || !minimum.data?.available ? null : Number(minimum.data.min_tokens),
      },
    }
  } catch {
    return none
  }
}

/** Page complète (lisible sans compte : voir src/lib/supabase/middleware.ts). */
export async function LegalPage({ docKey }: { docKey: LegalDocKey }) {
  const locale = await getLocale()
  const [content, settings] = await Promise.all([loadLegalContent(locale), readLegalSettings()])
  return (
    <LegalDocumentView
      locale={locale}
      content={content}
      docKey={docKey}
      retentionDays={settings.retentionDays}
      supportWhatsapp={settings.supportWhatsapp}
      charterSettings={settings.charter}
    />
  )
}
