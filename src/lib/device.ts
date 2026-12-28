/**
 * Identifiant de l'appareil (navigateur) : nombre aléatoire, sans aucune donnée personnelle,
 * gardé dans un cookie (lu par le serveur) et dans le stockage local (pour le retrouver si
 * le cookie est effacé). Sert à appliquer les bannissements décidés par un admin, et à compter
 * une seule fois par appareil les installations de Karea (installTracking.ts, statistique de l'admin).
 * Limite : vider les données du navigateur ou en changer suffit à obtenir un nouvel identifiant.
 */
import type { createClient } from '@/lib/supabase/client'

export const DEVICE_COOKIE = 'karea_device'
const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/
// Les navigateurs limitent la durée d'un cookie à 400 jours ; il est renouvelé à chaque visite
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400

export const isValidDeviceId = (value: string | null | undefined): value is string => !!value && DEVICE_ID_PATTERN.test(value)

function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Identifiant de cet appareil (créé au premier appel), ou null hors navigateur. */
export function getDeviceId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const fromCookie = document.cookie
      .split('; ')
      .find((c) => c.startsWith(`${DEVICE_COOKIE}=`))
      ?.slice(DEVICE_COOKIE.length + 1)
    let stored: string | null = null
    try {
      stored = window.localStorage.getItem(DEVICE_COOKIE)
    } catch {
      stored = null
    }
    const id = isValidDeviceId(fromCookie) ? fromCookie : isValidDeviceId(stored) ? stored : randomId()
    document.cookie = `${DEVICE_COOKIE}=${id}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${window.location.protocol === 'https:' ? '; secure' : ''}`
    if (stored !== id) {
      try {
        window.localStorage.setItem(DEVICE_COOKIE, id)
      } catch {
        // Stockage local indisponible (navigation privée) : le cookie suffit
      }
    }
    return id
  } catch {
    return null
  }
}

/** Avant une inscription : cet appareil a-t-il été bloqué par un admin ? (non en cas de doute) */
export async function isThisDeviceBanned(supabase: ReturnType<typeof createClient>): Promise<boolean> {
  const deviceId = getDeviceId()
  if (!deviceId) return false
  const { data, error } = await supabase.rpc('is_device_banned', { p_device_id: deviceId })
  return !error && data === true
}
