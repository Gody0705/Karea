/**
 * Traitement d'images côté client pour la galerie Karea.
 *
 * - Validation sécurisée : type MIME déclaré + signature binaire réelle (magic bytes)
 *   + taille maximale (5 Mo). Les vidéos et fichiers déguisés sont rejetés.
 * - Ré-encodage via Canvas : supprime TOUTES les métadonnées (EXIF, GPS, appareil...)
 *   et applique l'orientation EXIF avant suppression.
 * - Redimensionnement proportionnel (aucune déformation) + compression WebP
 *   (repli JPEG si le navigateur ne sait pas encoder le WebP, ex. anciens Safari).
 */

export const GALLERY_MAX_PHOTOS = 15
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024 // 5 Mo
export const PHOTO_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const
export const PHOTO_ACCEPT_ATTR = PHOTO_ALLOWED_MIME.join(',')

/** Dimensions cibles (plus grand côté, en pixels) */
export const FULL_MAX_DIMENSION = 1600
export const THUMB_MAX_DIMENSION = 640
export const AVATAR_MAX_DIMENSION = 1080

export type PhotoExt = 'webp' | 'jpg' | 'png'

export interface ProcessedImage {
  blob: Blob
  width: number
  height: number
  mime: 'image/webp' | 'image/jpeg'
  ext: PhotoExt
}

export class PhotoValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhotoValidationError'
  }
}

/** Détecte le vrai format à partir des premiers octets du fichier. */
async function sniffImageType(file: Blob): Promise<(typeof PHOTO_ALLOWED_MIME)[number] | null> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (header.length < 12) return null

  // JPEG : FF D8 FF
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return 'image/jpeg'
  // PNG : 89 50 4E 47 0D 0A 1A 0A
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return 'image/png'
  }
  // WEBP : "RIFF" .... "WEBP"
  const ascii = (from: number, to: number) => String.fromCharCode(...header.slice(from, to))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'

  return null
}

/**
 * Valide un fichier choisi par l'utilisateur. Lève une PhotoValidationError
 * avec un message compréhensible en cas de refus.
 */
export async function validateImageFile(file: File): Promise<void> {
  if (!file) throw new PhotoValidationError('Aucun fichier sélectionné.')

  if (file.type.startsWith('video/')) {
    throw new PhotoValidationError('Les vidéos ne sont pas autorisées. Choisissez une photo (JPEG, PNG ou WebP).')
  }

  if (!PHOTO_ALLOWED_MIME.includes(file.type as (typeof PHOTO_ALLOWED_MIME)[number])) {
    throw new PhotoValidationError('Format non autorisé. Formats acceptés : JPEG, PNG ou WebP.')
  }

  if (file.size <= 0) {
    throw new PhotoValidationError('Ce fichier est vide ou illisible.')
  }

  if (file.size > PHOTO_MAX_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
    throw new PhotoValidationError(`Photo trop lourde (${sizeMb} Mo). La taille maximale est de 5 Mo.`)
  }

  const realType = await sniffImageType(file)
  if (!realType) {
    throw new PhotoValidationError('Ce fichier n’est pas une image valide (contenu non reconnu).')
  }
}

async function decodeImage(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void }> {
  // createImageBitmap applique l'orientation EXIF (imageOrientation: 'from-image')
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
    } catch {
      // Repli sur <img> ci-dessous
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch {
    URL.revokeObjectURL(url)
    throw new PhotoValidationError('Impossible de lire cette image. Le fichier est peut-être corrompu.')
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality))
}

/** Dessine une zone de l'image source dans un nouveau canvas aux dimensions demandées. */
function drawRegion(
  source: CanvasImageSource,
  region: { x: number; y: number; width: number; height: number },
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoValidationError('Votre navigateur ne permet pas de traiter cette image.')

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, region.x, region.y, region.width, region.height, 0, 0, width, height)
  return canvas
}

/**
 * Redimensionne proportionnellement et ré-encode une image décodée.
 */
async function encodeAt(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDimension: number,
  quality: number,
  forceMime?: ProcessedImage['mime'],
  maxBytes: number = PHOTO_MAX_BYTES
): Promise<ProcessedImage> {
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH))
  const width = Math.max(1, Math.round(srcW * scale))
  const height = Math.max(1, Math.round(srcH * scale))
  const canvas = drawRegion(source, { x: 0, y: 0, width: srcW, height: srcH }, width, height)
  return encodeCanvas(canvas, quality, forceMime, maxBytes)
}

/** Encode un canvas en WebP (repli JPEG), en garantissant un fichier de 5 Mo maximum (ou maxBytes). */
async function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality: number,
  forceMime?: ProcessedImage['mime'],
  maxBytes: number = PHOTO_MAX_BYTES
): Promise<ProcessedImage> {
  const { width, height } = canvas
  let q = quality
  // Boucle de sécurité : on garantit un résultat < 5 Mo
  for (let attempt = 0; attempt < 5; attempt++) {
    let blob = forceMime === 'image/jpeg' ? null : await canvasToBlob(canvas, 'image/webp', q)
    let mime: ProcessedImage['mime'] = 'image/webp'
    let ext: PhotoExt = 'webp'

    // Certains navigateurs renvoient du PNG quand le WebP n'est pas supporté : repli JPEG
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', q)
      mime = 'image/jpeg'
      ext = 'jpg'
    }

    if (!blob) throw new PhotoValidationError('La compression de l’image a échoué.')

    if (blob.size <= maxBytes) {
      return { blob, width, height, mime, ext }
    }
    q = Math.max(0.4, q - 0.15)
  }

  throw new PhotoValidationError('Impossible de réduire suffisamment cette image (5 Mo maximum).')
}

/**
 * Produit la version grand format ET la miniature à partir d'un fichier validé.
 * Les deux versions partagent le même format (même extension).
 */
export async function processGalleryImage(file: File): Promise<{ full: ProcessedImage; thumb: ProcessedImage }> {
  await validateImageFile(file)
  const decoded = await decodeImage(file)
  try {
    const full = await encodeAt(decoded.source, decoded.width, decoded.height, FULL_MAX_DIMENSION, 0.85)
    const thumb = await encodeAt(
      decoded.source,
      decoded.width,
      decoded.height,
      THUMB_MAX_DIMENSION,
      0.78,
      full.mime
    )
    return { full, thumb }
  } finally {
    decoded.release()
  }
}

/** Photo principale : une seule version optimisée (1080 px). */
export async function processAvatarImage(file: File): Promise<ProcessedImage> {
  await validateImageFile(file)
  const decoded = await decodeImage(file)
  try {
    return await encodeAt(decoded.source, decoded.width, decoded.height, AVATAR_MAX_DIMENSION, 0.85)
  } finally {
    decoded.release()
  }
}

/** Photo d'origine acceptée dans une conversation avant compression (au-delà, le téléphone risque de manquer de mémoire) */
export const MESSAGE_PHOTO_INPUT_MAX_BYTES = 40 * 1024 * 1024

/**
 * Photo envoyée dans une conversation : 1600 px au plus, ré-encodée en WebP (repli JPEG), sans
 * métadonnées (EXIF, position GPS…). maxBytes : poids maximum lu dans les réglages de la base.
 * Les grosses photos d'appareil sont acceptées : c'est la version compressée qui doit tenir dans maxBytes.
 * Lève une PhotoValidationError si le fichier n'est pas une image ou ne peut pas être assez réduit.
 */
export async function processMessageImage(file: File, maxBytes: number): Promise<ProcessedImage> {
  if (!file || file.size <= 0 || file.size > MESSAGE_PHOTO_INPUT_MAX_BYTES) {
    throw new PhotoValidationError('Photo vide ou trop lourde.')
  }
  if (!(await sniffImageType(file))) {
    throw new PhotoValidationError('Ce fichier n’est pas une image valide (contenu non reconnu).')
  }
  const decoded = await decodeImage(file)
  try {
    return await encodeAt(decoded.source, decoded.width, decoded.height, FULL_MAX_DIMENSION, 0.82, undefined, maxBytes)
  } finally {
    decoded.release()
  }
}

/** Format de la photo de profil recadrée : portrait 4:5 (cartes, page profil, avatar rond). */
export const AVATAR_CROP_ASPECT = 4 / 5
export const AVATAR_CROP_WIDTH = 1080

/** Zone à conserver, en pixels de l'image d'origine (orientation EXIF appliquée). */
export interface CropArea {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Photo de profil recadrée : découpe la zone choisie et l'encode en 1080 × 1350 maximum
 * (jamais agrandie au-delà de la résolution d'origine). Métadonnées EXIF supprimées.
 */
export async function processAvatarCrop(file: File, crop: CropArea): Promise<ProcessedImage> {
  await validateImageFile(file)
  const decoded = await decodeImage(file)
  try {
    // Zone bornée à l'image (sécurité en cas d'arrondi)
    const x = Math.max(0, Math.min(Math.round(crop.x), decoded.width - 1))
    const y = Math.max(0, Math.min(Math.round(crop.y), decoded.height - 1))
    const w = Math.max(1, Math.min(Math.round(crop.width), decoded.width - x))
    const h = Math.max(1, Math.min(Math.round(crop.height), decoded.height - y))

    const width = Math.min(AVATAR_CROP_WIDTH, w)
    const height = Math.max(1, Math.round(width * (h / w)))
    const canvas = drawRegion(decoded.source, { x, y, width: w, height: h }, width, height)
    return await encodeCanvas(canvas, 0.88)
  } finally {
    decoded.release()
  }
}
