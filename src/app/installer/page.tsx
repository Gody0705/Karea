import type { Metadata, Viewport } from 'next'
import { InstallPage } from '@/components/install/InstallPage'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { LOCALES } from '@/lib/i18n/config'
import { getServerI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getServerI18n()
  const title = `${t('install.metaTitle')} — Karea`
  const description = t('install.metaDescription')

  return {
    metadataBase: new URL('https://livekarea.app'),
    title,
    description,
    alternates: { canonical: '/installer' },
    openGraph: {
      title,
      description,
      url: '/installer',
      siteName: 'Karea',
      locale: LOCALES[locale].ogLocale,
      type: 'website',
      images: [{ url: '/icons/karea-512.png', width: 512, height: 512, alt: t('common.logoAlt') }],
    },
  }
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
