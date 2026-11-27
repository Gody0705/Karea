/**
 * Centres d'intérêt proposés sur le profil. La liste doit rester identique à la contrainte
 * `profiles_interests_check` (migration 20261127120000). Les libellés sont traduits via `interests.<clé>`.
 */
export const INTERESTS = [
  { key: 'music', emoji: '🎵' },
  { key: 'dance', emoji: '💃' },
  { key: 'travel', emoji: '✈️' },
  { key: 'cooking', emoji: '🍲' },
  { key: 'sport', emoji: '🏅' },
  { key: 'football', emoji: '⚽' },
  { key: 'fitness', emoji: '💪' },
  { key: 'movies', emoji: '🎬' },
  { key: 'series', emoji: '📺' },
  { key: 'reading', emoji: '📚' },
  { key: 'fashion', emoji: '👗' },
  { key: 'beauty', emoji: '💄' },
  { key: 'art', emoji: '🎨' },
  { key: 'photography', emoji: '📷' },
  { key: 'nature', emoji: '🌿' },
  { key: 'gaming', emoji: '🎮' },
  { key: 'tech', emoji: '💻' },
  { key: 'business', emoji: '💼' },
  { key: 'spirituality', emoji: '🙏' },
  { key: 'family', emoji: '👨‍👩‍👧' },
] as const

export type InterestKey = (typeof INTERESTS)[number]['key']

export const MAX_INTERESTS = 8
export const BIO_MAX_LENGTH = 300

const KNOWN = new Set<string>(INTERESTS.map((i) => i.key))

/** Centres d'intérêt valides d'un profil (colonne absente tant que la migration n'est pas appliquée). */
export function getProfileInterests(profile: { interests?: string[] | null } | null | undefined): InterestKey[] {
  return (profile?.interests ?? []).filter((key): key is InterestKey => KNOWN.has(key))
}

export function getInterestEmoji(key: InterestKey): string {
  return INTERESTS.find((i) => i.key === key)?.emoji ?? '✨'
}
