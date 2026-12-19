import type { Metadata, Viewport } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LandingPage } from '@/components/landing/LandingPage'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { LOCALES } from '@/lib/i18n/config'
import { getServerI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getServerI18n()
  const title = t('meta.title')
  const description = t('meta.description')

  return {
    metadataBase: new URL('https://livekarea.app'),
    title,
    description,
    alternates: { canonical: '/' },
    openGraph: {
      title,
      description,
      url: '/',
      siteName: 'Karea',
      locale: LOCALES[locale].ogLocale,
      type: 'website',
      images: [{ url: '/icons/karea-512.png', width: 512, height: 512, alt: t('common.logoAlt') }],
    },
    twitter: {
      card: 'summary',
      title,
      description,
      images: ['/icons/karea-512.png'],
    },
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
      <LandingPage />
    </LocaleProvider>
  )
}
