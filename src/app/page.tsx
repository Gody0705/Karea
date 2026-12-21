import type { Metadata, Viewport } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LandingPage } from '@/components/landing/LandingPage'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { ACTIVE_LOCALES } from '@/lib/i18n/config'
import { getServerI18n } from '@/lib/i18n/server'
import { LEGAL_CONTACT_EMAIL, LEGAL_PUBLISHER_NAME } from '@/content/legal/constants'
import { SITE_ALT_NAME, SITE_NAME, SITE_URL, publicPageMetadata } from '@/lib/seo'

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getServerI18n()
  return publicPageMetadata({
    title: t('meta.title'),
    description: t('meta.description'),
    path: '/',
    locale,
    imageAlt: `${SITE_NAME} – ${t('common.tagline')}`,
  })
}

/**
 * Données structurées (schema.org) lues par Google : l'organisation Karea (aussi appelée LiveKarea,
 * éditée par YGOGROUP LLC) et son site. Le nom « LiveKarea » évite la confusion avec karea.app.
 */
function structuredData() {
  const organizationId = `${SITE_URL}/#organization`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: SITE_NAME,
        alternateName: SITE_ALT_NAME,
        legalName: LEGAL_PUBLISHER_NAME,
        url: `${SITE_URL}/`,
        logo: { '@type': 'ImageObject', url: `${SITE_URL}/icons/karea-512.png`, width: 512, height: 512 },
        email: LEGAL_CONTACT_EMAIL,
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: SITE_NAME,
        alternateName: [SITE_ALT_NAME, 'livekarea.app'],
        url: `${SITE_URL}/`,
        inLanguage: ACTIVE_LOCALES,
        publisher: { '@id': organizationId },
      },
    ],
  }
}

export const viewport: Viewport = {
  themeColor: '#06050F',
}

export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user) redirect('/discover')

  return (
    <LocaleProvider namespaces={['common', 'install']}>
      <script
        type="application/ld+json"
        // JSON sans « < » : aucun risque de fermer la balise script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData()).replace(/</g, '\\u003c') }}
      />
      <LandingPage />
    </LocaleProvider>
  )
}
