/**
 * Installation de Karea sur l'écran d'accueil (application web).
 *
 * - Android / Chrome : le navigateur envoie l'événement « beforeinstallprompt » ; le garder permet
 *   d'ouvrir plus tard SA fenêtre d'installation depuis notre bouton. L'événement arrive très tôt
 *   (quelques millisecondes après l'ouverture de la page) : un petit script dans le <head> du site
 *   le met de côté avant même que la page soit prête (INSTALL_CAPTURE_SCRIPT).
 * - iPhone : aucune installation directe possible ; on montre le geste « Partager », puis
 *   « Sur l'écran d'accueil ». Dans un autre navigateur (Chrome, Firefox, Edge…) : ouvrir le lien dans Safari.
 * - Navigateur intégré d'une appli (Facebook, Instagram, TikTok, WhatsApp…) : impossible d'y
 *   installer ; on invite à ouvrir Karea dans le vrai navigateur.
 *
 * Aucun code React ici : ce fichier est aussi lu par la mise en page serveur.
 */

/** Événement interne envoyé quand l'installation devient possible ou vient d'avoir lieu */
export const INSTALL_CHANGE_EVENT = 'karea-install-change'

/**
 * Installation annoncée par le navigateur (« appinstalled ») et pas encore comptée : notée dans le
 * téléphone, même sans compte (page d'accueil, /installer), puis envoyée par InstallTracker dès qu'un
 * compte est connecté sur cet appareil. Sur Android, Karea installé et Chrome partagent ce stockage.
 */
export const INSTALL_PENDING_KEY = 'karea_install_pending'

/** Script du <head> : garde l'événement d'installation sans rien bloquer (le navigateur garde son comportement). */
export const INSTALL_CAPTURE_SCRIPT = `(function () {
  try {
    window.addEventListener('beforeinstallprompt', function (e) {
      window.__kareaInstallPrompt = e;
      window.dispatchEvent(new Event('${INSTALL_CHANGE_EVENT}'));
    });
    window.addEventListener('appinstalled', function () {
      window.__kareaInstallPrompt = null;
      window.__kareaInstalled = true;
      try { localStorage.setItem('${INSTALL_PENDING_KEY}', new Date().toISOString()); } catch (e) {}
      window.dispatchEvent(new Event('${INSTALL_CHANGE_EVENT}'));
    });
  } catch (e) {}
})();`

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

declare global {
  interface Window {
    __kareaInstallPrompt?: BeforeInstallPromptEvent | null
    __kareaInstalled?: boolean
    /** Android : Chrome signale que Karea est déjà installé sur ce téléphone */
    __kareaAppInstalled?: boolean
  }
  interface Navigator {
    /** iPhone : vrai quand Karea est ouvert depuis son icône */
    standalone?: boolean
    /** Chrome Android : applis liées déjà installées (voir related_applications dans manifest.json) */
    getInstalledRelatedApps?: () => Promise<Array<{ platform: string; url?: string; id?: string }>>
  }
}

/**
 * Ce que le bouton doit faire sur cet appareil :
 * - already-installed : Karea est ouvert depuis son icône, ou Chrome signale qu'il est déjà installé → rien à montrer
 * - installed : Karea vient d'être installé depuis cette page
 * - in-app-android / in-app-ios : navigateur intégré d'une appli → l'ouvrir dans le vrai navigateur
 * - ios : iPhone / iPad dans Safari → « Partager », puis « Sur l'écran d'accueil »
 * - ios-browser : iPhone / iPad dans un autre navigateur (Chrome, Firefox, Edge…) → ouvrir le lien dans Safari
 * - prompt : la fenêtre d'installation du navigateur est disponible
 * - menu : téléphone Android sans installation directe → menu du navigateur
 * - unsupported : ordinateur sans installation directe → rien à montrer
 * - unknown : pendant le rendu serveur
 */
export type InstallMode =
  | 'unknown'
  | 'already-installed'
  | 'installed'
  | 'in-app-android'
  | 'in-app-ios'
  | 'ios'
  | 'ios-browser'
  | 'prompt'
  | 'menu'
  | 'unsupported'

export type InAppBrowser = 'facebook' | 'instagram' | 'tiktok' | 'whatsapp' | 'other'

export function isIOSDevice(ua: string, platform = '', maxTouchPoints = 0): boolean {
  // Un iPad récent se présente comme un Mac : on le reconnaît à son écran tactile
  return /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

/** Navigateur intégré à une appli (d'après son identifiant), ou null pour un vrai navigateur. */
export function detectInAppBrowser(ua: string, ios = /iPhone|iPad|iPod/i.test(ua)): InAppBrowser | null {
  if (/Instagram/i.test(ua)) return 'instagram'
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A|\[FB/i.test(ua)) return 'facebook'
  if (/musical_ly|BytedanceWebview|TikTok|trill_/i.test(ua)) return 'tiktok'
  if (/WhatsApp/i.test(ua)) return 'whatsapp'
  // Autres applis : vue web Android (« ; wv) ») ou vue web iPhone sans le mot « Safari »
  if (/Android/i.test(ua) && /;\s*wv\)/.test(ua)) return 'other'
  if (ios && !/Safari\//.test(ua)) return 'other'
  return null
}

/** iPhone : autre navigateur que Safari (Chrome, Firefox, Edge, Opera, appli Google, DuckDuckGo, Yandex). */
export function isIOSOtherBrowser(ua: string): boolean {
  return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|YaBrowser/i.test(ua)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  )
}

export function getInstallMode(): InstallMode {
  if (typeof window === 'undefined') return 'unknown'
  if (isStandalone() || window.__kareaAppInstalled) return 'already-installed'
  if (window.__kareaInstalled) return 'installed'

  const ua = navigator.userAgent
  const ios = isIOSDevice(ua, navigator.platform, navigator.maxTouchPoints)
  const android = /Android/i.test(ua)

  if ((ios || android) && detectInAppBrowser(ua, ios)) return android ? 'in-app-android' : 'in-app-ios'
  if (ios && isIOSOtherBrowser(ua)) return 'ios-browser'
  if (ios) return 'ios'
  if (window.__kareaInstallPrompt) return 'prompt'
  if (android) return 'menu'
  return 'unsupported'
}

let installedAppChecked = false

/**
 * Chrome Android peut dire si Karea est déjà installé, même quand la page est ouverte dans le
 * navigateur (grâce à related_applications dans manifest.json). Ailleurs : rien ne change.
 */
function checkInstalledApp() {
  if (installedAppChecked) return
  installedAppChecked = true
  if (typeof navigator.getInstalledRelatedApps !== 'function') return
  navigator.getInstalledRelatedApps().then(
    (apps) => {
      if (!apps.some((app) => app.platform === 'webapp')) return
      window.__kareaAppInstalled = true
      window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT))
    },
    () => {}
  )
}

/** Abonnement aux changements (installation possible, installée, ouverte depuis l'icône) */
export function subscribeInstall(onChange: () => void): () => void {
  checkInstalledApp()
  const standalone = window.matchMedia('(display-mode: standalone)')
  window.addEventListener(INSTALL_CHANGE_EVENT, onChange)
  standalone.addEventListener('change', onChange)
  return () => {
    window.removeEventListener(INSTALL_CHANGE_EVENT, onChange)
    standalone.removeEventListener('change', onChange)
  }
}

/**
 * Ouvre la fenêtre d'installation du navigateur. L'événement ne sert qu'une fois :
 * « unavailable » si le navigateur ne la propose pas (on montre alors le geste du menu).
 */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = window.__kareaInstallPrompt
  if (!event) return 'unavailable'
  window.__kareaInstallPrompt = null
  try {
    await event.prompt()
    const choice = await event.userChoice
    return choice.outcome
  } catch {
    return 'unavailable'
  } finally {
    window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT))
  }
}

/**
 * Lien à ouvrir dans Safari (iPhone hors de Safari) : la page /installer, qui y montre tout de suite le geste.
 * Sur /installer, on garde l'adresse telle quelle (elle peut contenir le code d'invitation).
 */
export function safariInstallLink(): string {
  const { origin, pathname, href } = window.location
  return pathname.startsWith('/installer') ? href : `${origin}/installer`
}

/**
 * Lien Android qui ouvre cette page dans Chrome (en quittant le navigateur de l'appli).
 * Si Chrome n'est pas installé, Android rouvre simplement la même page.
 */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href)
  const scheme = url.protocol.replace(':', '')
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
}
