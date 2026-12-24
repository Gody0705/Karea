import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { getServerI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n()
  return { title: t('meta.title'), description: t('meta.description') }
}

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider namespaces={['common', 'auth', 'gender', 'register', 'countries', 'login', 'password']}>
      {children}
    </LocaleProvider>
  )
}
