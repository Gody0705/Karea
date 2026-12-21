/**
 * Photos et vidéos dans les conversations.
 *
 * - Limites (poids, durée, nombre par jour) : lues dans la base (get_message_media_status),
 *   jamais écrites ici. La base revérifie tout au moment d'enregistrer le message.
 * - Fichiers : espace privé « message-media », chemin « <conversation>/<expéditeur>/<id>.<ext> ».
 *   Seules les deux personnes de la conversation peuvent les lire (liens signés de courte durée).
 * - Envoi avec barre de progression (XMLHttpRequest), puis enregistrement du message.
 */
import type { createClient } from '@/lib/supabase/client'
import type { MessageMediaStatus, Message } from '@/types/database'
import type { MessageKey } from '@/lib/i18n/translate'
import { processMessageImage } from '@/lib/photos/imageProcessing'

type KareaClient = ReturnType<typeof createClient>

export const MESSAGE_MEDIA_BUCKET = 'message-media'
const MB = 1024 * 1024
/** Durée des liens signés (secondes) : relus automatiquement s'ils expirent */
export const MEDIA_URL_TTL_SECONDS = 60 * 60
/** Marge d'arrondi des durées de vidéo (même marge que la base) */
const DURATION_MARGIN_SECONDS = 0.5

export type MediaKind = 'image' | 'video'

export interface PreparedMedia {
  kind: MediaKind
  blob: Blob
  mime: string
  ext: 'jpg' | 'webp' | 'mp4' | 'webm' | 'mov'
  width: number | null
  height: number | null
  durationSeconds: number | null
  /** Adresse locale pour l'aperçu (à libérer avec URL.revokeObjectURL) */
  previewUrl: string
}

/** Erreur affichable : clé de texte + variables. refused : envoi refusé par les règles de la base
 *  (limite du jour, stockage plein, discussion bloquée…) : relire l'état pour savoir pourquoi. */
export class MediaError extends Error {
  constructor(public key: MessageKey, public vars?: Record<string, string | number>, public refused = false) {
    super(key)
    this.name = 'MediaError'
  }
}

export async function fetchMediaStatus(supabase: KareaClient, conversationId: string): Promise<MessageMediaStatus> {
  const { data, error } = await supabase.rpc('get_message_media_status', { p_conversation_id: conversationId })
  if (error || !data) throw new MediaError('chat.mediaError')
  return data as MessageMediaStatus
}

/** Texte à afficher quand l'envoi n'est pas permis */
export function blockedReasonError(status: MessageMediaStatus): MediaError {
  switch (status.reason) {
    case 'disabled':
      return new MediaError('chat.mediaDisabled')
    case 'locked':
      return new MediaError('chat.mediaLocked')
    case 'daily_limit':
      return new MediaError('chat.mediaDailyLimit', { count: status.daily_limit })
    case 'storage_full':
      return new MediaError('chat.mediaStorageFull')
    case 'restricted':
      return new MediaError('chat.mediaRestricted')
    default:
      return new MediaError('chat.mediaError')
  }
}

/** Vrai format d'une vidéo, d'après ses premiers octets (MP4, MOV de l'iPhone, WebM) */
async function sniffVideo(file: Blob): Promise<{ mime: string; ext: PreparedMedia['ext'] } | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (head.length < 12) return null
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { mime: 'video/webm', ext: 'webm' }
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to))
  if (ascii(4, 8) === 'ftyp') {
    return ascii(8, 10) === 'qt' ? { mime: 'video/quicktime', ext: 'mov' } : { mime: 'video/mp4', ext: 'mp4' }
  }
  return null
}

/** Durée et dimensions d'une vidéo, lues par le navigateur (sans la jouer).
 *  Certaines vidéos WebM n'annoncent pas leur durée : on va à la fin pour la connaître. */
function readVideoInfo(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    let settled = false
    const timer = window.setTimeout(() => finish(new Error('timeout')), 15000)
    const finish = (err: Error | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      video.onloadedmetadata = null
      video.ondurationchange = null
      video.onerror = null
      const info = { duration: video.duration, width: video.videoWidth, height: video.videoHeight }
      video.removeAttribute('src')
      video.load()
      if (err) reject(err)
      else resolve(info)
    }
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) return finish(null)
      video.ondurationchange = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) finish(null)
      }
      video.currentTime = Number.MAX_SAFE_INTEGER
    }
    video.onerror = () => finish(new Error('unreadable'))
    video.src = url
  })
}

export async function prepareMedia(file: File, kind: MediaKind, status: MessageMediaStatus): Promise<PreparedMedia> {
  if (kind === 'image') {
    let processed
    try {
      processed = await processMessageImage(file, status.photo_max_mb * MB)
    } catch {
      throw new MediaError('chat.photoInvalid')
    }
    return {
      kind,
      blob: processed.blob,
      mime: processed.mime,
      ext: processed.ext === 'webp' ? 'webp' : 'jpg',
      width: processed.width,
      height: processed.height,
      durationSeconds: null,
      previewUrl: URL.createObjectURL(processed.blob),
    }
  }

  if (file.size > status.video_max_mb * MB) {
    throw new MediaError('chat.videoTooLarge', { max: status.video_max_mb })
  }
  const format = file.size > 0 ? await sniffVideo(file) : null
  if (!format) throw new MediaError('chat.videoInvalid')
  const blob = file.slice(0, file.size, format.mime)
  const previewUrl = URL.createObjectURL(blob)
  try {
    const info = await readVideoInfo(previewUrl)
    if (!Number.isFinite(info.duration) || info.duration <= 0) throw new MediaError('chat.videoInvalid')
    if (info.duration > status.video_max_seconds + DURATION_MARGIN_SECONDS) {
      throw new MediaError('chat.videoTooLong', { max: status.video_max_seconds })
    }
    return {
      kind,
      blob,
      mime: format.mime,
      ext: format.ext,
      width: info.width || null,
      height: info.height || null,
      durationSeconds: Math.round(info.duration * 100) / 100,
      previewUrl,
    }
  } catch (err) {
    URL.revokeObjectURL(previewUrl)
    throw err instanceof MediaError ? err : new MediaError('chat.videoInvalid')
  }
}

const newId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

/** Envoi du fichier avec progression (0 → 1). Renvoie le chemin du fichier stocké. */
export async function uploadMedia(
  supabase: KareaClient,
  media: PreparedMedia,
  limits: MessageMediaStatus,
  conversationId: string,
  senderId: string,
  onProgress: (ratio: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!token || !baseUrl || !apiKey) throw new MediaError('chat.mediaError')

  const path = `${conversationId}/${senderId}/${newId()}.${media.ext}`
  const body = new FormData()
  body.append('cacheControl', '3600')
  body.append('', media.blob, `media.${media.ext}`)

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${baseUrl}/storage/v1/object/${MESSAGE_MEDIA_BUCKET}/${path}`)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', apiKey)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      // 403 / « row-level security » : envoi refusé par les règles (limite du jour, stockage plein…)
      const text = xhr.responseText || ''
      if (xhr.status === 413 || /too large|exceeded the maximum/i.test(text)) {
        return reject(
          media.kind === 'image'
            ? new MediaError('chat.photoTooLarge', { max: limits.photo_max_mb })
            : new MediaError('chat.videoTooLarge', { max: limits.video_max_mb })
        )
      }
      if (xhr.status === 403 || /row-level security|unauthorized/i.test(text)) {
        return reject(new MediaError('chat.mediaError', undefined, true))
      }
      if (/mime|content type/i.test(text)) {
        return reject(new MediaError(media.kind === 'image' ? 'chat.photoInvalid' : 'chat.videoInvalid'))
      }
      reject(new MediaError('chat.mediaError'))
    }
    xhr.onerror = () => reject(new MediaError('chat.mediaError'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(body)
  })
  onProgress(1)
  return path
}

/** Erreur de la base à l'enregistrement du message → texte à afficher */
export function mediaInsertError(message: string, hint: string | null | undefined, kind: MediaKind): MediaError {
  const max = Number(hint)
  if (message.includes('KAREA_MEDIA_TOO_LARGE') && Number.isFinite(max)) {
    return new MediaError(kind === 'image' ? 'chat.photoTooLarge' : 'chat.videoTooLarge', { max })
  }
  if (message.includes('KAREA_MEDIA_TOO_LONG') && Number.isFinite(max)) return new MediaError('chat.videoTooLong', { max })
  if (message.includes('KAREA_MEDIA_DISABLED')) return new MediaError('chat.mediaDisabled')
  if (message.includes('KAREA_ACCOUNT_RESTRICTED')) return new MediaError('chat.mediaRestricted')
  if (message.includes('KAREA_MEDIA_INVALID')) return new MediaError(kind === 'image' ? 'chat.photoInvalid' : 'chat.videoInvalid')
  return new MediaError('chat.mediaError')
}

/** Enregistre le message photo / vidéo (la base vérifie le fichier et remplit poids et format) */
export async function insertMediaMessage(
  supabase: KareaClient,
  media: PreparedMedia,
  path: string,
  conversationId: string,
  senderId: string,
  receiverId: string
): Promise<Message> {
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      receiver_id: receiverId,
      content: media.kind === 'image' ? '📷' : '🎥',
      message_type: media.kind,
      media_path: path,
      media_duration_seconds: media.durationSeconds,
      media_width: media.width,
      media_height: media.height,
      is_read: false,
    })
    .select()
    .single()
  if (error || !data) throw mediaInsertError(error?.message ?? '', error?.hint, media.kind)
  return data
}

export const isMediaMessage = (m: Pick<Message, 'message_type' | 'media_path'>): boolean =>
  (m.message_type === 'image' || m.message_type === 'video') && !!m.media_path

// --- Photos et vidéos déjà dévoilées (« Voir ») : gardées sur cet appareil seulement ---
const SEEN_MAX = 400
const seenKey = (userId: string) => `karea:media-seen:${userId}`

export function loadSeenMedia(userId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(seenKey(userId))
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function saveSeenMedia(userId: string, seen: Set<string>) {
  try {
    window.localStorage.setItem(seenKey(userId), JSON.stringify(Array.from(seen).slice(-SEEN_MAX)))
  } catch {
    // Navigation privée ou stockage plein : la photo sera simplement floutée à nouveau
  }
}
