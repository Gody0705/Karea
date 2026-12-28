/**
 * Comptage des installations de Karea (Admin › Vue d'ensemble), envoyé par InstallTracker.
 *
 * - « appinstalled » : le navigateur annonce l'installation (Android, ordinateur). Le script du <head>
 *   le note dans le téléphone (INSTALL_PENDING_KEY), même sans compte ; c'est envoyé dès qu'un compte
 *   est connecté sur cet appareil.
 * - « standalone » : Karea s'ouvre en mode installé (iPhone, où « appinstalled » n'existe pas, et Android
 *   pour les personnes qui l'avaient installé avant ce comptage).
 *
 * Une seule fois par compte et par appareil : souvenir dans le téléphone (par compte), et clé unique
 * côté serveur (record_app_install, installations_app.sql). Le sexe est lu par le serveur dans le profil.
 */
import type { createClient } from '@/lib/supabase/client'
import { getDeviceId } from '@/lib/device'
import { INSTALL_PENDING_KEY, isIOSDevice, isStandalone } from '@/lib/install'

export type InstallPlatform = 'android' | 'ios' | 'desktop'
export type InstallSource = 'appinstalled' | 'standalone'
/** Réponses de record_app_install */
export type InstallRecordStatus = 'recorded' | 'already_counted' | 'device_limit' | 'invalid' | 'no_profile'

/** Souvenir « déjà compté » pour ce compte sur cet appareil */
const COUNTED_KEY_PREFIX = 'karea_install_counted:'

/** Réponses après lesquelles il n'y a plus rien à envoyer pour ce compte sur cet appareil */
const FINAL_STATUSES: readonly string[] = ['recorded', 'already_counted', 'device_limit', 'invalid']

export function installPlatform(ua: string, platform = '', maxTouchPoints = 0): InstallPlatform {
  if (isIOSDevice(ua, platform, maxTouchPoints)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // Stockage indisponible (navigation privée) : la clé unique du serveur évite les doublons
  }
}

/** Ce qu'il y a à compter sur cet appareil en ce moment, ou null. */
export function detectInstallSource(): InstallSource | null {
  if (window.__kareaInstalled || readStorage(INSTALL_PENDING_KEY) !== null) return 'appinstalled'
  if (isStandalone()) return 'standalone'
  return null
}

const inFlight = new Set<string>()

/**
 * Compte l'installation de cet appareil pour ce compte, si besoin. Ne lance jamais d'erreur :
 * en cas d'échec (réseau, profil pas encore créé), on réessaiera à la prochaine ouverture.
 */
export async function recordInstallIfNeeded(
  supabase: ReturnType<typeof createClient>,
  userId: string
): Promise<InstallRecordStatus | 'skipped' | 'failed'> {
  const source = detectInstallSource()
  if (!source) return 'skipped'

  const countedKey = `${COUNTED_KEY_PREFIX}${userId}`
  if (readStorage(countedKey) !== null) {
    // Déjà compté pour ce compte : une nouvelle annonce d'installation ne compte pas deux fois
    writeStorage(INSTALL_PENDING_KEY, null)
    return 'already_counted'
  }

  const deviceId = getDeviceId()
  if (!deviceId || inFlight.has(userId)) return 'skipped'
  inFlight.add(userId)
  try {
    const { data, error } = await supabase.rpc('record_app_install', {
      p_device_id: deviceId,
      p_platform: installPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
      p_source: source,
    })
    if (error || typeof data !== 'string') return 'failed'
    if (FINAL_STATUSES.includes(data)) {
      writeStorage(countedKey, new Date().toISOString())
      writeStorage(INSTALL_PENDING_KEY, null)
    }
    return data as InstallRecordStatus
  } catch {
    return 'failed'
  } finally {
    inFlight.delete(userId)
  }
}
