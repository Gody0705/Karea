import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { getLocale } from '@/lib/i18n/server'
import { loadLegalContent } from '@/content/legal/load'
import { LEGAL_DOC_KEYS, LEGAL_PATHS } from '@/content/legal/constants'
import { LEGAL_ICONS, LegalShell, fillLegal } from './LegalDocumentView'
import { OldAnchorRedirect } from './OldAnchorRedirect'
import { publicPageMetadata, secondaryPageTitle } from '@/lib/seo'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const content = await loadLegalContent(locale)
  return publicPageMetadata({
    title: secondaryPageTitle(content.ui.hubTitle),
    description: LEGAL_DOC_KEYS.map((key) => content[key].title).join(' · '),
    path: '/legal',
    locale,
  })
}

/** Sommaire des trois pages légales (et redirection des anciens liens /legal#…). */
export default async function LegalIndexPage() {
  const locale = await getLocale()
  const content = await loadLegalContent(locale)

  return (
    <LegalShell locale={locale} content={content} testId="legal-index">
      <OldAnchorRedirect />
      <h1 className="mb-2 bg-gradient-to-r from-white via-rose-100 to-amber-200 bg-clip-text text-2xl font-extrabold tracking-tight text-transparent rtl:tracking-normal">
        {content.ui.hubTitle}
      </h1>
      <p className="mb-6 text-sm text-stone-400">{fillLegal(content.ui.lastUpdated, content)}</p>

      <ul className="space-y-3">
        {LEGAL_DOC_KEYS.map((key) => {
          const Icon = LEGAL_ICONS[key]
          return (
            <li key={key}>
              <Link
                href={LEGAL_PATHS[key]}
                className="flex items-center gap-4 rounded-2xl border border-stone-800/80 bg-stone-900/70 p-4 transition-colors hover:border-[#E05A47]/50"
                data-testid={`legal-index-${key}`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10">
                  <Icon aria-hidden="true" className="h-5 w-5 text-[#E05A47]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold text-stone-100">{content[key].title}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-stone-400">{content[key].summary}</span>
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-stone-500 rtl:rotate-180" />
              </Link>
            </li>
          )
        })}
      </ul>
    </LegalShell>
  )
}
