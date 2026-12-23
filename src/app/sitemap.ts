import type { MetadataRoute } from 'next'
import { LEGAL_DOC_KEYS, LEGAL_DOC_VERSIONS, LEGAL_PATHS, LEGAL_VERSION } from '@/content/legal/constants'
import { PUBLIC_PAGES, SITE_URL } from '@/lib/seo'

/** Date de la dernière version de chaque page légale (le sommaire /legal suit les conditions) */
const LEGAL_PAGE_VERSIONS = new Map<string, string>([
  ['/legal', LEGAL_VERSION],
  ...LEGAL_DOC_KEYS.map((key) => [LEGAL_PATHS[key], LEGAL_DOC_VERSIONS[key]] as [string, string]),
])

/** livekarea.app/sitemap.xml : la liste des pages publiques pour Google. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((path) => {
    const version = LEGAL_PAGE_VERSIONS.get(path)
    return {
      url: path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`,
      // Les pages légales portent la date de leur dernière version ; les autres n'en annoncent pas
      ...(version ? { lastModified: version } : {}),
    }
  })
}
