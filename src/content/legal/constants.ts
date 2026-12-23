import type { LegalDocKey } from './types'

/** Éditeur du service */
export const LEGAL_PUBLISHER_NAME = 'YGOGROUP LLC'
export const LEGAL_CONTACT_EMAIL = 'contact@livekarea.app'

/**
 * Version des textes = date de leur dernière modification (AAAA-MM-JJ).
 * Affichée sur les pages et enregistrée dans le compte quand une personne coche la case à l'inscription.
 */
export const LEGAL_VERSION = '2026-12-23'

/**
 * Version de la Charte des créatrices (AAAA-MM-JJ), distincte des autres pages.
 * Doit être identique à public._creator_charter_version() (supabase/sql/charte_createurs.sql). Elle est écrite dans le
 * compte avec la case de l'inscription (creator_charter_version) ; la base l'enregistre à la création du profil d'une femme.
 * Nouvelle version : la changer ici, dans charter.date des 7 langues et dans le SQL, puis ré-exécuter le SQL (les femmes
 * déjà inscrites voient alors une fois « Nos règles évoluent »). Elle ne bloque jamais les appels.
 */
export const CREATOR_CHARTER_VERSION = '2026-12-23'

/** Adresse de chaque page légale */
export const LEGAL_PATHS: Record<LegalDocKey, string> = {
  terms: '/legal/conditions',
  privacy: '/legal/confidentialite',
  safety: '/legal/securite',
  charter: '/legal/charte-createurs',
}

export const LEGAL_DOC_KEYS: LegalDocKey[] = ['terms', 'privacy', 'safety', 'charter']

/** Date de la dernière version de chaque page (sitemap) */
export const LEGAL_DOC_VERSIONS: Record<LegalDocKey, string> = {
  terms: LEGAL_VERSION,
  privacy: LEGAL_VERSION,
  safety: LEGAL_VERSION,
  charter: CREATOR_CHARTER_VERSION,
}
