import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { AdminShell } from '@/components/admin/AdminShell'

export const metadata: Metadata = {
  title: 'Administration — Karea',
  robots: { index: false, follow: false },
}

/**
 * Réservé aux administrateurs (table admin_users). Double protection : le proxy et ce layout
 * redirigent les autres comptes vers l'accueil ; chaque fonction SQL revérifie is_admin().
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/')

  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) redirect('/')

  return (
    <LocaleProvider namespaces={['common', 'verification', 'announcement']} applyDirection={false}>
      <AdminShell adminEmail={user.email ?? null}>{children}</AdminShell>
    </LocaleProvider>
  )
}
