/**
 * Amazon Rekognition : DÉSACTIVÉ (Amazon a bloqué le compte). Gardé pour pouvoir le rebrancher :
 * mettre KAREA_FACE_PROVIDER=rekognition dans Vercel (avec AWS_ACCESS_KEY_ID et AWS_SECRET_ACCESS_KEY).
 *
 * DetectFaces (nombre de visages et genre estimé, avec sa confiance) puis CompareFaces, en envoyant les
 * images directement (ni S3, ni collection de visages). La base applique les seuils de Karea
 * (face_match_threshold et gender_male_block_threshold, dans Admin › Réglages).
 */
import { CompareFacesCommand, DetectFacesCommand, RekognitionClient } from '@aws-sdk/client-rekognition'
import type { FaceComparison, FaceService, SelfieFaces } from './types'

// Région de Rekognition si KAREA_AWS_REGION est absente
const DEFAULT_AWS_REGION = 'us-east-1'
const AWS_TIMEOUT_MS = 10_000

/** Amazon Rekognition avec les clés de l'environnement ; null si l'une manque. */
export function rekognitionServiceFromEnv(): FaceService | null {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim()
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim()
  if (!accessKeyId || !secretAccessKey) return null

  // AWS_REGION n'est volontairement pas lue : Vercel la réserve et y met la région de son propre serveur
  const region = process.env.KAREA_AWS_REGION?.trim() || DEFAULT_AWS_REGION

  // Identifiants passés explicitement : aucune autre source (profil AWS, jeton d'hébergeur) n'est utilisée
  const client = new RekognitionClient({ region, credentials: { accessKeyId, secretAccessKey }, maxAttempts: 2 })

  return {
    name: 'rekognition',
    label: 'Amazon Rekognition',

    async detectSelfie(selfie: Buffer): Promise<SelfieFaces> {
      // Attributes ALL : le genre estimé n'est renvoyé qu'avec les attributs complets
      const detected = await client.send(new DetectFacesCommand({ Image: { Bytes: selfie }, Attributes: ['ALL'] }), {
        abortSignal: AbortSignal.timeout(AWS_TIMEOUT_MS),
      })
      const gender = detected.FaceDetails?.[0]?.Gender
      return {
        faces: detected.FaceDetails?.length ?? 0,
        gender: gender?.Value === 'Male' || gender?.Value === 'Female' ? gender.Value : null,
        genderConfidence: typeof gender?.Confidence === 'number' ? Math.min(100, Math.max(0, gender.Confidence)) : null,
      }
    },

    async compare(selfie: Buffer, profile: Buffer): Promise<FaceComparison> {
      const compared = await client.send(
        new CompareFacesCommand({
          SourceImage: { Bytes: selfie },
          TargetImage: { Bytes: profile },
          // 0 : Amazon renvoie le score même s'il est bas (c'est la base qui applique le seuil)
          SimilarityThreshold: 0,
        }),
        { abortSignal: AbortSignal.timeout(AWS_TIMEOUT_MS) }
      )
      const matches = compared.FaceMatches ?? []
      const similarity = matches.length ? Math.max(...matches.map((m) => m.Similarity ?? 0)) : null
      return {
        similarity: similarity === null ? null : Math.min(100, Math.max(0, similarity)),
        matchThreshold: null,
        profileFaces: matches.length + (compared.UnmatchedFaces?.length ?? 0),
      }
    },
  }
}
