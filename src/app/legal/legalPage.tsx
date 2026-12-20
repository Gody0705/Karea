import type { Metadata } from 'next'
import { getLocale } from '@/lib/i18n/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadLegalContent } from '@/content/legal/load'
import { LEGAL_PATHS } from '@/content/legal/constants'
import type { LegalDocKey } from '@/content/legal/types'
import { LegalDocumentView } from './LegalDocumentView'

/** Titre et description de la page, dans la langue de la personne. */
export async function legalMetadata(docKey: LegalDocKey): Promise<Metadata> {
  const content = await loadLegalContent(await getLocale())
  const doc = content[docKey]
  return {
    title: `${doc.title} — Karea`,
    description: doc.summary,
    alternates: { canonical: LEGAL_PATHS[docKey] },
  }
}

/**
 * Durée de conservation des messages réglée dans Admin › Réglages (app_config.message_retention_days).
 * Lue côté serveur (la page est publique, la table n'est lisible que par les membres connectés) ;
 * null si elle ne peut pas être lue : le texte dit alors « une durée fixée par Karea ».
 */
async function readMessageRetentionDays(): Promise<number | null> {
  try {
    const admin = createAdminClient()
    if (!admin) return null
    const { data, error } = await admin.from('app_config').select('value').eq('key', 'message_retention_days').maybeSingle()
    if (error || !data) return null
    const days = Number(data.value)
    return Number.isInteger(days) && days > 0 ? days : null
  } catch {
    return null
  }
}

/** Page complète (lisible sans compte : voir src/lib/supabase/middleware.ts). */
export async function LegalPage({ docKey }: { docKey: LegalDocKey }) {
  const locale = await getLocale()
  const [content, retentionDays] = await Promise.all([loadLegalContent(locale), readMessageRetentionDays()])
  return <LegalDocumentView locale={locale} content={content} docKey={docKey} retentionDays={retentionDays} />
}
