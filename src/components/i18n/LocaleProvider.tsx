import type { ReactNode } from 'react'
import { getLocale, getMessages } from '@/lib/i18n/server'
import type { Messages, Namespace } from '@/lib/i18n/translate'
import { I18nProvider } from './I18nProvider'

/**
 * Charge la langue de la requête côté serveur et transmet aux composants clients
 * uniquement les sections de textes demandées : le reste du dictionnaire n'est jamais
 * envoyé au navigateur (ex. l'écran d'information réservé aux femmes).
 */
export async function LocaleProvider({
  namespaces,
  applyDirection = true,
  children,
}: {
  namespaces: Namespace[]
  applyDirection?: boolean
  children: ReactNode
}) {
  const locale = await getLocale()
  const messages = await getMessages(locale)
  const subset = Object.fromEntries(namespaces.map((ns) => [ns, messages[ns]])) as Partial<Messages>

  return (
    <I18nProvider locale={locale} messages={subset} applyDirection={applyDirection}>
      {children}
    </I18nProvider>
  )
}
