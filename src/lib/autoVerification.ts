/**
 * Vérification automatique des selfies avec Amazon Rekognition : UNIQUEMENT côté serveur
 * (route /api/verification/auto).
 *
 * Étapes : la base autorise l'analyse (interrupteur, demande en attente, limite sur 24 h), le serveur
 * télécharge le selfie et la photo de profil depuis Supabase Storage, les convertit en JPEG
 * (Rekognition refuse le WebP), puis appelle DetectFaces (nombre de visages et genre estimé) et
 * CompareFaces en envoyant les images directement (ni S3, ni collection de visages). Il transmet
 * les mesures à la base, qui décide avec les seuils lus dans app_config (ressemblance et genre).
 *
 * Toute panne (clés absentes, Amazon indisponible, quota, image illisible) laisse la demande
 * « En attente » pour la vérification manuelle : cette fonction ne lève jamais d'erreur.
 */
import { CompareFacesCommand, DetectFacesCommand, RekognitionClient } from '@aws-sdk/client-rekognition'
import sharp from 'sharp'
import { createAdminClient, type AdminClient } from '@/lib/supabase/admin'
import { VERIFICATION_BUCKET } from '@/lib/verification'

/** Résultat renvoyé au navigateur : la page relit ensuite le statut avec get_my_verification. */
export type AutoVerificationResult = 'verified' | 'rejected' | 'manual'

const PUBLIC_PHOTO_BUCKETS = ['avatars', 'profile-photos'] as const
// Région de Rekognition si KAREA_AWS_REGION est absente
const DEFAULT_AWS_REGION = 'us-east-1'
const AWS_TIMEOUT_MS = 10_000
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024
// Rekognition accepte au plus 5 Mo par image : 1600 px en JPEG restent largement en dessous
const MAX_SIDE = 1600

type Failure = 'service_error' | 'no_profile_photo'
type DetectedGender = 'Male' | 'Female'

interface Measures {
  selfieFaces?: number
  /** Genre estimé par Amazon sur le selfie (un seul visage) et sa confiance en % */
  gender?: DetectedGender | null
  genderConfidence?: number | null
  similarity?: number | null
  profileFaces?: number | null
  failure?: Failure
  error?: string
}

/** Clés AWS lues dans l'environnement (.env.local / Vercel) ; null si l'une manque. */
function getRekognitionClient(): RekognitionClient | null {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim()
  if (!accessKeyId || !secretAccessKey) return null

  // AWS_REGION n'est volontairement pas lue : Vercel la réserve et y met la région de son propre serveur
  const region = process.env.KAREA_AWS_REGION?.trim() || DEFAULT_AWS_REGION

  // Identifiants passés explicitement : aucune autre source (profil AWS, jeton d'hébergeur) n'est utilisée
  return new RekognitionClient({ region, credentials: { accessKeyId, secretAccessKey }, maxAttempts: 2 })
}

/**
 * Photo de profil exploitable : une URL publique de NOTRE stockage Supabase (bucket avatars ou
 * profile-photos), dans le dossier de la membre. Une URL externe (ex. Google) ne l'est pas.
 */
export function profilePhotoObject(avatarUrl: string | null | undefined, supabaseUrl: string | undefined, userId: string) {
  if (!avatarUrl || !supabaseUrl) return null
  let photo: URL
  let base: URL
  try {
    photo = new URL(avatarUrl)
    base = new URL(supabaseUrl)
  } catch {
    return null
  }
  if (photo.origin !== base.origin) return null

  const match = photo.pathname.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/)
  if (!match || !(PUBLIC_PHOTO_BUCKETS as readonly string[]).includes(match[1])) return null

  let path: string
  try {
    path = decodeURIComponent(match[2])
  } catch {
    return null
  }
  if (!path.startsWith(`${userId}/`) || path.split('/').includes('..')) return null
  return { bucket: match[1], path }
}

async function download(admin: AdminClient, bucket: string, path: string): Promise<Buffer> {
  const { data, error } = await admin.storage.from(bucket).download(path)
  if (error || !data) throw new Error(`download_failed: ${error?.message ?? 'fichier introuvable'}`)
  if (data.size > MAX_DOWNLOAD_BYTES) throw new Error('download_failed: fichier trop volumineux')
  return Buffer.from(await data.arrayBuffer())
}

/** JPEG redressé (orientation EXIF) et redimensionné : format accepté par Rekognition. */
async function toJpeg(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer()
}

function describeError(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300)
  return String(err).slice(0, 300)
}

/** Mesures Amazon : nombre de visages sur le selfie, puis ressemblance avec la photo de profil. */
async function measure(
  admin: AdminClient,
  rekognition: RekognitionClient,
  selfiePath: string,
  profile: { bucket: string; path: string } | null
): Promise<Measures> {
  let selfie: Buffer
  try {
    selfie = await toJpeg(await download(admin, VERIFICATION_BUCKET, selfiePath))
  } catch (err) {
    return { failure: 'service_error', error: `selfie: ${describeError(err)}` }
  }

  let selfieFaces: number
  let face: { gender: DetectedGender | null; genderConfidence: number | null }
  try {
    // Attributes ALL : le genre estimé n'est renvoyé qu'avec les attributs complets
    const detected = await rekognition.send(new DetectFacesCommand({ Image: { Bytes: selfie }, Attributes: ['ALL'] }), {
      abortSignal: AbortSignal.timeout(AWS_TIMEOUT_MS),
    })
    selfieFaces = detected.FaceDetails?.length ?? 0
    const gender = detected.FaceDetails?.[0]?.Gender
    face = {
      gender: gender?.Value === 'Male' || gender?.Value === 'Female' ? gender.Value : null,
      genderConfidence: typeof gender?.Confidence === 'number' ? Math.min(100, Math.max(0, gender.Confidence)) : null,
    }
  } catch (err) {
    return { failure: 'service_error', error: `DetectFaces: ${describeError(err)}` }
  }

  // Aucun visage ou plusieurs : inutile de comparer, la base refuse avec un motif clair
  if (selfieFaces !== 1) return { selfieFaces }

  // Le genre est toujours transmis : c'est la base qui applique le seuil gender_male_block_threshold.
  // La comparaison a lieu quand même, pour que l'admin ait aussi le score de ressemblance.
  const detectedFace = { selfieFaces, ...face }

  if (!profile) return { ...detectedFace, failure: 'no_profile_photo', error: 'photo de profil absente ou externe' }

  let profileJpeg: Buffer
  try {
    profileJpeg = await toJpeg(await download(admin, profile.bucket, profile.path))
  } catch (err) {
    return { ...detectedFace, failure: 'no_profile_photo', error: `photo de profil: ${describeError(err)}` }
  }

  try {
    const compared = await rekognition.send(
      new CompareFacesCommand({
        SourceImage: { Bytes: selfie },
        TargetImage: { Bytes: profileJpeg },
        // 0 : Amazon renvoie le score même s'il est bas (c'est la base qui applique le seuil)
        SimilarityThreshold: 0,
      }),
      { abortSignal: AbortSignal.timeout(AWS_TIMEOUT_MS) }
    )
    const matches = compared.FaceMatches ?? []
    const similarity = matches.length ? Math.max(...matches.map((m) => m.Similarity ?? 0)) : null
    return {
      ...detectedFace,
      similarity: similarity === null ? null : Math.min(100, Math.max(0, similarity)),
      profileFaces: matches.length + (compared.UnmatchedFaces?.length ?? 0),
    }
  } catch (err) {
    return { ...detectedFace, failure: 'service_error', error: `CompareFaces: ${describeError(err)}` }
  }
}

/** Analyse automatique du selfie en attente de cette membre (identifiée par sa session). */
export async function runAutoVerification(userId: string): Promise<AutoVerificationResult> {
  try {
    const admin = createAdminClient()
    if (!admin) {
      console.warn('[auto-verification] SUPABASE_SERVICE_ROLE_KEY absente : vérification manuelle.')
      return 'manual'
    }

    const { data: begin, error: beginError } = await admin.rpc('begin_auto_verification', { p_user_id: userId })
    if (beginError || !begin) {
      console.error('[auto-verification] Démarrage impossible :', beginError?.message)
      return 'manual'
    }
    if (!begin.proceed) return 'manual'

    const rekognition = getRekognitionClient()
    const measures: Measures = rekognition
      ? await measure(
          admin,
          rekognition,
          begin.selfie_path,
          profilePhotoObject(begin.avatar_url, process.env.NEXT_PUBLIC_SUPABASE_URL, userId)
        ).catch((err): Measures => ({ failure: 'service_error', error: describeError(err) }))
      : { failure: 'service_error', error: 'clés AWS absentes (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)' }

    if (measures.failure === 'service_error') console.error('[auto-verification] Amazon Rekognition :', measures.error)

    const { data: finish, error: finishError } = await admin.rpc('finish_auto_verification', {
      p_attempt_id: begin.attempt_id,
      p_selfie_faces: measures.selfieFaces ?? null,
      p_similarity: measures.similarity ?? null,
      p_profile_faces: measures.profileFaces ?? null,
      p_failure: measures.failure ?? null,
      p_error: measures.error ?? null,
      p_gender: measures.gender ?? null,
      p_gender_confidence: measures.genderConfidence ?? null,
    })
    if (finishError || !finish) {
      console.error('[auto-verification] Enregistrement impossible :', finishError?.message)
      return 'manual'
    }

    return finish.status === 'verified' ? 'verified' : finish.status === 'rejected' ? 'rejected' : 'manual'
  } catch (err) {
    console.error('[auto-verification] Erreur inattendue :', describeError(err))
    return 'manual'
  }
}
