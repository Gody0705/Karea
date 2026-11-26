export type ThemeId = 'white-blue' | 'black-orange' | 'white-pink' | 'black-purple'

export type ThemeType = 'light' | 'dark'

export interface ThemeOption {
  id: ThemeId
  name: string
  type: ThemeType
  description: string
  primaryColor: string
  accentColor: string
  bgColor: string
  surfaceColor: string
  surfaceSubtle: string
  surfaceHover: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  borderColor: string
  borderSubtle: string
  headerBg: string
  navBg: string
  halo1: string
  halo2: string
  inputBg: string
  inputBorder: string
  cardGradient: string
  buttonGradient: string
}

export const AVAILABLE_THEMES: ThemeOption[] = [
  {
    id: 'white-blue',
    name: 'Blanc et bleu',
    type: 'light',
    description: 'Thème clair par défaut, moderne et épuré',
    primaryColor: '#2563EB',
    accentColor: '#3B82F6',
    bgColor: '#F0F4F9',
    surfaceColor: '#FFFFFF',
    surfaceSubtle: '#F1F5F9',
    surfaceHover: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#94A3B8',
    borderColor: '#E2E8F0',
    borderSubtle: '#EDF2F7',
    headerBg: 'rgba(240, 244, 249, 0.92)',
    navBg: 'rgba(255, 255, 255, 0.95)',
    halo1: 'rgba(37, 99, 235, 0.12)',
    halo2: 'rgba(59, 130, 246, 0.10)',
    inputBg: '#FFFFFF',
    inputBorder: '#CBD5E1',
    cardGradient: 'linear-gradient(to bottom, #FFFFFF, #F8FAFC)',
    buttonGradient: 'linear-gradient(to right, #2563EB, #3B82F6)',
  },
  {
    id: 'black-orange',
    name: 'Noir et orange',
    type: 'dark',
    description: 'Thème sombre chaleureux et contrasté',
    primaryColor: '#E05A47',
    accentColor: '#F59E0B',
    bgColor: '#0D0B0B',
    surfaceColor: '#181414',
    surfaceSubtle: '#221C1C',
    surfaceHover: '#2A2323',
    textPrimary: '#F5F5F4',
    textSecondary: '#A8A29E',
    textMuted: '#78716C',
    borderColor: '#2E2828',
    borderSubtle: '#242020',
    headerBg: 'rgba(13, 11, 11, 0.90)',
    navBg: 'rgba(13, 11, 11, 0.92)',
    halo1: 'rgba(224, 90, 71, 0.14)',
    halo2: 'rgba(245, 158, 11, 0.12)',
    inputBg: 'rgba(24, 20, 20, 0.95)',
    inputBorder: '#383030',
    cardGradient: 'linear-gradient(to bottom, #1E1818, #131010)',
    buttonGradient: 'linear-gradient(to right, #E05A47, #F59E0B)',
  },
  {
    id: 'white-pink',
    name: 'Blanc et rose',
    type: 'light',
    description: 'Thème clair alternatif, doux et romantique',
    primaryColor: '#EC4899',
    accentColor: '#F472B6',
    bgColor: '#FDF2F8',
    surfaceColor: '#FFFFFF',
    surfaceSubtle: '#FCE7F3',
    surfaceHover: '#FBCFE8',
    textPrimary: '#1E1B2E',
    textSecondary: '#6B5E68',
    textMuted: '#9D8C96',
    borderColor: '#FCE7F3',
    borderSubtle: '#FDF2F8',
    headerBg: 'rgba(253, 242, 248, 0.92)',
    navBg: 'rgba(255, 255, 255, 0.95)',
    halo1: 'rgba(236, 72, 153, 0.12)',
    halo2: 'rgba(244, 114, 182, 0.10)',
    inputBg: '#FFFFFF',
    inputBorder: '#F9A8D4',
    cardGradient: 'linear-gradient(to bottom, #FFFFFF, #FFF5F9)',
    buttonGradient: 'linear-gradient(to right, #EC4899, #F472B6)',
  },
  {
    id: 'black-purple',
    name: 'Noir et violet',
    type: 'dark',
    description: 'Thème sombre alternatif, mystérieux et élégant',
    primaryColor: '#8B5CF6',
    accentColor: '#A855F7',
    bgColor: '#0F0D17',
    surfaceColor: '#1A1626',
    surfaceSubtle: '#262038',
    surfaceHover: '#312947',
    textPrimary: '#F5F3FF',
    textSecondary: '#A78BFA',
    textMuted: '#7C6F99',
    borderColor: '#33274D',
    borderSubtle: '#261E38',
    headerBg: 'rgba(15, 13, 23, 0.90)',
    navBg: 'rgba(15, 13, 23, 0.92)',
    halo1: 'rgba(139, 92, 246, 0.15)',
    halo2: 'rgba(168, 85, 247, 0.12)',
    inputBg: 'rgba(26, 22, 38, 0.95)',
    inputBorder: '#473669',
    cardGradient: 'linear-gradient(to bottom, #1F1A2E, #13101D)',
    buttonGradient: 'linear-gradient(to right, #8B5CF6, #A855F7)',
  },
]

export const DEFAULT_THEME_ID: ThemeId = 'white-blue'

export function getThemeById(id: string | null | undefined): ThemeOption {
  const found = AVAILABLE_THEMES.find((t) => t.id === id)
  return found || AVAILABLE_THEMES[0]
}
