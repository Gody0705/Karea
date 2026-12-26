import type { createClient } from '@/lib/supabase/client'
import { detectInAppBrowser, isIOSDevice, isIOSOtherBrowser, isStandalone } from '@/lib/install'
import { PUSH_SW_URL } from './config'

type BrowserSupabase = ReturnType<typeof createClient>

/**
 * Notifications côté navigateur.
 * Règle : la permission n'est JAMAIS demandée sans un toucher sur un bouton (enablePush).
 * Les autres fonctions ne font rien tant que la personne n'a pas dit oui.
 */

const VAPID_PUBLIC_KEY = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim()

/**
 * État des notifications sur cet appareil :
 * - unknown : rendu serveur
 * - unconfigured : clé publique VAPID absente (notifications pas encore branchées)
 * - ios-install : iPhone / iPad hors de l'appli installée → installer Karea d'abord
 * - unsupported : navigateur sans notifications
 * - default : jamais demandé ; granted : autorisées ; denied : bloquées par la personne
 */
export type PushState = 'unknown' | 'unconfigured' | 'ios-install' | 'unsupported' | 'default' | 'granted' | 'denied'

export function getPushState(): PushState {
  if (typeof window === 'undefined') return 'unknown'
  if (!VAPID_PUBLIC_KEY) return 'unconfigured'
  const ios = isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)
  // Sur iPhone, les notifications ne marchent que dans Karea ouvert depuis l'écran d'accueil
  if (ios && !isStandalone()) return 'ios-install'
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (!supported) return 'unsupported'
  return Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'default'
}

/** Geste d'installation à montrer sur iPhone : Safari, navigateur d'une appli (Facebook, Instagram…),
 * ou autre navigateur (Chrome, Firefox…) → ouvrir le lien dans Safari */
export function iosInstallGuideMode(): 'ios' | 'in-app-ios' | 'ios-browser' {
  const ua = navigator.userAgent
  if (detectInAppBrowser(ua, true)) return 'in-app-ios'
  return isIOSOtherBrowser(ua) ? 'ios-browser' : 'ios'
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

function sameKey(subscription: PushSubscription, key: Uint8Array): boolean {
  const current = subscription.options?.applicationServerKey
  if (!current) return true
  const bytes = new Uint8Array(current)
  return bytes.length === key.length && bytes.every((b, i) => b === key[i])
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(PUSH_SW_URL, { scope: '/' })
  return navigator.serviceWorker.ready
}

// Un seul enregistrement à la fois : deux abonnements lancés ensemble créeraient deux adresses
let syncQueue: Promise<unknown> = Promise.resolve()

/**
 * Notifications déjà autorisées : abonne cet appareil (si besoin) et l'enregistre pour ce compte,
 * avec la langue de l'appli. Appelé à chaque ouverture de l'appli. Ne demande jamais la permission.
 */
export function syncPushSubscription(supabase: BrowserSupabase, lang: string): Promise<boolean> {
  const run = syncQueue.catch(() => null).then(() => saveSubscription(supabase, lang))
  syncQueue = run
  return run
}

async function saveSubscription(supabase: BrowserSupabase, lang: string): Promise<boolean> {
  if (getPushState() !== 'granted') return false

  const registration = await getRegistration()
  const key = base64UrlToBytes(VAPID_PUBLIC_KEY)
  let subscription = await registration.pushManager.getSubscription()
  // Abonnement fait avec d'autres clés : on le refait (sinon plus rien n'arriverait)
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe().catch(() => false)
    subscription = null
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }

  const json = subscription.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Abonnement incomplet')
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_lang: lang,
    p_user_agent: navigator.userAgent.slice(0, 300),
  })
  if (error) throw new Error(error.message)
  return true
}

/**
 * À appeler DIRECTEMENT dans le clic sur « Activer les notifications » (Safari exige un geste) :
 * demande la permission, puis abonne l'appareil. Renvoie le nouvel état.
 */
export async function enablePush(supabase: BrowserSupabase, lang: string): Promise<PushState> {
  const state = getPushState()
  if (state !== 'default' && state !== 'granted') return state
  if (state === 'default') {
    const answer = await Notification.requestPermission()
    if (answer !== 'granted') return answer === 'denied' ? 'denied' : 'default'
  }
  await syncPushSubscription(supabase, lang)
  return 'granted'
}

/** Attente limitée : la déconnexion ne reste jamais bloquée par le réseau. */
function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T | 'timeout'> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ])
}

/**
 * Déconnexion : plus aucune notification de ce compte sur cet appareil (jamais bloquant).
 * 1. Le serveur oublie cet appareil, ou tous les appareils du compte avec `allDevices`
 *    (delete_all_my_push_subscriptions, deconnexion_tous_appareils.sql).
 * 2. Cet appareil se désabonne vraiment : même si le serveur n'a pas pu être joint, plus rien n'y arrive
 *    (le service de notifications refuse l'ancienne adresse, que l'envoi retire ensuite de la base).
 *    À la prochaine connexion, PushBridge réabonne l'appareil si les notifications sont autorisées.
 * Renvoie false seulement si le serveur n'a pas pu retirer les appareils.
 */
export async function forgetPushSubscription(
  supabase: BrowserSupabase,
  { allDevices = false }: { allDevices?: boolean } = {}
): Promise<boolean> {
  let subscription: PushSubscription | null = null
  try {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await withTimeout(navigator.serviceWorker.getRegistration('/'), 2000)
      if (registration && registration !== 'timeout') {
        subscription = (await registration.pushManager?.getSubscription()) ?? null
      }
    }
  } catch {
    // Navigateur sans notifications : rien à désabonner ici
  }

  let serverDone = true
  try {
    if (allDevices) {
      const result = await withTimeout(supabase.rpc('delete_all_my_push_subscriptions'), 3000)
      serverDone = result !== 'timeout' && !result.error
    } else if (subscription) {
      const result = await withTimeout(
        supabase.rpc('delete_push_subscription', { p_endpoint: subscription.endpoint }),
        3000
      )
      serverDone = result !== 'timeout' && !result.error
    }
  } catch {
    serverDone = false
  }

  if (subscription) {
    try {
      await withTimeout(subscription.unsubscribe(), 3000)
    } catch {
      // Ne jamais bloquer la déconnexion
    }
  }
  return serverDone
}
