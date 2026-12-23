import Link from 'next/link'
import { FileText, LifeBuoy, Shield, type LucideIcon } from 'lucide-react'
import { getDirection, type Locale } from '@/lib/i18n/config'
import { LEGAL_CONTACT_EMAIL, LEGAL_DOC_KEYS, LEGAL_PATHS, LEGAL_PUBLISHER_NAME } from '@/content/legal/constants'
import type { LegalBlock, LegalContent, LegalDocKey } from '@/content/legal/types'
import { BackButton } from './BackButton'

export const LEGAL_ICONS: Record<LegalDocKey, LucideIcon> = {
  terms: FileText,
  privacy: Shield,
  safety: LifeBuoy,
}

/** Durée de conservation des messages écrite dans la langue (« 7 jours »), ou la formule de repli. */
function messageDays(locale: Locale, content: LegalContent, days: number | null): string {
  if (days === null) return content.ui.messageDaysUnknown
  const rule = new Intl.PluralRules(locale).select(days)
  return (content.ui.days[rule] ?? content.ui.days.other).replace(/\{\{n\}\}/g, String(days))
}

/** Texte isolé (U+2066 … U+2069) : toujours écrit de gauche à droite, même dans une phrase en arabe. */
const ltr = (text: string) => `\u2066${text}\u2069`

/** « Face++ » isolé : sans cela, en arabe, les « ++ » passent devant (« ++Face »). */
export const isolateBrands = (text: string) => text.replace(/Face\+\+/g, ltr('Face++'))

/**
 * Remplace {{date}}, {{name}}, {{email}}, {{messageDays}} et {{supportWhatsapp}} dans les textes.
 * Le numéro est isolé et ses espaces sont insécables : il reste d'un seul tenant, de gauche à droite.
 * Espaces insécables à l'intérieur des guillemets « » : un guillemet ne se retrouve jamais seul en début de ligne.
 */
export function fillLegal(text: string, content: LegalContent, days?: string, supportWhatsapp?: string | null): string {
  return isolateBrands(text)
    .replace(/« /g, '«\u00a0')
    .replace(/ »/g, '\u00a0»')
    .replace(/\{\{date\}\}/g, content.ui.date)
    .replace(/\{\{name\}\}/g, LEGAL_PUBLISHER_NAME)
    .replace(/\{\{email\}\}/g, LEGAL_CONTACT_EMAIL)
    .replace(/\{\{messageDays\}\}/g, days ?? content.ui.messageDaysUnknown)
    .replace(/\{\{supportWhatsapp\}\}/g, supportWhatsapp ? ltr(supportWhatsapp.replace(/ /g, '\u00a0')) : content.ui.supportWhatsappUnknown)
}

function Block({ block, fill }: { block: LegalBlock; fill: (text: string) => string }) {
  switch (block.type) {
    case 'p':
      return <p className="text-[15px] leading-relaxed text-stone-300">{fill(block.text)}</p>
    case 'list':
      return (
        <ul className="list-disc space-y-2 ps-5 text-[15px] leading-relaxed text-stone-300">
          {block.items.map((item, i) => (
            <li key={i}>{fill(item)}</li>
          ))}
        </ul>
      )
    case 'table':
      return (
        <div className="overflow-x-auto rounded-2xl border border-stone-800">
          <table className="w-full text-start text-sm">
            <thead className="bg-stone-900/80 text-stone-200">
              <tr>
                {block.headers.map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800">
              {block.rows.map(([name, role]) => (
                <tr key={name}>
                  <td className="px-3 py-2 align-top font-medium text-stone-200">{isolateBrands(name)}</td>
                  <td className="px-3 py-2 text-stone-400">{fill(role)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

/** Cadre commun des pages légales : retour, contact, éditeur, pied de page. */
export function LegalShell({
  locale,
  content,
  testId,
  children,
}: {
  locale: Locale
  content: LegalContent
  testId: string
  children: React.ReactNode
}) {
  return (
    <main
      lang={locale}
      dir={getDirection(locale)}
      className="relative mx-auto min-h-dvh w-full max-w-2xl bg-[#0D0B0B] px-5 pb-10 pt-6 text-stone-100"
      data-testid={testId}
    >
      <header className="mb-6 flex items-center justify-between gap-3">
        <BackButton label={content.ui.back} />
        <a
          href={`mailto:${LEGAL_CONTACT_EMAIL}`}
          dir="ltr"
          className="inline-flex min-h-11 items-center text-xs font-medium text-amber-400/90 hover:text-amber-300"
        >
          {LEGAL_CONTACT_EMAIL}
        </a>
      </header>

      {children}

      <footer className="mt-10 border-t border-stone-800 pt-4 text-center text-xs leading-relaxed text-stone-500">
        <p>{fillLegal(content.ui.publisher, content)}</p>
        <p className="mt-1">© {LEGAL_PUBLISHER_NAME} — Karea</p>
      </footer>
    </main>
  )
}

/** Une des trois pages : conditions, confidentialité ou sécurité. */
export function LegalDocumentView({
  locale,
  content,
  docKey,
  retentionDays,
  supportWhatsapp,
}: {
  locale: Locale
  content: LegalContent
  docKey: LegalDocKey
  /** Conservation des messages (app_config.message_retention_days), null si illisible */
  retentionDays: number | null
  /** Numéro WhatsApp du service client, déjà écrit lisiblement (app_config.support_whatsapp), null si absent */
  supportWhatsapp: string | null
}) {
  const doc = content[docKey]
  const others = LEGAL_DOC_KEYS.filter((key) => key !== docKey)
  const days = messageDays(locale, content, retentionDays)
  const fill = (text: string) => fillLegal(text, content, days, supportWhatsapp)

  return (
    <LegalShell locale={locale} content={content} testId={`legal-${docKey}`}>
      <h1 className="mb-2 bg-gradient-to-r from-white via-rose-100 to-amber-200 bg-clip-text text-2xl font-extrabold tracking-tight text-transparent rtl:tracking-normal">
        {doc.title}
      </h1>
      <p className="mb-1 text-sm text-stone-400" data-testid="legal-updated">
        {fillLegal(content.ui.lastUpdated, content)}
      </p>
      {content.ui.translationNote && <p className="mb-1 text-xs italic text-stone-500">{content.ui.translationNote}</p>}

      {doc.intro && <p className="mt-5 text-[15px] leading-relaxed text-stone-300">{fill(doc.intro)}</p>}

      <div className="mt-6 space-y-7">
        {doc.articles.map((article) => (
          <section key={article.title} className="space-y-3">
            <h2 className="text-base font-bold text-amber-200">{isolateBrands(article.title)}</h2>
            {article.blocks.map((block, i) => (
              <Block key={i} block={block} fill={fill} />
            ))}
          </section>
        ))}
      </div>

      <nav aria-label={content.ui.otherPages} className="mt-10">
        <h2 className="mb-3 text-sm font-semibold text-stone-400">{content.ui.otherPages}</h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {others.map((key) => {
            const Icon = LEGAL_ICONS[key]
            return (
              <Link
                key={key}
                href={LEGAL_PATHS[key]}
                className="flex min-h-14 items-center gap-3 rounded-2xl border border-stone-800/80 bg-stone-900/70 p-3 transition-colors hover:border-[#E05A47]/50"
                data-testid={`legal-link-${key}`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10">
                  <Icon aria-hidden="true" className="h-4 w-4 text-[#E05A47]" />
                </span>
                <span className="text-sm font-semibold text-stone-200">{content[key].title}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </LegalShell>
  )
}
