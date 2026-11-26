import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Tv, Globe, MessageCircle, User } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useUnreadMessagesCount } from '@/lib/hooks/useUnreadMessagesCount'

import { useTheme } from '@/contexts/ThemeContext'

interface BottomNavProps {
  unreadMessagesCount?: number
}

export const BottomNav: React.FC<BottomNavProps> = ({ unreadMessagesCount }) => {
  const pathname = usePathname()
  const { currentTheme } = useTheme()
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUserId(user.id)
    })
  }, [])

  const liveUnreadCount = useUnreadMessagesCount(currentUserId)
  const finalBadgeCount = unreadMessagesCount !== undefined ? unreadMessagesCount : liveUnreadCount

  const navItems = [
    {
      label: 'Galerie',
      href: '/discover',
      icon: Tv,
      active: pathname.startsWith('/discover'),
    },
    {
      label: 'Hasard',
      href: '/random',
      icon: Globe,
      active: pathname.startsWith('/random'),
    },
    {
      label: 'Messages',
      href: '/messages',
      icon: MessageCircle,
      active: pathname.startsWith('/messages'),
      badge: finalBadgeCount > 0 ? finalBadgeCount : undefined,
    },
    {
      label: 'Profil',
      href: '/profile',
      icon: User,
      active: pathname.startsWith('/profile') || pathname.startsWith('/settings'),
    },
  ]

  return (
    <nav
      className="fixed bottom-0 inset-x-0 max-w-md mx-auto z-40 backdrop-blur-xl border-t px-2 py-1.5 pb-2 transition-all duration-300 bg-[var(--app-nav-bg)] border-[var(--app-border)] shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
      aria-label="Navigation principale"
    >
      <div className="grid grid-cols-4 items-center">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = item.active

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-1 rounded-2xl transition-all duration-200 relative group cursor-pointer ${
                isActive
                  ? 'text-[var(--app-primary)]'
                  : 'text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)]'
              }`}
            >
              {/* Conteneur d'icône avec badge */}
              <div className="relative flex items-center justify-center">
                <div
                  className={`w-10 h-7 rounded-xl flex items-center justify-center transition-all duration-200 ${
                    isActive
                      ? 'bg-[var(--app-primary-subtle)] text-[var(--app-primary)] shadow-sm'
                      : 'text-[var(--app-text-muted)] group-hover:bg-[var(--app-surface-subtle)] group-hover:text-[var(--app-text-primary)]'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 transition-transform duration-200 ${
                      isActive ? 'scale-110 stroke-[2.3]' : 'stroke-[1.8]'
                    }`}
                  />
                </div>

                {/* Badge compteur non-lus (Messages) */}
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 text-white text-[9px] font-black rounded-full flex items-center justify-center animate-pulse shadow-md bg-[var(--app-primary)] border-2 border-[var(--app-surface)]"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>

              {/* Libellé */}
              <span
                className={`text-[10px] tracking-tight mt-0.5 transition-all duration-200 ${
                  isActive
                    ? 'font-bold text-[var(--app-primary)]'
                    : 'font-medium text-[var(--app-text-muted)] group-hover:text-[var(--app-text-primary)]'
                }`}
              >
                {item.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
