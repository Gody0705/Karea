'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowLeft, BadgeCheck, ChartLine, Ellipsis, Flag, Images, LayoutDashboard, Megaphone, ScrollText, Settings, Users, Wallet } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BRAND_GRADIENT } from '@/components/brand/styles'

const NAV: NavItem[] = [
  { href: '/admin', label: 'Vue d’ensemble', short: 'Accueil', icon: LayoutDashboard, exact: true, mobile: 'bar' },
  { href: '/admin/users', label: 'Utilisateurs', short: 'Membres', icon: Users, mobile: 'bar' },
  { href: '/admin/verifications', label: 'Vérifications', short: 'Vérif.', icon: BadgeCheck, badge: 'verifications', mobile: 'bar' },
  { href: '/admin/reports', label: 'Signalements', short: 'Signal.', icon: Flag, badge: 'reports', mobile: 'bar' },
  { href: '/admin/photos', label: 'Photos', short: 'Photos', icon: Images, mobile: 'bar' },
  { href: '/admin/withdrawals', label: 'Retraits', short: 'Retraits', icon: Wallet, badge: 'withdrawals', mobile: 'more' },
  { href: '/admin/finances', label: 'Finances', short: 'Finances', icon: ChartLine, mobile: 'more' },
  { href: '/admin/announcements', label: 'Annonces', short: 'Annonces', icon: Megaphone, mobile: 'more' },
  { href: '/admin/settings', label: 'Réglages', short: 'Réglages', icon: Settings, mobile: 'more' },
  { href: '/admin/logs', label: 'Journal', short: 'Journal', icon: ScrollText, mobile: 'more' },
]

type Counts = { verifications: number; reports: number; withdrawals: number }

type NavItem = {
  href: string
  label: string
  short: string
  icon: typeof Users
  exact?: boolean
  badge?: keyof Counts
  /** Rubrique pas encore construite : page « Bientôt » */
  soon?: boolean
  /** Sur mobile : dans la barre du bas, ou dans le menu « Plus » */
  mobile: 'bar' | 'more'
}

function SoonTag() {
  return <span className="rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white/40">Bientôt</span>
}

/** Cadre du tableau de bord : menu latéral sur ordinateur ; sur mobile, barre en bas + menu « Plus ». */
export function AdminShell({ adminEmail, children }: { adminEmail: string | null; children: React.ReactNode }) {
  const pathname = usePathname()
  const supabase = useMemo(() => createClient(), [])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [isMoreOpen, setIsMoreOpen] = useState(false)

  // Pastilles : vérifications en attente, signalements ouverts et retraits à payer (actualisées à chaque page)
  useEffect(() => {
    let cancelled = false
    supabase.rpc('admin_dashboard_stats').then(({ data }) => {
      if (!cancelled && data)
        setCounts({
          verifications: data.verifications.pending,
          reports: data.reports.open,
          withdrawals: data.withdrawals?.available ? Number(data.withdrawals.pending_count ?? 0) : 0,
        })
    })
    return () => {
      cancelled = true
    }
  }, [supabase, pathname])

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
  const barItems = NAV.filter((item) => item.mobile === 'bar')
  const moreItems = NAV.filter((item) => item.mobile === 'more')
  const isMoreActive = moreItems.some(isActive)
  // Pastille du bouton « Plus » : retraits à payer, etc.
  const moreCount = counts ? moreItems.reduce((sum, item) => sum + (item.badge ? counts[item.badge] : 0), 0) : 0

  return (
    <div className="min-h-screen w-full bg-[#06050F] text-white">
      {/* Menu latéral (ordinateur) */}
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-60 flex-col border-e border-white/[0.06] bg-[#0A0814] lg:flex">
        <Link href="/admin" className="flex items-center gap-2.5 px-5 py-5">
          <Image src="/karea-icon.png" alt="" width={32} height={32} className="h-8 w-8" />
          <span className="text-base font-extrabold">
            Karea <span className="text-white/45">Admin</span>
          </span>
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Administration">
          {NAV.map((item) => {
            const active = isActive(item)
            const count = item.badge && counts ? counts[item.badge] : 0
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active ? 'bg-white/[0.08] text-white' : 'text-white/60 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <item.icon className={`h-4 w-4 ${active ? 'text-[#FD6C5D]' : ''}`} />
                <span className="flex-1">{item.label}</span>
                {item.soon && <SoonTag />}
                {count > 0 && (
                  <span className={`rounded-full ${BRAND_GRADIENT} px-1.5 py-0.5 text-[10px] font-black text-white`}>{count}</span>
                )}
              </Link>
            )
          })}
        </nav>
        <div className="space-y-2 border-t border-white/[0.06] p-4">
          {adminEmail && <p className="truncate text-[11px] text-white/40">{adminEmail}</p>}
          <Link href="/discover" className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/60 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à l’application
          </Link>
        </div>
      </aside>

      {/* En-tête (mobile) */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-[#06050F]/85 px-4 py-3 backdrop-blur-md lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <Image src="/karea-icon.png" alt="" width={28} height={28} className="h-7 w-7" />
          <span className="text-sm font-extrabold">
            Karea <span className="text-white/45">Admin</span>
          </span>
        </Link>
        <Link href="/discover" className="inline-flex items-center gap-1 text-xs font-semibold text-white/60" aria-label="Retour à l’application">
          <ArrowLeft className="h-3.5 w-3.5" />
          App
        </Link>
      </header>

      <main className="px-4 pb-28 pt-5 sm:px-6 lg:ms-60 lg:px-8 lg:pb-10 lg:pt-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {/* Menu « Plus » (mobile) : rubriques qui ne tiennent pas dans la barre */}
      {isMoreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setIsMoreOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <nav
            id="admin-more-menu"
            aria-label="Autres rubriques"
            className="absolute inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] space-y-1 rounded-3xl border border-white/[0.08] bg-[#120E20] p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {moreItems.map((item) => {
              const active = isActive(item)
              const count = item.badge && counts ? counts[item.badge] : 0
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMoreOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold ${active ? 'bg-white/[0.08] text-white' : 'text-white/70'}`}
                >
                  <item.icon className={`h-5 w-5 ${active ? 'text-[#FD6C5D]' : ''}`} />
                  <span className="flex-1">{item.label}</span>
                  {item.soon && <SoonTag />}
                  {count > 0 && (
                    <span className={`rounded-full ${BRAND_GRADIENT} px-1.5 py-0.5 text-[10px] font-black text-white`}>{count}</span>
                  )}
                </Link>
              )
            })}
          </nav>
        </div>
      )}

      {/* Barre de navigation (mobile) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-6 border-t border-white/[0.08] bg-[#0A0814]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        aria-label="Administration"
      >
        {barItems.map((item) => {
          const active = isActive(item)
          const count = item.badge && counts ? counts[item.badge] : 0
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setIsMoreOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center gap-1 py-2.5 text-[10px] font-bold ${active ? 'text-white' : 'text-white/50'}`}
            >
              <item.icon className={`h-5 w-5 ${active ? 'text-[#FD6C5D]' : ''}`} />
              {item.short}
              {count > 0 && (
                <span className={`absolute end-[22%] top-1.5 min-w-4 rounded-full ${BRAND_GRADIENT} px-1 text-center text-[9px] font-black leading-4 text-white`}>
                  {count}
                </span>
              )}
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => setIsMoreOpen((open) => !open)}
          aria-expanded={isMoreOpen}
          aria-controls="admin-more-menu"
          className={`relative flex cursor-pointer flex-col items-center gap-1 py-2.5 text-[10px] font-bold ${isMoreOpen || isMoreActive ? 'text-white' : 'text-white/50'}`}
        >
          <Ellipsis className={`h-5 w-5 ${isMoreActive ? 'text-[#FD6C5D]' : ''}`} />
          Plus
          {moreCount > 0 && (
            <span className={`absolute end-[22%] top-1.5 min-w-4 rounded-full ${BRAND_GRADIENT} px-1 text-center text-[9px] font-black leading-4 text-white`}>
              {moreCount}
            </span>
          )}
        </button>
      </nav>
    </div>
  )
}
