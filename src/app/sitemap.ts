import type { MetadataRoute } from 'next'
import { LEGAL_PATHS, LEGAL_VERSION } from '@/content/legal/constants'
import { PUBLIC_PAGES, SITE_URL } from '@/lib/seo'

const LEGAL_PAGES = new Set<string>(['/legal', ...Object.values(LEGAL_PATHS)])

/** livekarea.app/sitemap.xml : la liste des pages publiques pour Google. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((path) => ({
    url: path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`,
    // Les pages légales portent la date de leur dernière version ; les autres n'en annoncent pas
    ...(LEGAL_PAGES.has(path) ? { lastModified: LEGAL_VERSION } : {}),
  }))
}
