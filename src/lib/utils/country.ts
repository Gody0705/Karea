/**
 * Retourne le drapeau emoji et le nom d'affichage d'un pays
 */
export function getCountryFlag(countryNameOrCode?: string | null): { flag: string; name: string } {
  if (!countryNameOrCode) {
    return { flag: '🌍', name: 'Non renseigné' }
  }

  const clean = countryNameOrCode.trim().toLowerCase()

  const countryMap: Record<string, { flag: string; name: string }> = {
    ci: { flag: '🇨🇮', name: "Côte d'Ivoire" },
    côte_d_ivoire: { flag: '🇨🇮', name: "Côte d'Ivoire" },
    "côte d'ivoire": { flag: '🇨🇮', name: "Côte d'Ivoire" },
    ivory_coast: { flag: '🇨🇮', name: "Côte d'Ivoire" },
    sn: { flag: '🇸🇳', name: 'Sénégal' },
    senegal: { flag: '🇸🇳', name: 'Sénégal' },
    sénégal: { flag: '🇸🇳', name: 'Sénégal' },
    cm: { flag: '🇨🇲', name: 'Cameroun' },
    cameroon: { flag: '🇨🇲', name: 'Cameroun' },
    cameroun: { flag: '🇨🇲', name: 'Cameroun' },
    fr: { flag: '🇫🇷', name: 'France' },
    france: { flag: '🇫🇷', name: 'France' },
    cd: { flag: '🇨🇩', name: 'RD Congo' },
    drc: { flag: '🇨🇩', name: 'RD Congo' },
    congo: { flag: '🇨🇬', name: 'Congo' },
    cg: { flag: '🇨🇬', name: 'Congo' },
    bj: { flag: '🇧🇯', name: 'Bénin' },
    benin: { flag: '🇧🇯', name: 'Bénin' },
    bénin: { flag: '🇧🇯', name: 'Bénin' },
    tg: { flag: '🇹🇬', name: 'Togo' },
    togo: { flag: '🇹🇬', name: 'Togo' },
    ga: { flag: '🇬🇦', name: 'Gabon' },
    gabon: { flag: '🇬🇦', name: 'Gabon' },
    ml: { flag: '🇲🇱', name: 'Mali' },
    mali: { flag: '🇲🇱', name: 'Mali' },
    gn: { flag: '🇬🇳', name: 'Guinée' },
    guinea: { flag: '🇬🇳', name: 'Guinée' },
    guinée: { flag: '🇬🇳', name: 'Guinée' },
    bf: { flag: '🇧🇫', name: 'Burkina Faso' },
    burkina: { flag: '🇧🇫', name: 'Burkina Faso' },
    'burkina faso': { flag: '🇧🇫', name: 'Burkina Faso' },
    ne: { flag: '🇳🇪', name: 'Niger' },
    niger: { flag: '🇳🇪', name: 'Niger' },
    be: { flag: '🇧🇪', name: 'Belgique' },
    belgique: { flag: '🇧🇪', name: 'Belgique' },
    belgium: { flag: '🇧🇪', name: 'Belgique' },
    ca: { flag: '🇨🇦', name: 'Canada' },
    canada: { flag: '🇨🇦', name: 'Canada' },
    us: { flag: '🇺🇸', name: 'États-Unis' },
    usa: { flag: '🇺🇸', name: 'États-Unis' },
    gb: { flag: '🇬🇧', name: 'Royaume-Uni' },
    uk: { flag: '🇬🇧', name: 'Royaume-Uni' },
  }

  if (countryMap[clean]) {
    return countryMap[clean]
  }

  // Si c'est un code ISO 2 lettres direct (ex: CI, SN, FR)
  if (countryNameOrCode.length === 2) {
    const code = countryNameOrCode.toUpperCase()
    const flag = code
      .split('')
      .map((char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
      .join('')
    return { flag, name: code }
  }

  return { flag: '🌍', name: countryNameOrCode }
}

/**
 * Drapeau + nom du pays dans la langue de l'utilisateur :
 * dictionnaire de l'appli (section `countries`) en priorité, puis noms fournis par le navigateur.
 */
export function getLocalizedCountry(
  countryNameOrCode: string | null | undefined,
  locale: string,
  translate?: (key: string) => string
): { flag: string; name: string } | null {
  if (!countryNameOrCode?.trim()) return null
  const info = getCountryFlag(countryNameOrCode)
  const code = countryNameOrCode.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(code)) return info

  const key = `countries.${code}`
  const fromDictionary = translate?.(key)
  if (fromDictionary && fromDictionary !== key) return { flag: info.flag, name: fromDictionary }

  try {
    const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code)
    if (name && name !== code) return { flag: info.flag, name }
  } catch {
    // Langue non prise en charge par le navigateur : nom par défaut
  }
  return info
}

/** Pays mis en avant en tête du filtre de la galerie (marchés principaux), dans cet ordre. */
export const PRIORITY_COUNTRY_CODES = ['CD', 'CM', 'CI', 'SN', 'CG', 'GA', 'MG'] as const

/** Tous les pays et territoires (codes ISO 3166-1), sans les territoires inhabités. */
export const ALL_COUNTRY_CODES = [
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BW', 'BY', 'BZ',
  'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ',
  'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ',
  'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET',
  'FI', 'FJ', 'FK', 'FM', 'FO', 'FR',
  'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GT', 'GU', 'GW', 'GY',
  'HK', 'HN', 'HR', 'HT', 'HU',
  'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT',
  'JE', 'JM', 'JO', 'JP',
  'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY',
  'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ',
  'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ',
  'OM',
  'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY',
  'QA',
  'RE', 'RO', 'RS', 'RU', 'RW',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ',
  'TC', 'TD', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ',
  'UA', 'UG', 'US', 'UY', 'UZ',
  'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU',
  'WF', 'WS',
  'YE', 'YT',
  'ZA', 'ZM', 'ZW',
] as const

const COUNTRY_CODE_SET: ReadonlySet<string> = new Set(ALL_COUNTRY_CODES)

/** Vrai pour un code de la liste des pays (« SN ») ; le code doit déjà être en majuscules. */
export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_CODE_SET.has(value)
}

/**
 * Code ISO à 2 lettres du pays enregistré sur un profil : le code lui-même (« CD »),
 * ou un ancien nom en toutes lettres (« Cameroun », « senegal »). null si inconnu.
 */
export function toCountryCode(value: string | null | undefined): string | null {
  const raw = value?.trim()
  if (!raw) return null
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase()
  const letters = Array.from(getCountryFlag(raw).flag).map((char) => (char.codePointAt(0) ?? 0) - 127397)
  return letters.length === 2 && letters.every((c) => c >= 65 && c <= 90) ? String.fromCharCode(...letters) : null
}

/** Image du drapeau d'un pays (les drapeaux emoji ne s'affichent pas sous Windows). */
export function countryFlagUrl(code: string | null | undefined): string | null {
  const upper = (code ?? '').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(upper) ? `https://flagcdn.com/${upper.toLowerCase()}.svg` : null
}

/**
 * Nom d'un pays dans la langue de l'utilisateur : dictionnaire de l'appli (section `countries`)
 * en priorité, puis noms fournis par le navigateur (en français si la langue n'est pas connue).
 */
export function countryName(code: string, locale: string, translate?: (key: string) => string): string {
  const key = `countries.${code}`
  const fromDictionary = translate?.(key)
  if (fromDictionary && fromDictionary !== key) return fromDictionary
  try {
    const name = new Intl.DisplayNames([locale, 'fr'], { type: 'region' }).of(code)
    if (name && name !== code) return name
  } catch {
    // Langue non prise en charge par le navigateur : code du pays
  }
  return code
}

/** Texte simplifié pour la recherche : minuscules, sans accents ni apostrophes. */
export function searchableText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`\-]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}
