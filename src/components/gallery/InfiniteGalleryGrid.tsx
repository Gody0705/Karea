'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PublicProfile } from '@/lib/profile/publicProfile'
import { useOnlineIds } from '@/contexts/PresenceContext'
import { FEED_COLUMNS, FEED_LOOP_MIN, buildRounds, displayEntries, extendRounds, groupByPresence } from '@/lib/galleryFeed'

/** Espace entre les cartes (classe gap-1) et proportion des cartes (aspect-[5/7] de GalleryProfileCard) */
const GAP_PX = 4
const CARD_RATIO = 7 / 5
/** Rangées gardées au-dessus et en dessous de l'écran */
const OVERSCAN_ROWS = 3
/** Un nouveau tour est préparé quand il reste moins de rangées que ça */
const AHEAD_ROWS = 12
/** Tout en haut de la page : l'ordre suit la présence en direct */
const TOP_ZONE_PX = 80
/** Rangées affichées avant la première mesure de l'écran */
const INITIAL_ROWS = 8

interface InfiniteGalleryGridProps {
  /** Profils de la Galerie dans leur ordre (tri de présence), filtres déjà appliqués */
  profiles: PublicProfile[]
  renderCard: (profile: PublicProfile) => React.ReactNode
}

interface ViewState {
  first: number
  last: number
  atTop: boolean
}

/**
 * Galerie sans fin (2 colonnes) : tours successifs des mêmes profils (src/lib/galleryFeed.ts).
 * Seules les rangées visibles (et quelques-unes autour) sont dans la page : le téléphone ne garde qu'une trentaine de
 * cartes et ne charge que leurs photos, même après un long défilement. Le reste est remplacé par de l'espace vide de
 * la même hauteur (cartes de taille fixe), donc aucun saut pendant le défilement.
 * Tout en haut, l'ordre suit la présence en direct ; dès qu'on défile, les tours ne bougent plus sous le doigt.
 * Un changement de pays ou d'onglet recrée la grille (clé donnée par la page) et repart en haut.
 */
export function InfiniteGalleryGrid({ profiles, renderCard }: InfiniteGalleryGridProps) {
  const onlineIds = useOnlineIds()
  const containerRef = useRef<HTMLDivElement>(null)
  // Graine du mélange, tirée à la première mesure (jamais pendant le rendu) : nouvelle à chaque Galerie
  const [seed, setSeed] = useState<number | null>(null)
  const [roundCount, setRoundCount] = useState(1)
  // Tours figés dès qu'on quitte le haut de la page (null = ordre en direct)
  const [frozen, setFrozen] = useState<string[][] | null>(null)
  const [view, setView] = useState<ViewState>({ first: 0, last: INITIAL_ROWS - 1, atTop: true })
  const [width, setWidth] = useState(0)

  // Clés texte : mêmes profils et mêmes groupes = mêmes tours (pas de recalcul à chaque rendu de la page)
  const firstKey = profiles.map((p) => p.id).join(',')
  const groupsKey = groupByPresence(profiles, onlineIds)
    .map((group) => group.join(','))
    .join('|')
  const first = useMemo(() => (firstKey ? firstKey.split(',') : []), [firstKey])
  const groups = useMemo(() => groupsKey.split('|').map((group) => (group ? group.split(',') : [])), [groupsKey])
  const liveRounds = useMemo(() => buildRounds(first, groups, roundCount, seed ?? 0), [first, groups, roundCount, seed])
  const rounds = frozen ?? liveRounds

  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles])
  const allowedKey = [...profileById.keys()].sort().join(',')
  const allowed = useMemo(() => new Set(allowedKey ? allowedKey.split(',') : []), [allowedKey])
  const entries = useMemo(() => displayEntries(rounds, allowed), [rounds, allowed])

  // Valeurs à jour pour les écouteurs de défilement
  const latest = useRef({ liveRounds, frozen, groups, seed, entryCount: entries.length, rawCount: 0, profileCount: first.length })
  useEffect(() => {
    latest.current = {
      liveRounds,
      frozen,
      groups,
      seed,
      entryCount: entries.length,
      rawCount: rounds.reduce((sum, round) => sum + round.length, 0),
      profileCount: first.length,
    }
  }, [liveRounds, frozen, groups, seed, entries.length, rounds, first.length])

  const measure = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const w = el.clientWidth
    if (w <= 0) return
    const pitch = ((w - GAP_PX) / FEED_COLUMNS) * CARD_RATIO + GAP_PX
    const offset = -el.getBoundingClientRect().top
    const firstRow = Math.max(0, Math.floor(offset / pitch) - OVERSCAN_ROWS)
    const lastRow = Math.max(firstRow, Math.ceil((offset + window.innerHeight) / pitch) + OVERSCAN_ROWS)
    const atTop = window.scrollY < TOP_ZONE_PX
    setWidth((prev) => (prev === w ? prev : w))
    setView((prev) => (prev.first === firstRow && prev.last === lastRow && prev.atTop === atTop ? prev : { first: firstRow, last: lastRow, atTop }))

    const now = latest.current
    const seedNow = now.seed ?? Math.floor(Math.random() * 0x7fffffff)
    if (now.seed === null) setSeed(seedNow)

    // Figer l'ordre dès qu'on défile ; le rendre au direct de retour tout en haut
    if (!atTop && now.frozen === null) {
      setFrozen(now.liveRounds)
    } else if (atTop && now.frozen !== null) {
      setRoundCount(now.frozen.length)
      setFrozen(null)
    }

    // Bientôt au bout : des tours de plus (mêmes profils, groupes de présence d'aujourd'hui). Cible fixe : plusieurs
    // mesures avant le rendu suivant n'ajoutent pas de tours en trop.
    const needed = (lastRow + 1 + AHEAD_ROWS) * FEED_COLUMNS
    if (now.entryCount < needed && now.profileCount >= FEED_LOOP_MIN) {
      if (!atTop && now.frozen !== null) {
        const target = needed + Math.max(0, now.rawCount - now.entryCount)
        setFrozen((prev) => (prev ? extendRounds(prev, now.groups, target, seedNow) : prev))
      } else {
        const target = Math.ceil(needed / now.profileCount) + 1
        setRoundCount((count) => Math.max(count, target))
      }
    }
  }, [])

  // Défilement, taille de l'écran et de la grille : mesures groupées à chaque image
  useEffect(() => {
    let frame = 0
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }
    // Nouvelle grille (autre pays ou onglet) : retour en haut si on était plus bas
    if (containerRef.current && containerRef.current.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 })
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    if (observer && containerRef.current) observer.observe(containerRef.current)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
    }
  }, [measure])

  // Liste raccourcie ou allongée (profil retiré, nouveau tour) : nouvelle mesure à l'image suivante
  useEffect(() => {
    const frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [measure, entries.length])

  const totalRows = Math.ceil(entries.length / FEED_COLUMNS)
  const lastRow = Math.min(view.last, totalRows - 1)
  const firstRow = Math.min(view.first, Math.max(0, lastRow))
  const pitch = width > 0 ? ((width - GAP_PX) / FEED_COLUMNS) * CARD_RATIO + GAP_PX : 0
  const visible = entries.slice(firstRow * FEED_COLUMNS, (lastRow + 1) * FEED_COLUMNS)

  return (
    <div
      ref={containerRef}
      style={{ paddingTop: firstRow * pitch, paddingBottom: Math.max(0, totalRows - lastRow - 1) * pitch }}
      data-testid="gallery-feed"
      data-rows={totalRows}
      data-rounds={rounds.length}
    >
      <div className="grid grid-cols-2 gap-1" data-testid="gallery-grid">
        {visible.map((entry, i) => {
          const profile = profileById.get(entry.id)
          if (!profile) return null
          return (
            <div key={entry.key} data-testid="gallery-feed-item" data-index={firstRow * FEED_COLUMNS + i} data-round={entry.round} data-profile={entry.id}>
              {renderCard(profile)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
