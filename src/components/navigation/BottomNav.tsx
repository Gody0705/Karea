'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutGrid, MessageCircle, Shuffle, UserRound, type LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getSessionUser } from '@/lib/auth/currentAccount'
import { useUnreadMessagesCount } from '@/lib/hooks/useUnreadMessagesCount'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'

interface NavItem {
  href: string
  label: MessageKey
  icon: LucideIcon
  /** Pages qui allument ce bouton */
  match: string[]
}

const NAV_ITEMS: NavItem[] = [
  { href: '/discover', label: 'nav.gallery', icon: LayoutGrid, match: ['/discover'] },
  { href: '/random', label: 'nav.random', icon: Shuffle, match: ['/random'] },
  { href: '/messages', label: 'nav.messages', icon: MessageCircle, match: ['/messages'] },
  { href: '/profile', label: 'nav.profile', icon: UserRound, match: ['/profile', '/settings'] },
]

/**
 * Barre du bas : 4 icônes, sans texte à l'écran (le nom de chaque bouton reste lu par les
 * lecteurs d'écran). Pastille rouge sur Messages tant qu'il reste des messages non lus.
 */
export function BottomNav({ unreadMessagesCount }: { unreadMessagesCount?: number }) {
  const pathname = usePathname()
  const { t, locale, dir } = useI18n()
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)

  // Session lue sur le téléphone (partagée, sans aller-retour au serveur) : la pastille se met à jour tout de suite
  useEffect(() => {
    void getSessionUser(createClient()).then((user) => {
      if (user) setCurrentUserId(user.id)
    })
  }, [])

  const liveUnreadCount = useUnreadMessagesCount(currentUserId)
  const unread = unreadMessagesCount ?? liveUnreadCount

  return (
    <nav
      lang={locale}
      dir={dir}
      aria-label={t('nav.label')}
      className="fixed bottom-0 inset-x-0 z-40 mx-auto max-w-md border-t border-[var(--app-border)] bg-[var(--app-nav-bg)] backdrop-blur-xl shadow-[0_-4px_20px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom)] transition-colors duration-200"
      data-testid="bottom-nav"
    >
      <ul className="grid h-16 grid-cols-4">
        {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
          const active = match.some((path) => pathname.startsWith(path))
          const badge = href === '/messages' ? unread : 0
          const name = t(label)

          return (
            <li key={href} className="flex">
              <Link
                href={href}
                aria-label={badge > 0 ? `${name} — ${t('nav.unread', { count: badge })}` : name}
                aria-current={active ? 'page' : undefined}
                title={name}
                className="group flex flex-1 items-center justify-center cursor-pointer touch-manipulation"
                data-testid={`nav-${href.slice(1)}`}
              >
                <span
                  className={`relative flex h-12 w-16 items-center justify-center rounded-2xl transition-colors duration-200 ${
                    active
                      ? 'bg-[var(--app-primary-subtle)] text-[var(--app-primary)]'
                      : 'text-[var(--app-text-muted)] group-hover:text-[var(--app-text-primary)]'
                  }`}
                >
                  <Icon aria-hidden="true" className={`h-7 w-7 ${active ? 'stroke-[2.4]' : 'stroke-2'}`} />

                  {badge > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 end-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-[var(--app-surface)]"
                      data-testid="nav-unread-badge"
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
