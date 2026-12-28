/**
 * Galerie sans fin : la liste repart du début, tour après tour, sans fin visible.
 *
 * - 1er tour : l'ordre de la Galerie, fourni tel quel (en ligne et libres, occupés, hors ligne ; plus récents d'abord).
 * - Tours suivants : mêmes groupes de présence au moment où le tour est préparé (en ligne et libres, puis occupés,
 *   puis hors ligne), chaque groupe mélangé ; si possible, jamais exactement l'ordre du tour précédent.
 * - Jamais deux fois le même profil à la suite, ni juste en dessous de lui-même (grille à 2 colonnes) :
 *   au moins FEED_MIN_DISTANCE places entre deux apparitions.
 * - Boucle seulement à partir de FEED_LOOP_MIN profils ; en dessous, chacun une seule fois.
 *
 * Fonctions pures (aucun appel réseau), utilisées par InfiniteGalleryGrid. Mélange reproductible (graine par tour) :
 * un même tour garde le même ordre tant que les groupes de présence ne changent pas.
 */
import { isProfileOccupied, isProfileOnline } from '@/lib/presence'

/** Nombre de profils à partir duquel la liste boucle */
export const FEED_LOOP_MIN = 4
/** Colonnes de la grille de la Galerie */
export const FEED_COLUMNS = 2
/** Places minimales entre deux apparitions d'un même profil : ni à la suite (1), ni juste en dessous (2) */
export const FEED_MIN_DISTANCE = FEED_COLUMNS + 1

type PresenceProfile = Parameters<typeof isProfileOnline>[0]

/** Identifiants par groupe de présence, dans l'ordre reçu : [en ligne et libres, occupés, hors ligne] */
export function groupByPresence(profiles: readonly PresenceProfile[], onlineIds?: Set<string> | null, now: number = Date.now()): string[][] {
  const groups: string[][] = [[], [], []]
  for (const profile of profiles) {
    const group = isProfileOccupied(profile, onlineIds, now) ? 1 : isProfileOnline(profile, onlineIds, now) ? 0 : 2
    groups[group].push(profile.id)
  }
  return groups
}

/** Nombre au hasard reproductible (mulberry32) : même graine = même suite */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Mélange de Fisher-Yates (copie) */
export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const sameOrder = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i])

/**
 * Début du tour : aucun profil à moins de FEED_MIN_DISTANCE places de sa dernière apparition (fin du tour précédent).
 * Un profil trop proche est échangé avec un profil plus loin dans le tour, du même groupe de présence si possible.
 */
function separateFromPrevious(round: string[], previous: readonly string[], groupOf: Map<string, number>): string[] {
  const out = [...round]
  const head = Math.min(FEED_MIN_DISTANCE - 1, out.length)
  for (let i = 0; i < head; i++) {
    // Places i du tour : à distance i + k de previous[previous.length - k]
    const tooClose = new Set(previous.slice(Math.max(0, previous.length - (FEED_MIN_DISTANCE - 1 - i))))
    if (!tooClose.has(out[i])) continue
    let pick = -1
    for (let j = head; j < out.length; j++) {
      if (tooClose.has(out[j])) continue
      if (pick === -1) pick = j
      if (groupOf.get(out[j]) === groupOf.get(out[i])) {
        pick = j
        break
      }
    }
    if (pick !== -1) [out[i], out[pick]] = [out[pick], out[i]]
  }
  return out
}

/** Tour suivant : groupes de présence mélangés, différent du tour précédent si possible, séparé de sa fin */
export function nextRound(groups: readonly (readonly string[])[], previous: readonly string[], random: () => number): string[] {
  const groupOf = new Map<string, number>()
  groups.forEach((group, index) => group.forEach((id) => groupOf.set(id, index)))
  let round: string[] = []
  for (let attempt = 0; attempt < 6; attempt++) {
    round = separateFromPrevious(
      groups.flatMap((group) => shuffle(group, random)),
      previous,
      groupOf
    )
    if (!sameOrder(round, previous)) break
  }
  return round
}

const roundSeed = (seed: number, index: number) => (seed + Math.imul(index, 7919)) >>> 0
const countOf = (groups: readonly (readonly string[])[]) => groups.reduce((total, group) => total + group.length, 0)

/** Les `roundCount` premiers tours (le 1er = `first` tel quel). Moins de FEED_LOOP_MIN profils : un seul tour. */
export function buildRounds(first: readonly string[], groups: readonly (readonly string[])[], roundCount: number, seed: number): string[][] {
  const rounds: string[][] = [[...first]]
  if (first.length < FEED_LOOP_MIN || countOf(groups) < FEED_LOOP_MIN) return rounds
  while (rounds.length < roundCount) rounds.push(nextRound(groups, rounds[rounds.length - 1], seededRandom(roundSeed(seed, rounds.length))))
  return rounds
}

/** Ajoute des tours (groupes de présence d'aujourd'hui) jusqu'à au moins `minEntries` places au total */
export function extendRounds(rounds: readonly string[][], groups: readonly (readonly string[])[], minEntries: number, seed: number): string[][] {
  if (rounds.length === 0 || countOf(groups) < FEED_LOOP_MIN) return [...rounds]
  const out = [...rounds]
  let total = out.reduce((sum, round) => sum + round.length, 0)
  while (total < minEntries) {
    const round = nextRound(groups, out[out.length - 1], seededRandom(roundSeed(seed, out.length)))
    out.push(round)
    total += round.length
  }
  return out
}

export interface FeedEntry {
  /** Clé d'affichage unique (tour + profil) */
  key: string
  id: string
  round: number
}

/**
 * Liste affichée : profils encore présents (`allowed` : filtres, comptes retirés, femmes non vérifiées masquées),
 * jamais à moins de FEED_MIN_DISTANCE places d'une apparition précédente ; moins de FEED_LOOP_MIN profils :
 * chacun une seule fois.
 */
export function displayEntries(rounds: readonly (readonly string[])[], allowed: ReadonlySet<string>): FeedEntry[] {
  const loop = allowed.size >= FEED_LOOP_MIN
  const seen = new Set<string>()
  const out: FeedEntry[] = []
  rounds.forEach((round, index) => {
    for (const id of round) {
      if (!allowed.has(id)) continue
      if (!loop) {
        if (seen.has(id)) continue
        seen.add(id)
      }
      let tooClose = false
      for (let k = 1; k < FEED_MIN_DISTANCE && k <= out.length; k++) {
        if (out[out.length - k].id === id) tooClose = true
      }
      if (!tooClose) out.push({ key: `${index}:${id}`, id, round: index })
    }
  })
  return out
}
