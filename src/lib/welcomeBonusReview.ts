/**
 * Bonus de bienvenue « à revoir par l'admin » : Face++ a trouvé dans la liste privée des visages d'AUTRES comptes,
 * mais n'a donné aucun seuil (ni 1e-5 ni un autre). Le serveur ne peut pas décider : rien n'est versé, le bonus reste
 * en attente et n'est plus contrôlé tout seul. L'admin voit la plus forte ressemblance (Admin › Finances) et décide
 * avec « Verser » ou « Refuser ».
 *
 * Sans SQL : gardé dans welcome_bonuses.last_error (300 caractères au plus), sous la forme
 *   admin_review:no_threshold;confidence=87.312;match=<compte>;faces=2
 * Partagé par le serveur (src/lib/welcomeBonus.ts) et l'admin (AdminWelcomeBonuses) : aucun import serveur ici.
 */
export const WELCOME_BONUS_REVIEW_CODE = 'admin_review:no_threshold'

export interface WelcomeBonusReview {
  /** Plus forte ressemblance (en %) avec le visage d'un autre compte */
  confidence: number | null
  /** Compte de ce visage dans la liste (null si Face++ n'en donne pas) */
  matchUserId: string | null
  /** Visages d'autres comptes trouvés (5 au plus) */
  faces: number | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function formatWelcomeBonusReview(review: WelcomeBonusReview): string {
  const parts = [WELCOME_BONUS_REVIEW_CODE]
  if (review.confidence !== null && Number.isFinite(review.confidence)) parts.push(`confidence=${review.confidence}`)
  if (review.matchUserId && UUID.test(review.matchUserId)) parts.push(`match=${review.matchUserId}`)
  if (review.faces !== null && Number.isInteger(review.faces) && review.faces >= 0) parts.push(`faces=${review.faces}`)
  return parts.join(';')
}

/** null si ce n'est pas un bonus « à revoir par l'admin » */
export function parseWelcomeBonusReview(lastError: string | null | undefined): WelcomeBonusReview | null {
  if (!lastError) return null
  const [code, ...fields] = lastError.split(';')
  if (code !== WELCOME_BONUS_REVIEW_CODE) return null
  const values = new Map<string, string>()
  for (const field of fields) {
    const at = field.indexOf('=')
    if (at > 0) values.set(field.slice(0, at), field.slice(at + 1))
  }
  const confidence = Number(values.get('confidence'))
  const faces = Number(values.get('faces'))
  const match = values.get('match') ?? ''
  return {
    confidence: values.has('confidence') && Number.isFinite(confidence) ? confidence : null,
    matchUserId: UUID.test(match) ? match : null,
    faces: values.has('faces') && Number.isInteger(faces) && faces >= 0 ? faces : null,
  }
}
