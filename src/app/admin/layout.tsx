import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { getServerI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n()
  return { title: `${t('admin.title')} — Karea`, robots: { index: false, follow: false } }
}

/** Réservé aux administrateurs (table admin_users) : les autres comptes obtiennent une page introuvable. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) notFound()

  return <LocaleProvider namespaces={['common', 'verification', 'admin']}>{children}</LocaleProvider>
}
