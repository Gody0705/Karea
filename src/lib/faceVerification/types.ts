/**
 * Services de reconnaissance faciale de la vérification automatique des selfies (serveur uniquement).
 * Face++ est utilisé ; Amazon Rekognition est gardé, désactivé (voir src/lib/autoVerification.ts).
 */

export type FaceProviderName = 'facepp' | 'rekognition'
export type DetectedGender = 'Male' | 'Female'

/** Visages trouvés sur le selfie */
export interface SelfieFaces {
  faces: number
  /** Genre estimé du visage, si le service le donne */
  gender: DetectedGender | null
  /** Confiance du genre en % : Amazon seulement (Face++ n'en donne pas) */
  genderConfidence: number | null
}

/** Comparaison du selfie avec la photo de profil */
export interface FaceComparison {
  /** Ressemblance de 0 à 100 ; null si aucun visage n'est reconnu sur la photo de profil */
  similarity: number | null
  /** Seuil donné par le service pour CETTE comparaison (Face++ « 1e-4 ») ; null avec Amazon (seuil de Karea) */
  matchThreshold: number | null
  /** Nombre de visages sur la photo de profil */
  profileFaces: number | null
}

export interface FaceService {
  name: FaceProviderName
  /** Nom lisible, pour les messages d'erreur gardés par la base */
  label: string
  detectSelfie(selfie: Buffer): Promise<SelfieFaces>
  compare(selfie: Buffer, profile: Buffer): Promise<FaceComparison>
}
