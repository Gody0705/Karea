import type { Metadata } from 'next'
import { getLocale } from '@/lib/i18n/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadLegalContent } from '@/content/legal/load'
import { LEGAL_PATHS } from '@/content/legal/constants'
import type { LegalDocKey } from '@/content/legal/types'
import { publicPageMetadata, secondaryPageTitle } from '@/lib/seo'
import { SUPPORT_WHATSAPP_KEY, formatWhatsappNumber, whatsappDigits } from '@/lib/support'
import { LegalDocumentView } from './LegalDocumentView'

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
 * - numéro WhatsApp du service client (app_config.support_whatsapp), écrit lisiblement.
 * null si un réglage ne peut pas être lu : le texte prend alors sa formule de repli.
 */
async function readLegalSettings(): Promise<{ retentionDays: number | null; supportWhatsapp: string | null }> {
  const none = { retentionDays: null, supportWhatsapp: null }
  try {
    const admin = createAdminClient()
    if (!admin) return none
    const { data, error } = await admin.from('app_config').select('key, value').in('key', ['message_retention_days', SUPPORT_WHATSAPP_KEY])
    if (error || !data) return none
    const value = (key: string) => data.find((row) => row.key === key)?.value
    const days = Number(value('message_retention_days'))
    const digits = whatsappDigits(value(SUPPORT_WHATSAPP_KEY))
    return {
      retentionDays: Number.isInteger(days) && days > 0 ? days : null,
      supportWhatsapp: digits ? formatWhatsappNumber(digits) : null,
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
    />
  )
}
