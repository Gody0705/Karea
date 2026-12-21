import type { Metadata, Viewport } from 'next'
import { InstallPage } from '@/components/install/InstallPage'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { getServerI18n } from '@/lib/i18n/server'
import { publicPageMetadata, secondaryPageTitle } from '@/lib/seo'

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getServerI18n()
  // Une seule adresse officielle : /installer?code=… (liens d'invitation) renvoie à /installer
  return publicPageMetadata({
    title: secondaryPageTitle(t('install.metaTitle')),
    description: t('install.metaDescription'),
    path: '/installer',
    locale,
  })
}

export const viewport: Viewport = {
  themeColor: '#06050F',
}

/** livekarea.app/installer : page des liens de pub, ouverte à tous (avec ou sans compte) */
export default function InstallerPage() {
  return (
    <LocaleProvider namespaces={['common', 'install']}>
      <InstallPage />
    </LocaleProvider>
  )
}
