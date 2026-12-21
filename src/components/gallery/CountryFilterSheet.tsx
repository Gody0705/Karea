'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Check } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { MessageKey } from '@/lib/i18n/translate'
import { ALL_COUNTRY_CODES, PRIORITY_COUNTRY_CODES, countryName, searchableText } from '@/lib/utils/country'
import { CountryFlag } from './CountryFlag'

interface CountryFilterSheetProps {
  /** Pays choisi (code ISO), null = tous les pays */
  value: string | null
  onSelect: (code: string | null) => void
  onClose: () => void
  /** Galerie (par défaut) : choix « Tous », panneau au-dessus de la barre du bas.
   *  Inscription : pas de « Tous », panneau jusqu'en bas de l'écran, pays de la connexion en premier. */
  variant?: 'filter' | 'signup'
  /** Pays de la connexion (inscription), affiché avant tous les autres */
  detected?: string | null
}

interface CountryRow {
  code: string
  name: string
  search: string
  /** Nom sans espaces, pour « cote divoire » */
  compact: string
}

interface CountrySection {
  letter: string
  rows: CountryRow[]
}

// Galerie : le panneau s'arrête juste au-dessus de la barre du bas (qui reste visible)
const ABOVE_BOTTOM_NAV = 'bottom-[calc(4rem+1px+env(safe-area-inset-bottom))]'
// Inscription : pas de barre du bas
const SCREEN_BOTTOM = 'bottom-0'

/**
 * Panneau qui monte du bas : recherche, « Tous » (galerie) ou le pays de la connexion (inscription)
 * et les pays principaux en premier, puis tous les pays de A à Z, avec les lettres sur le côté pour sauter vite.
 */
export function CountryFilterSheet({ value, onSelect, onClose, variant = 'filter', detected = null }: CountryFilterSheetProps) {
  const { t, locale, dir } = useI18n()
  const isSignup = variant === 'signup'
  const bottom = isSignup ? SCREEN_BOTTOM : ABOVE_BOTTOM_NAV
  // Textes : les pages d'inscription ne chargent pas ceux de la galerie
  const text = isSignup
    ? { search: t('register.countrySearch'), noResult: t('register.countryNoResult'), close: t('register.countryClose') }
    : { search: t('gallery.countrySearch'), noResult: t('gallery.countryNoResult'), close: t('gallery.close') }
  const [query, setQuery] = useState('')
  const [activeLetter, setActiveLetter] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef<HTMLDivElement>(null)
  const sectionRefs = useRef(new Map<string, HTMLElement>())
  const dragging = useRef(false)

  const { priority, all, sections, detectedRow } = useMemo(() => {
    const translate = (key: string) => t(key as MessageKey)
    const rows: CountryRow[] = ALL_COUNTRY_CODES.map((code) => {
      const name = countryName(code, locale, translate)
      return { code, name, search: searchableText(`${name} ${code}`), compact: searchableText(name).replace(/ /g, '') }
    })
    const byCode = new Map(rows.map((row) => [row.code, row]))
    let collator: Intl.Collator
    try {
      collator = new Intl.Collator([locale, 'fr'], { sensitivity: 'base' })
    } catch {
      collator = new Intl.Collator('fr', { sensitivity: 'base' })
    }
    const sorted = [...rows].sort((a, b) => collator.compare(a.name, b.name))
    const grouped = new Map<string, CountryRow[]>()
    for (const row of sorted) {
      const letter = searchableText(row.name).charAt(0).toUpperCase() || '#'
      grouped.set(letter, [...(grouped.get(letter) ?? []), row])
    }
    return {
      priority: PRIORITY_COUNTRY_CODES.filter((code) => code !== detected)
        .map((code) => byCode.get(code))
        .filter((row): row is CountryRow => !!row),
      all: sorted,
      sections: [...grouped].map(([letter, list]): CountrySection => ({ letter, rows: list })),
      detectedRow: detected ? (byCode.get(detected) ?? null) : null,
    }
  }, [locale, t, detected])

  // Recherche sans accents ni apostrophes, avec ou sans espaces (« cote divoire » → Côte d’Ivoire)
  const search = searchableText(query)
  const compactSearch = search.replace(/ /g, '')
  const results = search ? all.filter((row) => row.search.includes(search) || row.compact.includes(compactSearch)) : null

  // Fenêtre ouverte : page figée derrière, touche Échap pour fermer
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const choose = (code: string | null) => {
    onSelect(code)
    onClose()
  }

  // Lettres sur le côté : sauter à la section (appui ou glissement du doigt)
  const jumpTo = (letter: string) => {
    const list = listRef.current
    const section = sectionRefs.current.get(letter)
    if (!list || !section) return
    list.scrollTop = section.offsetTop
    setActiveLetter(letter)
  }
  const jumpFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = indexRef.current?.getBoundingClientRect()
    if (!box || sections.length === 0) return
    const position = Math.floor(((event.clientY - box.top) / box.height) * sections.length)
    jumpTo(sections[Math.min(sections.length - 1, Math.max(0, position))].letter)
  }
  const onListScroll = () => {
    const list = listRef.current
    if (!list) return
    let current: string | null = null
    for (const { letter } of sections) {
      const section = sectionRefs.current.get(letter)
      if (section && section.offsetTop <= list.scrollTop + 1) current = letter
      else if (section) break
    }
    setActiveLetter(current)
  }

  const chip = (code: string | null, label: string) => {
    const selected = value === code
    return (
      <button
        key={code ?? 'all'}
        type="button"
        onClick={() => choose(code)}
        aria-pressed={selected}
        className={`flex h-11 items-center gap-2 rounded-lg px-3 text-[15px] cursor-pointer touch-manipulation ${
          selected
            ? 'bg-[var(--app-surface-subtle)] font-semibold text-[var(--app-text-primary)]'
            : 'text-[var(--app-text-primary)] hover:bg-[var(--app-surface-subtle)]'
        }`}
        data-testid={`country-option-${code ?? 'all'}`}
      >
        {code && <CountryFlag code={code} round className="h-5 w-5" />}
        {label}
      </button>
    )
  }

  const row = (country: CountryRow) => {
    const selected = value === country.code
    return (
      <button
        key={country.code}
        type="button"
        onClick={() => choose(country.code)}
        aria-pressed={selected}
        className={`flex h-14 w-full items-center gap-4 text-start text-base cursor-pointer touch-manipulation ${
          selected ? 'font-semibold text-[var(--app-text-primary)]' : 'text-[var(--app-text-primary)]'
        }`}
        data-testid={`country-option-${country.code}`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--app-surface-subtle)]">
          <CountryFlag code={country.code} round className="h-8 w-8" />
        </span>
        <span className="min-w-0 flex-1 truncate">{country.name}</span>
        {selected && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-[#FE2B72]" />}
      </button>
    )
  }

  return (
    <div lang={locale} dir={dir} data-testid="country-sheet">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`karea-fade-in fixed inset-x-0 top-0 z-50 bg-black/45 ${bottom}`}
        data-testid="country-sheet-backdrop"
      />

      <div className={`pointer-events-none fixed inset-x-0 z-50 flex justify-center ${bottom}`}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={isSignup ? t('register.countryLabel') : t('gallery.countryTitle')}
          tabIndex={-1}
          className={`karea-sheet-up pointer-events-auto flex ${isSignup ? 'h-[min(85dvh,680px)] pb-[env(safe-area-inset-bottom)]' : 'h-[min(68dvh,620px)]'} w-full max-w-md flex-col rounded-t-2xl bg-[var(--app-surface)] text-[var(--app-text-primary)] shadow-[0_-8px_30px_rgba(0,0,0,0.12)] outline-none`}
        >
          <div className="shrink-0 px-4 pb-2 pt-4">
            <label className="block">
              <span className="sr-only">{text.search}</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={text.search}
                autoComplete="off"
                enterKeyHint="search"
                className="h-11 w-full rounded-xl border-0 bg-[var(--app-surface-subtle)] px-4 text-base text-[var(--app-text-primary)] placeholder:text-[var(--app-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--app-border)]"
                data-testid="country-search"
              />
            </label>
            <button type="button" onClick={onClose} className="sr-only" data-testid="country-sheet-close">
              {text.close}
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            <div
              ref={listRef}
              onScroll={onListScroll}
              className={`relative h-full overflow-y-auto overscroll-contain pb-4 ps-4 ${results ? 'pe-4' : 'pe-8'}`}
              data-testid="country-list"
            >
              {results ? (
                results.length > 0 ? (
                  results.map(row)
                ) : (
                  <p className="py-10 text-center text-base text-[var(--app-text-muted)]" data-testid="country-no-result">
                    {text.noResult}
                  </p>
                )
              ) : (
                <>
                  {detectedRow && (
                    <div className="pt-1" data-testid="country-detected">
                      <h3 className="pb-1 pt-2 text-sm text-[var(--app-text-muted)]">{t('register.countryDetected')}</h3>
                      {row(detectedRow)}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-x-1 gap-y-2 py-2">
                    {!isSignup && chip(null, t('gallery.allCountries'))}
                    {priority.map((country) => chip(country.code, country.name))}
                  </div>
                  <div aria-hidden="true" className="mt-3 h-px bg-[var(--app-border)]" />
                  {sections.map(({ letter, rows }) => (
                    <section
                      key={letter}
                      ref={(node) => {
                        if (node) sectionRefs.current.set(letter, node)
                        else sectionRefs.current.delete(letter)
                      }}
                      data-testid={`country-section-${letter}`}
                    >
                      <h3 className="pb-1 pt-4 text-sm text-[var(--app-text-muted)]">{letter}</h3>
                      {rows.map(row)}
                    </section>
                  ))}
                </>
              )}
            </div>

            {/* Lettres sur le côté : appuyer ou glisser le doigt pour sauter */}
            {!results && (
              <div
                ref={indexRef}
                onPointerDown={(event) => {
                  dragging.current = true
                  event.currentTarget.setPointerCapture(event.pointerId)
                  jumpFromPointer(event)
                }}
                onPointerMove={(event) => {
                  if (dragging.current) jumpFromPointer(event)
                }}
                onPointerUp={() => {
                  dragging.current = false
                }}
                onPointerCancel={() => {
                  dragging.current = false
                }}
                className="absolute inset-y-1 end-1 flex w-6 touch-none select-none flex-col items-center justify-between"
                data-testid="country-index"
              >
                {sections.map(({ letter }) => (
                  <button
                    key={letter}
                    type="button"
                    tabIndex={-1}
                    onClick={() => jumpTo(letter)}
                    aria-label={letter}
                    className={`flex h-4 min-w-4 items-center justify-center rounded px-0.5 text-[11px] leading-none cursor-pointer ${
                      activeLetter === letter
                        ? 'bg-[var(--app-text-primary)] font-semibold text-[var(--app-surface)]'
                        : 'text-[var(--app-text-muted)]'
                    }`}
                    data-testid={`country-index-${letter}`}
                  >
                    {letter}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
