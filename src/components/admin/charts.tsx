'use client'

import React, { useState } from 'react'
import { CARD } from './ui'
import { countryName, formatNumber } from '@/lib/admin/format'

// Une seule série par graphique : la couleur de la marque (validée sur la surface sombre),
// pas de légende (le titre nomme la série), texte en encres neutres.
const SERIES_COLOR = '#FE2B72'
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const fullDayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Graduation « propre » de l'axe vertical (1, 2, 5 × 10^n). */
function niceMax(value: number): number {
  if (value <= 4) return 4
  // Ordre de grandeur d'un quart de l'axe : 100 donne une échelle de 100 (et non 400)
  const magnitude = 10 ** Math.floor(Math.log10(value / 4))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * magnitude * 4 >= value) ?? 10
  return step * magnitude * 4
}

export interface DailyPoint {
  day: string
  value: number
}

/** Colonnes quotidiennes (7 ou 30 jours), info-bulle au survol / toucher, tableau des données. */
export function DailyColumnChart({
  title,
  total,
  points,
  periodLabel = '30 derniers jours',
  testId,
}: {
  title: string
  total: string
  points: DailyPoint[]
  periodLabel?: string
  testId?: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)))
  const ticks = [max, max / 2, 0]
  const activePoint = active !== null ? points[active] : null
  const middle = points.length > 2 ? points[Math.floor((points.length - 1) / 2)] : null

  return (
    <div className={`${CARD} p-4 sm:p-5`} data-testid={testId}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">{title}</h3>
          <p className="text-[11px] text-white/45">{periodLabel} · {total}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="text-[11px] font-semibold text-white/50 underline-offset-2 hover:text-white hover:underline cursor-pointer"
        >
          {showTable ? 'Voir le graphique' : 'Voir les données'}
        </button>
      </div>

      {showTable ? (
        <div className="max-h-64 overflow-y-auto rounded-xl border border-white/[0.06]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[#120E1D] text-white/50">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">Jour</th>
                <th className="px-3 py-2 text-end font-semibold">{title}</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.day} className="border-t border-white/[0.04]">
                  <td className="px-3 py-1.5 text-white/70">{dayFormat.format(new Date(p.day))}</td>
                  <td className="px-3 py-1.5 text-end font-semibold tabular-nums">{formatNumber(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative flex gap-2">
          {/* Axe vertical */}
          <div className="flex h-40 flex-col justify-between pb-0 text-end text-[10px] tabular-nums text-white/35">
            {ticks.map((tick) => (
              <span key={tick} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
                {formatNumber(tick)}
              </span>
            ))}
          </div>

          <div className="relative min-w-0 flex-1">
            {/* Grille discrète */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-40">
              {ticks.map((tick, i) => (
                <div key={tick} className="absolute inset-x-0 h-px bg-white/[0.07]" style={{ top: `${(i / (ticks.length - 1)) * 100}%` }} />
              ))}
            </div>

            {/* Colonnes : zone de survol = toute la hauteur de la colonne */}
            <div className="relative flex h-40 items-end" onMouseLeave={() => setActive(null)}>
              {points.map((p, i) => {
                const height = max > 0 ? (p.value / max) * 100 : 0
                return (
                  <button
                    key={p.day}
                    type="button"
                    className="group flex h-full min-w-0 flex-1 items-end justify-center px-px focus:outline-none cursor-default"
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onClick={() => setActive(i)}
                    aria-label={`${fullDayFormat.format(new Date(p.day))} : ${formatNumber(p.value)}`}
                  >
                    <span
                      className={`block w-full max-w-[24px] rounded-t-[4px] transition-opacity ${active === null || active === i ? 'opacity-100' : 'opacity-45'}`}
                      style={{ height: p.value > 0 ? `max(${height}%, 2px)` : 0, backgroundColor: SERIES_COLOR }}
                    />
                  </button>
                )
              })}
            </div>

            {/* Repères de dates */}
            <div className="mt-1.5 flex justify-between text-[10px] text-white/40">
              <span>{points[0] ? dayFormat.format(new Date(points[0].day)) : ''}</span>
              <span>{middle ? dayFormat.format(new Date(middle.day)) : ''}</span>
              <span>Aujourd’hui</span>
            </div>

            {activePoint && active !== null && (
              <div
                className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-white/10 bg-[#171225] px-2.5 py-1.5 text-[11px] shadow-xl"
                style={{ left: `${Math.min(88, Math.max(12, ((active + 0.5) / points.length) * 100))}%` }}
                role="status"
              >
                <p className="whitespace-nowrap text-white/55">{fullDayFormat.format(new Date(activePoint.day))}</p>
                <p className="font-bold tabular-nums text-white">{formatNumber(activePoint.value)}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Répartition par pays : barres horizontales, valeur au bout de la barre. */
export function CountryBars({ rows }: { rows: { country: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  const total = rows.reduce((sum, r) => sum + r.count, 0)
  return (
    <div className={`${CARD} p-4 sm:p-5`}>
      <h3 className="text-sm font-bold">Répartition par pays</h3>
      <p className="mb-4 text-[11px] text-white/45">12 premiers pays · nombre de profils</p>
      {rows.length === 0 ? (
        <p className="text-xs text-white/40">Aucune donnée.</p>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((r) => (
            <li key={r.country} className="grid grid-cols-[minmax(0,7.5rem)_1fr] items-center gap-3 text-xs" title={`${countryName(r.country)} : ${r.count}`}>
              <span className="truncate text-white/70">{countryName(r.country)}</span>
              <span className="flex items-center gap-2">
                <span className="h-3 rounded-e-[4px]" style={{ width: `${Math.max(2, (r.count / max) * 100)}%`, maxWidth: 'calc(100% - 3.5rem)', backgroundColor: SERIES_COLOR }} />
                <span className="shrink-0 font-semibold tabular-nums text-white/80">
                  {formatNumber(r.count)}
                  <span className="ms-1 font-normal text-white/35">{total > 0 ? `${Math.round((r.count / total) * 100)} %` : ''}</span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
