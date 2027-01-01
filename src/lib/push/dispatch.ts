import { sendNotification, WebPushError } from 'web-push'
import type { AdminClient } from '@/lib/supabase/admin'
import { getMessages } from '@/lib/i18n/server'
import { createTranslator, type Translator } from '@/lib/i18n/translate'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/config'
import { ANNOUNCEMENT_PUSH_URL, announcementPushBody, pickAnnouncementText } from '@/lib/announcements'
import { PROFILE_EDIT_BIO_PATH, PROFILE_WELCOME_PATH } from '@/lib/newMen'
import { PUSH_VAPID_SUBJECT, type PushKind, type PushPayload } from './config'

/**
 * Envoi des notifications en attente (côté serveur uniquement, avec la clé du serveur).
 * Chaque notification n'est prise qu'une fois (push_claim_outbox), même si deux envois tournent
 * en même temps. Une notification est envoyée à tous les appareils de la personne, dans la langue
 * de chaque appareil. Un appareil qui n'existe plus (réponse 404 ou 410) est retiré.
 */

interface ClaimedDevice {
  endpoint: string
  p256dh: string
  auth: string
  lang: string
}

interface ClaimedPush {
  id: number
  kind: PushKind
  data: Record<string, unknown>
  tag: string
  expires_at: string
  subscriptions: ClaimedDevice[]
}

export interface VapidKeys {
  publicKey: string
  privateKey: string
}

export interface DispatchResult {
  sent: number
  failed: number
  removedDevices: number
}

const BATCH = 50
const MAX_ROUNDS = 5
const TIME_BUDGET_MS = 20_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Prénom affiché (court, sans retour à la ligne) ; « Quelqu'un » s'il manque */
function displayName(value: unknown, t: Translator): string {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
  return name || t('push.someone')
}

/** Texte et page de la notification, dans la langue de l'appareil (locale : celle du traducteur t) */
export function buildPushPayload(push: Pick<ClaimedPush, 'kind' | 'data' | 'tag'>, t: Translator, locale: Locale = DEFAULT_LOCALE): PushPayload {
  const data = push.data ?? {}
  const name = displayName(data.name, t)
  const base = { kind: push.kind, tag: push.tag, focusOnly: false, renotify: true, requireInteraction: false }

  switch (push.kind) {
    case 'call':
      return { ...base, title: t('push.callTitle'), body: t('push.callBody', { name }), url: '/discover', focusOnly: true, requireInteraction: true }
    case 'call_missed':
      // Remplace « Appel vidéo entrant » sans faire sonner une deuxième fois
      return { ...base, title: t('push.missedTitle'), body: t('push.missedBody', { name }), url: '/messages', renotify: false }
    case 'message': {
      const conversation = typeof data.conversation_id === 'string' && UUID.test(data.conversation_id) ? data.conversation_id : null
      return {
        ...base,
        title: t('push.messageTitle'),
        body: t(
          data.gift === true
            ? 'push.giftBody'
            : data.media === 'image'
              ? 'push.photoBody'
              : data.media === 'video'
                ? 'push.videoBody'
                : 'push.messageBody',
          { name }
        ),
        url: conversation ? `/messages/${conversation}` : '/messages',
      }
    }
    case 'withdrawal_paid':
      return { ...base, title: t('push.withdrawalTitle'), body: t('push.withdrawalBody'), url: '/retrait' }
    case 'level_up': {
      const level = Number.isInteger(data.level) ? Number(data.level) : null
      return {
        ...base,
        title: t('push.levelTitle'),
        body: level === null ? t('push.levelBodyShort') : t('push.levelBody', { level }),
        url: '/niveau',
      }
    }
    case 'announcement': {
      // Texte écrit par l'équipe dans Admin › Annonces : langue de l'appareil, sinon le français.
      // Toucher la notification ouvre le Profil, où la fenêtre de l'annonce s'affiche.
      const picked = pickAnnouncementText(data.body as Record<string, unknown> | undefined, locale)
      return { ...base, title: t('push.announcementTitle'), body: picked ? announcementPushBody(picked.text) : '', url: ANNOUNCEMENT_PUSH_URL }
    }
    case 'profile_reminder': {
      // Rappel de la semaine (femmes, _profile_reminder_run) : bio et/ou message d'accueil vides.
      // La toucher ouvre directement la case à remplir (la bio d'abord si les deux manquent).
      const missing = data.missing === 'bio' || data.missing === 'welcome' || data.missing === 'both' ? data.missing : 'both'
      return {
        ...base,
        title: t('push.profileReminderTitle'),
        body: t(missing === 'bio' ? 'push.profileReminderBio' : missing === 'welcome' ? 'push.profileReminderWelcome' : 'push.profileReminderBoth'),
        url: missing === 'welcome' ? PROFILE_WELCOME_PATH : PROFILE_EDIT_BIO_PATH,
        renotify: false,
      }
    }
  }
}

export async function dispatchPendingPushes(admin: AdminClient, keys: VapidKeys): Promise<DispatchResult> {
  const started = Date.now()
  const totals: DispatchResult = { sent: 0, failed: 0, removedDevices: 0 }
  const translators = new Map<Locale, Translator>()

  const localeOf = (lang: string): Locale => (isLocale(lang) ? lang : DEFAULT_LOCALE)
  const translatorFor = async (lang: string): Promise<Translator> => {
    const locale = localeOf(lang)
    let t = translators.get(locale)
    if (!t) {
      t = createTranslator(await getMessages(locale))
      translators.set(locale, t)
    }
    return t
  }

  for (let round = 0; round < MAX_ROUNDS && Date.now() - started < TIME_BUDGET_MS; round++) {
    const { data, error } = await admin.rpc('push_claim_outbox', { p_limit: BATCH })
    if (error) throw new Error(`push_claim_outbox : ${error.message}`)
    const pushes = (Array.isArray(data) ? data : []) as unknown as ClaimedPush[]
    if (pushes.length === 0) break

    const sent: number[] = []
    const failed: number[] = []
    const gone = new Set<string>()
    const errors: string[] = []

    await Promise.all(
      pushes.map(async (push) => {
        const ttl = Math.max(0, Math.floor((Date.parse(push.expires_at) - Date.now()) / 1000))
        let delivered = 0
        let toRetry = 0

        await Promise.all(
          (push.subscriptions ?? []).map(async (device) => {
            const payload = buildPushPayload(push, await translatorFor(device.lang), localeOf(device.lang))
            try {
              await sendNotification(
                { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
                JSON.stringify(payload),
                {
                  TTL: ttl,
                  urgency: push.kind === 'call' ? 'high' : 'normal',
                  timeout: 8000,
                  vapidDetails: { subject: PUSH_VAPID_SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
                }
              )
              delivered++
            } catch (err) {
              const status = err instanceof WebPushError ? err.statusCode : 0
              if (status === 404 || status === 410) {
                gone.add(device.endpoint)
              } else {
                toRetry++
                errors.push(status ? `HTTP ${status}` : err instanceof Error ? err.message.slice(0, 200) : 'erreur inconnue')
              }
            }
          })
        )

        // Arrivée sur au moins un appareil, ou plus aucun appareil valide : terminé. Sinon : nouvel essai.
        if (delivered > 0 || toRetry === 0) sent.push(push.id)
        else failed.push(push.id)
      })
    )

    const lastError = errors.at(-1) ?? null
    if (lastError) console.warn('[notifications] Envois en échec :', errors.length, lastError)

    const { data: done, error: doneError } = await admin.rpc('push_complete_outbox', {
      p_sent: sent,
      p_failed: failed,
      p_gone_endpoints: [...gone],
      p_error: lastError,
    })
    if (doneError) throw new Error(`push_complete_outbox : ${doneError.message}`)
    const counts = (done ?? {}) as { sent?: number; failed?: number; removed_devices?: number }
    totals.sent += counts.sent ?? 0
    totals.failed += counts.failed ?? 0
    totals.removedDevices += counts.removed_devices ?? 0

    if (pushes.length < BATCH) break
  }

  return totals
}
