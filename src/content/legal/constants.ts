import type { LegalDocKey } from './types'

/** Éditeur du service */
export const LEGAL_PUBLISHER_NAME = 'YGOGROUP LLC'
export const LEGAL_CONTACT_EMAIL = 'contact@livekarea.app'

/**
 * Version des textes = date de leur dernière modification (AAAA-MM-JJ).
 * Affichée sur les pages et enregistrée dans le compte quand une personne coche la case à l'inscription.
 */
export const LEGAL_VERSION = '2026-12-21'

/** Adresse de chaque page légale */
export const LEGAL_PATHS: Record<LegalDocKey, string> = {
  terms: '/legal/conditions',
  privacy: '/legal/confidentialite',
  safety: '/legal/securite',
}

export const LEGAL_DOC_KEYS: LegalDocKey[] = ['terms', 'privacy', 'safety']
