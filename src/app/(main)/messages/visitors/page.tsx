'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Eye, Loader2, UserRound } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BottomNav } from '@/components/navigation/BottomNav'
import { CountryFlag } from '@/components/gallery/CountryFlag'
import { VerifiedBadge } from '@/components/verification/VerifiedBadge'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { fetchMyVisitors } from '@/lib/visitors'
import { profileHref, rememberOpenedFromDiscover } from '@/lib/profile/navigation'
import { countryName, toCountryCode } from '@/lib/utils/country'
import { formatListDate } from '@/lib/utils/date'
import type { ProfileVisitor } from '@/types/database'

/** Plus grand nombre de visiteurs affichés (la base n'en renvoie pas plus) */
const VISITORS_LIMIT = 100

/** Visiteurs : les personnes qui ont vu mon profil, les plus récentes d'abord. */
export default function VisitorsPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [visitors, setVisitors] = useState<ProfileVisitor[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let isMounted = true

    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      const { visitors: list } = await fetchMyVisitors(supabase, VISITORS_LIMIT)
      if (isMounted) setVisitors(list)
    }

    load().catch((err) => {
      console.error('[visiteurs] Chargement impossible :', err)
      if (isMounted) setFailed(true)
    })
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom))]"
    >
      <header className="sticky top-0 z-30 flex items-center gap-2 bg-[var(--app-surface)] px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => router.push('/messages')}
          aria-label={t('me.back')}
          className="flex h-12 w-12 items-center justify-center rounded-full cursor-pointer touch-manipulation"
          data-testid="visitors-back"
        >
          <ArrowLeft aria-hidden="true" className="h-7 w-7 rtl:rotate-180" />
        </button>
        <h1 className="text-2xl font-bold">{t('inbox.visitors')}</h1>
      </header>

      {failed ? (
        <p role="alert" className="px-6 py-16 text-center text-lg text-[var(--app-text-muted)]" data-testid="visitors-error">
          {t('inbox.visitorsError')}
        </p>
      ) : visitors === null ? (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 py-16">
          <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
          <p className="text-base text-[var(--app-text-muted)]">{t('inbox.loading')}</p>
        </div>
      ) : visitors.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center" data-testid="visitors-empty">
          <span aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full bg-[#FE2B72]/10 text-[#FE2B72]">
            <Eye className="h-10 w-10" strokeWidth={1.5} />
          </span>
          <p className="text-lg font-semibold">{t('inbox.noVisitors')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--app-border-subtle)]" data-testid="visitors-list">
          {visitors.map((v) => {
            const name = v.first_name || t('gallery.noName')
            const code = toCountryCode(v.country)
            const country = code ? countryName(code, locale, (key) => t(key as MessageKey)) : null
            return (
              <li key={v.visitor_id}>
                <Link
                  href={profileHref(v.visitor_id)}
                  onClick={() => rememberOpenedFromDiscover(v.visitor_id)}
                  className="flex min-h-20 items-center gap-3 px-4 py-2.5 cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)] transition-colors"
                  data-testid="visitor-row"
                >
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--app-surface-subtle)]">
                    {v.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={v.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <UserRound aria-hidden="true" className="h-7 w-7 text-[var(--app-text-muted)]" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-lg font-semibold" data-testid="visitor-name">
                        {name}
                      </span>
                      {v.gender === 'female' && v.is_verified && <VerifiedBadge variant="icon" className="h-5 w-5 shrink-0" />}
                      <span className="ms-auto shrink-0 text-sm text-[var(--app-text-muted)]" data-testid="visitor-time">
                        {formatListDate(v.visited_at, locale, t('inbox.yesterday'))}
                      </span>
                    </span>
                    {code && country && (
                      <span className="flex items-center gap-2 text-base text-[var(--app-text-muted)]" data-testid="visitor-country">
                        <CountryFlag code={code} round className="h-4 w-4" />
                        <span className="truncate">{country}</span>
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <BottomNav />
    </main>
  )
}
