import type { ReactNode } from 'react'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { MainAppShell } from './MainAppShell'

export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <LocaleProvider namespaces={['common', 'nav', 'verification', 'photos', 'gallery', 'countries', 'profileView', 'interests', 'report', 'account', 'logout', 'random', 'me', 'level', 'tasks', 'rating', 'invite', 'inbox', 'install', 'call', 'push', 'chat', 'shop', 'welcome', 'charter', 'announcement', 'freeCall', 'greeting']} applyDirection={false}>
      <MainAppShell>{children}</MainAppShell>
    </LocaleProvider>
  )
}
