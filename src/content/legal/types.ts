/**
 * Forme des textes légaux de Karea (une copie par langue dans ce dossier : fr.ts, en.ts…).
 * Pour modifier un texte : éditer le fichier de la langue, puis mettre à jour LEGAL_VERSION
 * dans constants.ts (date affichée sur les pages et enregistrée quand une personne accepte).
 *
 * Aucun prix, taux, pourcentage ni durée réglable n'est écrit dans ces textes : ils renvoient aux pages
 * de l'appli qui les affichent. Valeurs lues dans la base (côté serveur) : {{messageDays}} (conservation des messages)
 * et {{supportWhatsapp}} (numéro WhatsApp du service client, app_config.support_whatsapp).
 */

export type LegalBlock =
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; headers: [string, string]; rows: [string, string][] }

export interface LegalArticle {
  title: string
  blocks: LegalBlock[]
}

export interface LegalDoc {
  /** Titre de la page (et de l'onglet du navigateur) */
  title: string
  /** Une phrase : description de la page (moteurs de recherche) et résumé sur la page /legal */
  summary: string
  intro?: string
  articles: LegalArticle[]
}

export interface LegalContent {
  ui: {
    back: string
    /** Contient {{date}} */
    lastUpdated: string
    /** Date de LEGAL_VERSION écrite dans la langue (ex. « 20 décembre 2026 ») */
    date: string
    /** Contient {{name}} et {{email}} */
    publisher: string
    /** Titre de la page /legal qui regroupe les trois pages */
    hubTitle: string
    /** Titre du bloc de liens vers les deux autres pages */
    otherPages: string
    /** Langues autres que le français : quelle version fait foi */
    translationNote?: string
    /**
     * Durée en jours, selon les règles de pluriel de la langue (Intl.PluralRules) ; contient {{n}}.
     * Sert à {{messageDays}} : durée de conservation des messages lue dans les réglages (app_config).
     */
    days: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
    /** Remplace {{messageDays}} si le réglage ne peut pas être lu */
    messageDaysUnknown: string
    /** Remplace {{supportWhatsapp}} si le numéro n'est pas réglé ou ne peut pas être lu (suit « au » dans le texte) */
    supportWhatsappUnknown: string
  }
  terms: LegalDoc
  privacy: LegalDoc
  safety: LegalDoc
}

export type LegalDocKey = 'terms' | 'privacy' | 'safety'
