/**
 * Bonus de bienvenue des femmes : contrôle du visage, UNIQUEMENT côté serveur (route /api/welcome-bonus).
 *
 * La base a réservé une place (« en attente ») à la validation du visage. Ici, avec la clé service :
 *  1. welcome_bonus_begin_check : la base autorise le contrôle (bonus en attente, appareil, 5 min entre deux essais)
 *     et donne le chemin du selfie validé ;
 *  2. Face++ : empreinte du selfie, puis recherche dans la liste privée des visages des femmes qui ont reçu
 *     le bonus. Même visage qu'un AUTRE compte (confiance ≥ seuil 1e-5 de cette recherche) : la base bloque.
 *     Sinon le visage est ajouté à la liste (rattaché au compte), et seulement ensuite la base verse le bonus ;
 *  3. welcome_bonus_finish_check : la base décide et renvoie le bonus (crédits seulement, jamais de dollars).
 *
 * Toute panne (clés absentes, Face++ indisponible, selfie illisible) laisse le bonus « en attente » :
 * nouvel essai à la prochaine ouverture de l'appli. Cette fonction ne lève jamais d'erreur.
 */
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin'
import { VERIFICATION_BUCKET } from '@/lib/verification'
import { describeError, download, toJpeg } from '@/lib/autoVerification'
import { faceppWelcomeListFromEnv, type FaceList } from '@/lib/faceVerification/facepp'
import type { WelcomeBonus } from '@/types/database'

interface FaceCheck {
  /** Compte de la liste le plus ressemblant (autre que la femme elle-même) */
  matchUserId: string | null
  confidence: number | null
  threshold: number | null
  /** Visage bien dans la liste privée (condition du versement) */
  indexed: boolean
  error?: string
}

const failed = (error: string): FaceCheck => ({ matchUserId: null, confidence: null, threshold: null, indexed: false, error })

async function checkFace(admin: AdminClient, list: FaceList, userId: string, selfiePath: string): Promise<FaceCheck> {
  let selfie: Buffer
  try {
    selfie = await toJpeg(await download(admin, VERIFICATION_BUCKET, selfiePath))
  } catch (err) {
    return failed(`selfie : ${describeError(err)}`)
  }

  const detected = await list.detect(selfie)
  if (detected.faces !== 1 || !detected.faceToken) return failed(`selfie : ${detected.faces} visage(s) trouvé(s)`)

  const found = await list.search(detected.faceToken)
  const threshold = found.threshold
  const isMatch = (confidence: number) => threshold !== null && confidence >= threshold
  const others = found.matches.filter((match) => match.userId !== userId).sort((a, b) => b.confidence - a.confidence)
  const best = others[0] ?? null

  if (best && isMatch(best.confidence)) {
    // Chaque visage de la liste est rattaché à son compte avant l'ajout : un visage sans compte n'est pas normal
    if (!best.userId) return failed('liste privée : visage semblable sans compte')
    return { matchUserId: best.userId, confidence: best.confidence, threshold, indexed: false }
  }

  // Déjà dans la liste (essai précédent interrompu juste après l'ajout) : inutile de l'ajouter une seconde fois
  const alreadyListed = found.matches.some((match) => match.userId === userId && isMatch(match.confidence))
  if (!alreadyListed) {
    const added = await list.add(detected.faceToken, userId)
    if (!added.added) return failed(`liste privée : visage non ajouté (${added.reason ?? 'raison inconnue'})`)
  }

  // La plus forte ressemblance (sous le seuil) est gardée pour l'admin
  return { matchUserId: best?.userId ?? null, confidence: best?.confidence ?? null, threshold, indexed: true }
}

/** Contrôle du bonus en attente de cette femme (identifiée par sa session) ; renvoie son bonus à afficher. */
export async function runWelcomeBonusCheck(userId: string): Promise<WelcomeBonus | null> {
  try {
    const admin = createAdminClient()
    if (!admin) {
      console.warn('[bonus de bienvenue] SUPABASE_SERVICE_ROLE_KEY absente : bonus laissé en attente.')
      return null
    }

    const { data: begin, error: beginError } = await admin.rpc('welcome_bonus_begin_check', { p_user_id: userId })
    if (beginError || !begin) {
      console.error('[bonus de bienvenue] Démarrage impossible :', beginError?.message)
      return null
    }
    if (!begin.check) return begin.bonus ?? null

    const list = faceppWelcomeListFromEnv()
    const face: FaceCheck = list
      ? await checkFace(admin, list, userId, begin.selfie_path).catch((err) => failed(`Face++ : ${describeError(err)}`))
      : failed('clés Face++ absentes (FACEPP_API_KEY, FACEPP_API_SECRET)')

    if (face.error) console.error('[bonus de bienvenue] Contrôle du visage :', face.error)

    const { data: finish, error: finishError } = await admin.rpc('welcome_bonus_finish_check', {
      p_user_id: userId,
      p_match_user_id: face.matchUserId,
      p_confidence: face.confidence,
      p_threshold: face.threshold,
      p_face_indexed: face.indexed,
      p_error: face.error ?? null,
    })
    if (finishError) {
      console.error('[bonus de bienvenue] Enregistrement impossible :', finishError.message)
      return begin.bonus ?? null
    }
    return finish ?? null
  } catch (err) {
    console.error('[bonus de bienvenue] Erreur inattendue :', describeError(err))
    return null
  }
}
