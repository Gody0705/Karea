'use client'

import { createContext, use, useCallback, useMemo, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { LOCALE_COOKIE, getDirection, type Locale } from '@/lib/i18n/config'
import { createTranslator, type Messages } from '@/lib/i18n/translate'

const I18nContext = createContext<{ locale: Locale; messages: Partial<Messages> } | null>(null)

export function I18nProvider({
  locale,
  messages,
  applyDirection = true,
  children,
}: {
  locale: Locale
  messages: Partial<Messages>
  /** false : seuls les composants traduits posent eux-mêmes lang/dir (pages de l'app encore en français) */
  applyDirection?: boolean
  children: ReactNode
}) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages])
  return (
    <I18nContext value={value}>
      {/* lang/dir posés ici (et non sur <html>) : les pages de l'app pas encore traduites restent en français, de gauche à droite */}
      {applyDirection ? (
        <div lang={locale} dir={getDirection(locale)} className="contents">
          {children}
        </div>
      ) : (
        children
      )}
    </I18nContext>
  )
}

export function useI18n() {
  const context = use(I18nContext)
  if (!context) throw new Error('useI18n() doit être utilisé à l’intérieur de <I18nProvider>.')

  const router = useRouter()
  const t = useMemo(() => createTranslator(context.messages), [context.messages])

  const setLocale = useCallback(
    (next: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`
      router.refresh()
    },
    [router]
  )

  return { t, locale: context.locale, dir: getDirection(context.locale), setLocale }
}
