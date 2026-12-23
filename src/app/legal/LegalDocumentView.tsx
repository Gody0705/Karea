import Link from 'next/link'
import { FileText, HeartHandshake, LifeBuoy, Shield, type LucideIcon } from 'lucide-react'
import { getDirection, type Locale } from '@/lib/i18n/config'
import { LEGAL_CONTACT_EMAIL, LEGAL_DOC_KEYS, LEGAL_PATHS, LEGAL_PUBLISHER_NAME } from '@/content/legal/constants'
import type { LegalArticle, LegalBlock, LegalContent, LegalDocKey } from '@/content/legal/types'
import { BackButton } from './BackButton'

export const LEGAL_ICONS: Record<LegalDocKey, LucideIcon> = {
  terms: FileText,
  privacy: Shield,
  safety: LifeBuoy,
  charter: HeartHandshake,
}

/** Réglages cités dans la Charte des créatrices, lus dans la base (null = illisible : formule de repli). */
export interface CharterSettings {
  /** Parts des femmes en % : appels choisis, Hasard, cadeaux */
  callShare: number | null
  hasardShare: number | null
  giftShare: number | null
  /** Minimum de retrait en crédits (0 = aucun minimum) */
  withdrawalMinTokens: number | null
}

/** Part en pourcentage écrite dans la langue (« 40 % »), toujours en chiffres latins et d'un seul tenant. */
function sharePercent(locale: Locale, content: LegalContent, value: number | null): string {
  if (value === null) return content.ui.shareUnknown
  return ltr(new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2, numberingSystem: 'latn' }).format(value / 100))
}

/** Minimum de retrait écrit dans la langue (« 5 000 crédits »), « aucun » ou la formule de repli. */
function withdrawalMin(locale: Locale, content: LegalContent, tokens: number | null): string {
  if (tokens === null) return content.ui.withdrawalMinUnknown
  if (tokens <= 0) return content.ui.withdrawalMinNone
  const rule = new Intl.PluralRules(locale).select(tokens)
  const n = new Intl.NumberFormat(locale, { numberingSystem: 'latn' }).format(tokens)
  return (content.ui.credits[rule] ?? content.ui.credits.other).replace(/{{n}}/g, ltr(n))
}

/** Valeurs à remplacer dans la Charte : {{callShare}}, {{hasardShare}}, {{giftShare}}, {{withdrawalMin}} */
function charterValues(locale: Locale, content: LegalContent, settings: CharterSettings | undefined): Record<string, string> {
  return {
    callShare: sharePercent(locale, content, settings?.callShare ?? null),
    hasardShare: sharePercent(locale, content, settings?.hasardShare ?? null),
    giftShare: sharePercent(locale, content, settings?.giftShare ?? null),
    withdrawalMin: withdrawalMin(locale, content, settings?.withdrawalMinTokens ?? null),
  }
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
 * Remplace {{date}}, {{name}}, {{email}}, {{messageDays}}, {{supportWhatsapp}} et les valeurs de `extra` dans les textes.
 * Le numéro est isolé et ses espaces sont insécables : il reste d'un seul tenant, de gauche à droite.
 * Espaces insécables à l'intérieur des guillemets « » : un guillemet ne se retrouve jamais seul en début de ligne.
 */
export function fillLegal(
  text: string,
  content: LegalContent,
  days?: string,
  supportWhatsapp?: string | null,
  extra: Record<string, string> = {}
): string {
  let filled = isolateBrands(text)
    .replace(/« /g, '«\u00a0')
    .replace(/ »/g, '\u00a0»')
    .replace(/\{\{date\}\}/g, content.ui.date)
    .replace(/\{\{name\}\}/g, LEGAL_PUBLISHER_NAME)
    .replace(/\{\{email\}\}/g, LEGAL_CONTACT_EMAIL)
    .replace(/\{\{messageDays\}\}/g, days ?? content.ui.messageDaysUnknown)
    .replace(/\{\{supportWhatsapp\}\}/g, supportWhatsapp ? ltr(supportWhatsapp.replace(/ /g, '\u00a0')) : content.ui.supportWhatsappUnknown)
  for (const [key, value] of Object.entries(extra)) filled = filled.split(`{{${key}}}`).join(value)
  return filled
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

/** Articles d'une page (ou d'une partie des Conditions d'utilisation). */
function Articles({ articles, fill, heading: Heading }: { articles: LegalArticle[]; fill: (text: string) => string; heading: 'h2' | 'h3' }) {
  return (
    <div className="space-y-7">
      {articles.map((article) => (
        <section key={article.title} className="space-y-3">
          <Heading className="text-base font-bold text-amber-200">{isolateBrands(article.title)}</Heading>
          {article.blocks.map((block, i) => (
            <Block key={i} block={block} fill={fill} />
          ))}
        </section>
      ))}
    </div>
  )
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

/** Une des pages : conditions, confidentialité, sécurité ou Charte des créatrices. */
export function LegalDocumentView({
  locale,
  content,
  docKey,
  retentionDays,
  supportWhatsapp,
  charterSettings,
}: {
  locale: Locale
  content: LegalContent
  docKey: LegalDocKey
  /** Conservation des messages (app_config.message_retention_days), null si illisible */
  retentionDays: number | null
  /** Numéro WhatsApp du service client, déjà écrit lisiblement (app_config.support_whatsapp), null si absent */
  supportWhatsapp: string | null
  /** Charte : parts des femmes et minimum de retrait (app_config) */
  charterSettings?: CharterSettings
}) {
  const doc = content[docKey]
  const others = LEGAL_DOC_KEYS.filter((key) => key !== docKey)
  const days = messageDays(locale, content, retentionDays)
  // La Charte est aussi la première partie des Conditions d'utilisation : mêmes valeurs lues dans la base
  const extra = docKey === 'charter' || docKey === 'terms' ? charterValues(locale, content, charterSettings) : {}
  const fill = (text: string) => fillLegal(text, content, days, supportWhatsapp, extra)
  // Page qui a sa propre version (Charte) : sa date à elle
  const updated = doc.date ? content.ui.lastUpdated.replace(/\{\{date\}\}/g, doc.date) : content.ui.lastUpdated

  return (
    <LegalShell locale={locale} content={content} testId={`legal-${docKey}`}>
      <h1 className="mb-2 bg-gradient-to-r from-white via-rose-100 to-amber-200 bg-clip-text text-2xl font-extrabold tracking-tight text-transparent rtl:tracking-normal">
        {doc.title}
      </h1>
      <p className="mb-1 text-sm text-stone-400" data-testid="legal-updated">
        {fillLegal(updated, content)}
      </p>
      {content.ui.translationNote && <p className="mb-1 text-xs italic text-stone-500">{content.ui.translationNote}</p>}

      {doc.intro && <p className="mt-5 text-[15px] leading-relaxed text-stone-300">{fill(doc.intro)}</p>}

      {docKey === 'terms' ? (
        // Conditions d'utilisation : la Charte des créatrices en première partie (même texte que sa page à part),
        // puis les conditions générales
        <>
          <section id="charte" aria-labelledby="legal-part-charter" className="mt-8 scroll-mt-6" data-testid="legal-terms-part-charter">
            <h2 id="legal-part-charter" className="border-b border-stone-800 pb-2 text-lg font-extrabold text-stone-100">
              {content.ui.termsCharterPart}
            </h2>
            {content.charter.intro && <p className="mt-4 text-[15px] leading-relaxed text-stone-300">{fill(content.charter.intro)}</p>}
            <div className="mt-6">
              <Articles articles={content.charter.articles} fill={fill} heading="h3" />
            </div>
          </section>
          <section id="conditions-generales" aria-labelledby="legal-part-general" className="mt-10 scroll-mt-6" data-testid="legal-terms-part-general">
            <h2 id="legal-part-general" className="border-b border-stone-800 pb-2 text-lg font-extrabold text-stone-100">
              {content.ui.termsGeneralPart}
            </h2>
            <div className="mt-6">
              <Articles articles={doc.articles} fill={fill} heading="h3" />
            </div>
          </section>
        </>
      ) : (
        <div className="mt-6">
          <Articles articles={doc.articles} fill={fill} heading="h2" />
        </div>
      )}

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
