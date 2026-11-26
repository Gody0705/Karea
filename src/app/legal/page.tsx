import type { Metadata } from 'next'
import { FileText, Shield } from 'lucide-react'
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENT_TITLE,
  LEGAL_LAST_UPDATED,
  LEGAL_PARTS,
  LEGAL_PUBLISHER,
  type LegalBlock,
} from '@/content/legal'
import { BackButton } from './BackButton'

export const metadata: Metadata = {
  title: 'Conditions d’utilisation et confidentialité — Karea',
  description: 'Conditions générales d’utilisation et Politique de confidentialité de Karea.',
}

function renderBlock(block: LegalBlock, key: number) {
  switch (block.type) {
    case 'p':
      return (
        <p key={key} className="text-[13px] leading-relaxed text-stone-300">
          {block.text}
        </p>
      )
    case 'list':
      return (
        <ul key={key} className="list-disc pl-5 space-y-1.5 text-[13px] leading-relaxed text-stone-300">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )
    case 'table':
      return (
        <div key={key} className="overflow-x-auto rounded-2xl border border-stone-800">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-stone-900/80 text-stone-200">
              <tr>
                {block.headers.map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800">
              {block.rows.map(([name, role]) => (
                <tr key={name}>
                  <td className="px-3 py-2 font-medium text-stone-200 align-top">{name}</td>
                  <td className="px-3 py-2 text-stone-400">{role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

export default function LegalPage() {
  return (
    <main className="min-h-screen bg-[#0D0B0B] text-stone-100 p-6 max-w-2xl mx-auto relative">
      <header className="flex items-center justify-between mb-6">
        <BackButton />
        <a
          href={`mailto:${LEGAL_CONTACT_EMAIL}`}
          className="text-[11px] text-amber-400/90 hover:text-amber-300 font-medium"
        >
          {LEGAL_CONTACT_EMAIL}
        </a>
      </header>

      <h1 className="text-2xl font-extrabold tracking-tight mb-2 bg-gradient-to-r from-white via-rose-100 to-amber-200 bg-clip-text text-transparent">
        {LEGAL_DOCUMENT_TITLE}
      </h1>
      <p className="text-xs text-stone-400 mb-1">Dernière mise à jour : {LEGAL_LAST_UPDATED}</p>
      <p className="text-xs text-stone-500 mb-6 leading-relaxed">{LEGAL_PUBLISHER}</p>

      {/* Sommaire */}
      <nav className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-8">
        {LEGAL_PARTS.map((part, index) => {
          const Icon = index === 0 ? FileText : Shield
          return (
            <a
              key={part.id}
              href={`#${part.id}`}
              className="flex items-center gap-3 p-3 rounded-2xl bg-stone-900/70 border border-stone-800/80 hover:border-[#E05A47]/50 transition-colors"
            >
              <span className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-[#E05A47]" />
              </span>
              <span className="text-xs font-semibold text-stone-200">{part.title}</span>
            </a>
          )
        })}
      </nav>

      {LEGAL_PARTS.map((part) => (
        <section key={part.id} id={part.id} className="scroll-mt-6 mb-10">
          <h2 className="text-lg font-bold text-white mb-3 pb-2 border-b border-stone-800">{part.title}</h2>
          {part.intro && <p className="text-[13px] leading-relaxed text-stone-300 mb-5">{part.intro}</p>}

          <div className="space-y-6">
            {part.articles.map((article) => (
              <article key={article.title} className="space-y-2.5">
                <h3 className="text-sm font-semibold text-amber-200">{article.title}</h3>
                {article.blocks.map((block, i) => renderBlock(block, i))}
              </article>
            ))}
          </div>
        </section>
      ))}

      <footer className="pt-4 pb-8 border-t border-stone-800 text-[11px] text-stone-500 text-center">
        © ygogroup LLC — Karea. Questions : {LEGAL_CONTACT_EMAIL}
      </footer>
    </main>
  )
}
