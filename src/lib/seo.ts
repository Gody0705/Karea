import type { Metadata } from 'next'
import { LOCALES, type Locale } from '@/lib/i18n/config'
import { LEGAL_DOC_KEYS, LEGAL_PATHS } from '@/content/legal/constants'

/**
 * Référencement Google et aperçus de partage (WhatsApp, Facebook).
 *
 * Seules les pages de PUBLIC_PAGES sont proposées à Google. Toutes les autres pages disent « ne pas indexer »
 * (réglage par défaut du layout racine) et les pages privées sont aussi interdites dans robots.txt.
 */

/** Adresse officielle du site : livekarea.app redirige vers www. */
export const SITE_URL = 'https://www.livekarea.app'
export const SITE_NAME = 'Karea'
/** Autre nom, pour ne pas être confondu avec karea.app */
export const SITE_ALT_NAME = 'LiveKarea'

/** Image d'aperçu quand un lien est partagé (1200 × 630, moins de 100 Ko pour WhatsApp) */
export const SHARE_IMAGE = { url: '/og/karea-1200x630.jpg', width: 1200, height: 630, type: 'image/jpeg' } as const

/** Pages publiques proposées à Google (sitemap.xml) */
export const PUBLIC_PAGES: string[] = ['/', '/installer', '/legal', ...LEGAL_DOC_KEYS.map((key) => LEGAL_PATHS[key])]

/**
 * Pages privées interdites aux robots (robots.txt). Une page oubliée ici reste « à ne pas indexer »
 * grâce au réglage par défaut du layout racine.
 */
export const PRIVATE_PATHS: string[] = [
  '/api/',
  '/auth/',
  '/admin',
  '/account-blocked',
  '/login',
  '/register',
  '/onboarding',
  '/discover',
  '/random',
  '/messages',
  '/profile',
  '/settings',
  '/notifications',
  '/verification',
  '/recharge',
  '/retrait',
  '/credits',
  '/bonus',
  '/niveau',
  '/taches',
  '/notation',
  '/inviter',
  '/parametres-chat',
]

/** Titre d'une page secondaire : « Conditions d’utilisation – LiveKarea » */
export function secondaryPageTitle(title: string): string {
  return `${title} – ${SITE_ALT_NAME}`
}

/** Titre, description, adresse officielle et aperçu de partage d'une page publique. */
export function publicPageMetadata({
  title,
  description,
  path,
  locale,
  imageAlt = `${SITE_NAME} (${SITE_ALT_NAME})`,
}: {
  title: string
  description: string
  path: string
  locale: Locale
  imageAlt?: string
}): Metadata {
  const image = { ...SHARE_IMAGE, alt: imageAlt }
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    robots: { index: true, follow: true },
    openGraph: {
      type: 'website',
      url: path,
      siteName: SITE_NAME,
      title,
      description,
      locale: LOCALES[locale].ogLocale,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  }
}
