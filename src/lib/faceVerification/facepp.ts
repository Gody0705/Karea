/**
 * Face++ (Megvii) : vérification des selfies, UNIQUEMENT côté serveur (route /api/verification/auto).
 *
 * Clés FACEPP_API_KEY et FACEPP_API_SECRET (variables de Vercel, sans préfixe NEXT_PUBLIC_) : envoyées
 * seulement à api-us.faceplusplus.com, jamais au navigateur ni dans les messages d'erreur.
 *
 * - Detect (selfie)               : nombre de visages et genre (« Male » / « Female », sans pourcentage) ;
 * - Compare (selfie, photo profil) : confiance et seuils de CETTE comparaison. Les seuils de Face++ changent
 *   d'un appel à l'autre : on transmet celui de l'appel (« 1e-4 »), la base décide.
 *
 * Bonus de bienvenue des femmes (route /api/welcome-bonus) : liste privée des visages des femmes qui ont
 * reçu le bonus (FaceSet « karea_welcome_bonus » chez Face++). Detect (empreinte du selfie), Search (même
 * visage dans la liste ?), puis face/setuserid et faceset/create (ajout à la liste, créée au premier visage).
 *
 * Compte gratuit : peu d'appels par seconde. Si Face++ répond « trop de requêtes »
 * (CONCURRENCY_LIMIT_EXCEEDED ou HTTP 429), nouvel essai après 1, 2 puis 4 secondes ;
 * ensuite la demande reste « En attente » pour la vérification manuelle.
 */
import type { DetectedGender, FaceComparison, FaceService, SelfieFaces } from './types'

const FACEPP_API = 'https://api-us.faceplusplus.com/facepp/v3'
/** Seuil de Face++ retenu : 1 risque sur 10 000 de confondre deux personnes différentes */
export const FACEPP_THRESHOLD_LEVEL = '1e-4'
/**
 * Seuil de la recherche dans la liste du bonus : 1 risque sur 100 000. Plus strict, car le selfie est
 * comparé à TOUS les visages de la liste (200 visages au seuil 1e-4 : environ 2 % de femmes bloquées à tort).
 */
export const FACEPP_SEARCH_THRESHOLD_LEVEL = '1e-5'
/** Liste privée des visages des femmes qui ont reçu le bonus de bienvenue */
export const WELCOME_BONUS_FACESET = 'karea_welcome_bonus'
/** Attentes avant chaque nouvel essai quand Face++ est saturé (plus un léger décalage aléatoire) */
export const FACEPP_RETRY_DELAYS_MS = [1_000, 2_000, 4_000]
const RETRY_JITTER_MS = 300
const CALL_TIMEOUT_MS = 10_000
/** Durée maximale de toute l'analyse (la route a 30 s, le navigateur attend 35 s) */
const TOTAL_BUDGET_MS = 24_000

export class FaceppError extends Error {
  name = 'FaceppError'
  /** Code d'erreur renvoyé par Face++ (ex. INVALID_OUTER_ID) ; jamais les clés */
  readonly code: string | null

  constructor(message: string, code: string | null = null) {
    super(message)
    this.code = code
  }
}

export interface FaceppOptions {
  apiKey: string
  apiSecret: string
  /** Remplaçables pour les tests */
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  random?: () => number
}

type Json = Record<string, unknown>
type Endpoint = 'detect' | 'compare' | 'search' | 'face/setuserid' | 'faceset/create'

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const percent = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null

function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 200)
  return String(err).slice(0, 200)
}

/** Appels à Face++ pour UNE analyse : clés, temps maximal (à partir de la création), nouveaux essais. */
function createFaceppPost(options: FaceppOptions) {
  const fetchImpl = options.fetchImpl ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = options.now ?? Date.now
  const random = options.random ?? Math.random
  const deadline = now() + TOTAL_BUDGET_MS

  return async function post(endpoint: Endpoint, fields: Record<string, string | Buffer>): Promise<Json> {
    for (let attempt = 1; ; attempt++) {
      const remaining = deadline - now()
      if (remaining < 1_000) throw new FaceppError(`${endpoint} : temps d'analyse dépassé`)

      const form = new FormData()
      form.append('api_key', options.apiKey)
      form.append('api_secret', options.apiSecret)
      for (const [name, value] of Object.entries(fields)) {
        if (typeof value === 'string') form.append(name, value)
        else form.append(name, new Blob([new Uint8Array(value)], { type: 'image/jpeg' }), `${name}.jpg`)
      }

      let response: Response
      try {
        response = await fetchImpl(`${FACEPP_API}/${endpoint}`, {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(Math.min(CALL_TIMEOUT_MS, remaining)),
        })
      } catch (err) {
        throw new FaceppError(`${endpoint} : réseau ou délai dépassé (${describe(err)})`)
      }

      const body: unknown = await response.json().catch(() => null)
      const message = isRecord(body) && typeof body.error_message === 'string' ? body.error_message : null
      if (response.ok && isRecord(body) && !message) return body

      // « Trop de requêtes » : on réessaie quelques secondes plus tard, tant qu'il reste du temps
      const tooMany = response.status === 429 || (message ?? '').startsWith('CONCURRENCY_LIMIT_EXCEEDED')
      const delay = FACEPP_RETRY_DELAYS_MS[attempt - 1]
      if (tooMany && delay !== undefined && now() + delay + 2_000 < deadline) {
        await sleep(delay + Math.floor(random() * RETRY_JITTER_MS))
        continue
      }
      const what = (message ?? `HTTP ${response.status}`).slice(0, 120)
      const code = message ? message.split(':')[0].trim() || null : null
      throw new FaceppError(`${endpoint} : ${what}${tooMany ? ` (après ${attempt} essai${attempt > 1 ? 's' : ''})` : ''}`, code)
    }
  }
}

/** Service Face++ pour UNE analyse (le temps maximal court à partir de sa création). */
export function createFaceppService(options: FaceppOptions): FaceService {
  const post = createFaceppPost(options)

  return {
    name: 'facepp',
    label: 'Face++',

    async detectSelfie(selfie: Buffer): Promise<SelfieFaces> {
      const body = await post('detect', { image_file: selfie, return_attributes: 'gender' })
      if (!Array.isArray(body.faces)) throw new FaceppError('detect : réponse inattendue')
      const faces = typeof body.face_num === 'number' ? Math.max(body.face_num, body.faces.length) : body.faces.length
      const first = body.faces[0]
      const value = isRecord(first) && isRecord(first.attributes) && isRecord(first.attributes.gender) ? first.attributes.gender.value : null
      const gender: DetectedGender | null = value === 'Male' || value === 'Female' ? value : null
      return { faces, gender, genderConfidence: null }
    },

    async compare(selfie: Buffer, profile: Buffer): Promise<FaceComparison> {
      const body = await post('compare', { image_file1: selfie, image_file2: profile })
      const selfieFaces = Array.isArray(body.faces1) ? body.faces1.length : null
      const profileFaces = Array.isArray(body.faces2) ? body.faces2.length : null
      // Le visage du selfie, trouvé par Detect, doit être retrouvé ici : sinon la mesure n'est pas fiable
      if (selfieFaces === 0) throw new FaceppError('compare : visage du selfie introuvable')

      const similarity = percent(body.confidence)
      const threshold = isRecord(body.thresholds) ? percent(body.thresholds[FACEPP_THRESHOLD_LEVEL]) : null
      return {
        similarity,
        // Seuil absent ou nul : la base ne valide jamais (vérification manuelle)
        matchThreshold: similarity === null || !threshold ? null : threshold,
        profileFaces,
      }
    },
  }
}

/** Visage de la liste privée qui ressemble au selfie (user_id = compte Karea, mis à l'ajout) */
export interface FaceListMatch {
  userId: string | null
  confidence: number
}

export interface FaceListSearch {
  matches: FaceListMatch[]
  /**
   * Seuil de Face++ pour CETTE recherche : FACEPP_SEARCH_THRESHOLD_LEVEL, sinon le plus strict des autres seuils de la
   * même réponse. null si la liste est vide ou si Face++ n'en donne aucun (welcomeBonus.ts décide alors).
   */
  threshold: number | null
}

/** Liste privée de visages (FaceSet de Face++) */
export interface FaceList {
  /** Visages du selfie et empreinte du premier (effacée par Face++ après 72 h si elle n'entre dans aucune liste) */
  detect(image: Buffer): Promise<{ faces: number; faceToken: string | null }>
  /** Visages de la liste qui ressemblent le plus (5 au plus) ; liste vide ou pas encore créée : aucun */
  search(faceToken: string): Promise<FaceListSearch>
  /** Ajoute le visage à la liste (créée au premier visage), rattaché au compte Karea */
  add(faceToken: string, userId: string): Promise<{ added: boolean; reason: string | null }>
}

const EMPTY_LIST_CODES = new Set(['INVALID_OUTER_ID', 'EMPTY_FACESET'])

/** Seuil 1e-5 si Face++ le donne ; sinon le plus strict (le plus haut) des autres seuils donnés ; sinon null. */
function searchThreshold(thresholds: unknown): number | null {
  if (!isRecord(thresholds)) return null
  const preferred = percent(thresholds[FACEPP_SEARCH_THRESHOLD_LEVEL])
  if (preferred) return preferred
  const others = Object.values(thresholds)
    .map(percent)
    .filter((value): value is number => value !== null && value > 0)
  return others.length > 0 ? Math.max(...others) : null
}

/** Liste privée Face++ pour UNE analyse (même temps maximal et mêmes nouveaux essais que la vérification). */
export function createFaceppFaceList(options: FaceppOptions & { outerId: string }): FaceList {
  const post = createFaceppPost(options)

  return {
    async detect(image: Buffer) {
      const body = await post('detect', { image_file: image })
      if (!Array.isArray(body.faces)) throw new FaceppError('detect : réponse inattendue')
      const faces = typeof body.face_num === 'number' ? Math.max(body.face_num, body.faces.length) : body.faces.length
      const first = body.faces[0]
      const faceToken = isRecord(first) && typeof first.face_token === 'string' && first.face_token ? first.face_token : null
      return { faces, faceToken }
    },

    async search(faceToken: string) {
      let body: Json
      try {
        body = await post('search', { face_token: faceToken, outer_id: options.outerId, return_result_count: '5' })
      } catch (err) {
        // Personne dans la liste (pas encore créée, ou vide) : aucun visage semblable
        if (err instanceof FaceppError && err.code && EMPTY_LIST_CODES.has(err.code)) return { matches: [], threshold: null }
        throw err
      }
      // Pas de résultats (liste vide ou aucun visage proche) : aucun visage semblable
      const results: unknown[] = Array.isArray(body.results) ? body.results : []
      const matches: FaceListMatch[] = []
      for (const result of results) {
        const confidence = isRecord(result) ? percent(result.confidence) : null
        if (!isRecord(result) || confidence === null) continue
        matches.push({ userId: typeof result.user_id === 'string' && result.user_id ? result.user_id : null, confidence })
      }
      // Seuil absent : null, pas une erreur. Des visages trouvés sans seuil ne sont jamais versés tout seuls (welcomeBonus.ts).
      return { matches, threshold: searchThreshold(body.thresholds) }
    },

    async add(faceToken: string, userId: string) {
      const named = await post('face/setuserid', { face_token: faceToken, user_id: userId })
      if (named.user_id !== userId) throw new FaceppError('face/setuserid : réponse inattendue')

      const body = await post('faceset/create', {
        outer_id: options.outerId,
        display_name: 'Karea welcome bonus',
        face_tokens: faceToken,
        // La liste existe déjà : on y ajoute le visage
        force_merge: '1',
      })
      if (typeof body.face_added !== 'number') throw new FaceppError('faceset/create : réponse inattendue')
      if (body.face_added >= 1) return { added: true, reason: null }
      const failure = Array.isArray(body.failure_detail) && isRecord(body.failure_detail[0]) ? body.failure_detail[0].reason : null
      return { added: false, reason: typeof failure === 'string' ? failure.slice(0, 80) : null }
    },
  }
}

function faceppKeys(): { apiKey: string; apiSecret: string } | null {
  const apiKey = process.env.FACEPP_API_KEY?.trim()
  const apiSecret = process.env.FACEPP_API_SECRET?.trim()
  return apiKey && apiSecret ? { apiKey, apiSecret } : null
}

/** Face++ avec les clés de l'environnement ; null si l'une manque (la demande reste alors manuelle). */
export function faceppServiceFromEnv(): FaceService | null {
  const keys = faceppKeys()
  return keys ? createFaceppService(keys) : null
}

/** Liste privée du bonus de bienvenue ; null si une clé manque (le bonus reste alors en attente). */
export function faceppWelcomeListFromEnv(): FaceList | null {
  const keys = faceppKeys()
  return keys ? createFaceppFaceList({ ...keys, outerId: WELCOME_BONUS_FACESET }) : null
}
