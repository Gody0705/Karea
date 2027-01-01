/**
 * Notifications (Web Push) : ce qui est commun au navigateur, au service worker et au serveur.
 *
 * Fonctionnement :
 *  1. Le navigateur s'abonne (seulement après un toucher sur « Activer les notifications ») et
 *     enregistre son adresse d'envoi dans la base (save_push_subscription).
 *  2. La base met les notifications dans sa file d'attente (appel qui sonne, message reçu quand
 *     l'appli est fermée, retrait payé, nouveau niveau, annonce de l'équipe Karea, rappel « complète ton profil »)
 *     puis appelle PUSH_DISPATCH_PATH.
 *  3. Le site relit la file avec la clé du serveur et envoie chaque notification avec les clés VAPID.
 *  4. Le service worker (public/sw.js) l'affiche et ouvre la bonne page quand on la touche.
 */

/** Service worker des notifications (aucune mise en cache de pages) */
export const PUSH_SW_URL = '/sw.js'

/** Adresse appelée par la base quand une notification attend (voir app_config « push_dispatch_url ») */
export const PUSH_DISPATCH_PATH = '/api/push/dispatch'

/** Contact obligatoire dans la signature VAPID (pour le service d'envoi du navigateur) */
export const PUSH_VAPID_SUBJECT = 'mailto:contact@livekarea.app'

/** Message envoyé par le service worker à l'appli ouverte : aller sur une page */
export const PUSH_OPEN_MESSAGE = 'karea-push-open'

export type PushKind = 'call' | 'call_missed' | 'message' | 'withdrawal_paid' | 'level_up' | 'announcement' | 'profile_reminder'

/** Types réglables dans la page Notifications (les deux derniers seulement pour les femmes) */
export const PUSH_SETTING_KEYS = ['calls', 'messages', 'withdrawals', 'levels'] as const
export type PushSettingKey = (typeof PUSH_SETTING_KEYS)[number]
export const PUSH_WOMEN_ONLY: readonly PushSettingKey[] = ['withdrawals', 'levels']

/** Réglages renvoyés par get_my_notification_settings / set_my_notification_setting */
export interface NotificationSettings extends Record<PushSettingKey, boolean> {
  is_female: boolean
  /** Nombre d'appareils abonnés pour ce compte */
  devices: number
}

/** Ce que reçoit le service worker (texte déjà traduit dans la langue de l'appareil) */
export interface PushPayload {
  kind: PushKind
  title: string
  body: string
  /** Même tag = la nouvelle notification remplace l'ancienne (ex. « Appel manqué » remplace « Appel entrant ») */
  tag: string
  /** Page ouverte quand on touche la notification */
  url: string
  /** Appel : l'appli s'affiche simplement (la fenêtre « Décrocher » apparaît sur n'importe quelle page) */
  focusOnly: boolean
  renotify: boolean
  requireInteraction: boolean
}
