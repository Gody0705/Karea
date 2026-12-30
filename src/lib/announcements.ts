/**
 * Annonces de l'équipe Karea (supabase/sql/annonces.sql).
 * - L'Admin écrit le texte dans les 7 langues (le français est obligatoire et sert de secours) puis l'envoie.
 * - L'appli montre l'annonce une seule fois, dans une fenêtre (AnnouncementNotice), signée « L'équipe Karea ».
 * - Une notification part vers chaque personne concernée qui a un appareil abonné ; la toucher ouvre le Profil.
 * La base décide de tout (qui la reçoit, qui l'a vue) : l'appli affiche seulement ce qu'elle renvoie.
 */
import type { createClient } from '@/lib/supabase/client'
import { ACTIVE_LOCALES, getDirection, isLocale, type Direction, type Locale } from '@/lib/i18n/config'
import type { AnnouncementAudience, AnnouncementBody, MyAnnouncement } from '@/types/database'

type BrowserClient = ReturnType<typeof createClient>

/** Langues d'une annonce : celles de l'appli (même liste que _announcement_langs dans annonces.sql) */
export const ANNOUNCEMENT_LOCALES: readonly Locale[] = ACTIVE_LOCALES

/** Longueur maximale d'un texte (par langue) ; la base refuse au-delà (KAREA_ANNOUNCEMENT_TOO_LONG) */
export const ANNOUNCEMENT_MAX_LENGTH = 1000

/** Page ouverte quand on touche la notification : le Profil, là où se trouve la valeur en dollars */
export const ANNOUNCEMENT_PUSH_URL = '/profile'

/** Longueur du texte dans la notification (la fenêtre de l'appli montre le texte entier) */
const PUSH_BODY_MAX = 180

export const ANNOUNCEMENT_AUDIENCES: readonly AnnouncementAudience[] = ['female', 'male', 'all']

/** Texte à afficher : celui de la langue demandée, sinon le français. */
export function pickAnnouncementText(body: Partial<Record<string, unknown>> | null | undefined, locale: string): { text: string; locale: Locale; dir: Direction } | null {
  if (!body || typeof body !== 'object') return null
  const own = typeof body[locale] === 'string' ? (body[locale] as string).trim() : ''
  if (own && isLocale(locale)) return { text: own, locale, dir: getDirection(locale) }
  const fr = typeof body.fr === 'string' ? body.fr.trim() : ''
  return fr ? { text: fr, locale: 'fr', dir: getDirection('fr') } : null
}

/** Texte de la notification : une seule ligne, coupé à un espace avec « … » s'il est trop long. */
export function announcementPushBody(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= PUSH_BODY_MAX) return flat
  const cut = flat.slice(0, PUSH_BODY_MAX - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > PUSH_BODY_MAX * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?…-]+$/u, '')}…`
}

/** Langues sans traduction (le français s'affichera pour elles) */
export function missingAnnouncementLocales(body: Partial<AnnouncementBody>): Locale[] {
  return ANNOUNCEMENT_LOCALES.filter((code) => !(typeof body[code] === 'string' && body[code]!.trim()))
}

/** Prochaine annonce à montrer, ou null (aucune, ou base injoignable : rien ne s'affiche). */
export async function loadMyAnnouncement(supabase: BrowserClient): Promise<MyAnnouncement | null> {
  const { data, error } = await supabase.rpc('get_my_announcement')
  if (error) {
    console.warn('[annonces] Lecture impossible :', error.message)
    return null
  }
  return data && typeof data === 'object' && typeof data.id === 'string' ? data : null
}

/** « J'ai compris » : l'annonce ne revient plus sur ce compte. */
export async function markAnnouncementSeen(supabase: BrowserClient, id: string): Promise<boolean> {
  const { error } = await supabase.rpc('mark_my_announcement_seen', { p_id: id })
  if (error) {
    console.warn('[annonces] « Vue » non enregistrée :', error.message)
    return false
  }
  return true
}
