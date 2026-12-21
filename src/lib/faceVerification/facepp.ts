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
 * Compte gratuit : peu d'appels par seconde. Si Face++ répond « trop de requêtes »
 * (CONCURRENCY_LIMIT_EXCEEDED ou HTTP 429), nouvel essai après 1, 2 puis 4 secondes ;
 * ensuite la demande reste « En attente » pour la vérification manuelle.
 */
import type { DetectedGender, FaceComparison, FaceService, SelfieFaces } from './types'

const FACEPP_API = 'https://api-us.faceplusplus.com/facepp/v3'
/** Seuil de Face++ retenu : 1 risque sur 10 000 de confondre deux personnes différentes */
export const FACEPP_THRESHOLD_LEVEL = '1e-4'
/** Attentes avant chaque nouvel essai quand Face++ est saturé (plus un léger décalage aléatoire) */
export const FACEPP_RETRY_DELAYS_MS = [1_000, 2_000, 4_000]
const RETRY_JITTER_MS = 300
const CALL_TIMEOUT_MS = 10_000
/** Durée maximale de toute l'analyse (la route a 30 s, le navigateur attend 35 s) */
const TOTAL_BUDGET_MS = 24_000

export class FaceppError extends Error {
  name = 'FaceppError'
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

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const percent = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null

function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 200)
  return String(err).slice(0, 200)
}

/** Service Face++ pour UNE analyse (le temps maximal court à partir de sa création). */
export function createFaceppService(options: FaceppOptions): FaceService {
  const fetchImpl = options.fetchImpl ?? fetch
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const now = options.now ?? Date.now
  const random = options.random ?? Math.random
  const deadline = now() + TOTAL_BUDGET_MS

  async function post(endpoint: 'detect' | 'compare', fields: Record<string, string | Buffer>): Promise<Json> {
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
      throw new FaceppError(`${endpoint} : ${what}${tooMany ? ` (après ${attempt} essai${attempt > 1 ? 's' : ''})` : ''}`)
    }
  }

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

/** Face++ avec les clés de l'environnement ; null si l'une manque (la demande reste alors manuelle). */
export function faceppServiceFromEnv(): FaceService | null {
  const apiKey = process.env.FACEPP_API_KEY?.trim()
  const apiSecret = process.env.FACEPP_API_SECRET?.trim()
  if (!apiKey || !apiSecret) return null
  return createFaceppService({ apiKey, apiSecret })
}
