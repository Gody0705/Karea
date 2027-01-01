'use client'

import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { SESSION_CHECK_DELAY_MS, getVerifiedUser } from '@/lib/auth/currentAccount'
import {
  ThemeId,
  ThemeOption,
  AVAILABLE_THEMES,
  DEFAULT_THEME_ID,
  getThemeById,
} from '@/types/theme'

interface ThemeContextType {
  currentTheme: ThemeOption
  themeId: ThemeId
  setTheme: (id: ThemeId) => Promise<void>
  availableThemes: ThemeOption[]
  isLoaded: boolean
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

const STORAGE_KEY = 'karea_theme'

function applyThemeToDOM(theme: ThemeOption) {
  if (typeof document === 'undefined') return

  const root = document.documentElement
  root.setAttribute('data-theme', theme.id)

  if (theme.type === 'dark') {
    root.classList.add('dark')
    root.classList.remove('light')
  } else {
    root.classList.add('light')
    root.classList.remove('dark')
  }

  // Inject or update dynamic CSS variables on documentElement directly
  root.style.setProperty('--app-bg', theme.bgColor)
  root.style.setProperty('--app-surface', theme.surfaceColor)
  root.style.setProperty('--app-surface-subtle', theme.surfaceSubtle)
  root.style.setProperty('--app-surface-hover', theme.surfaceHover)
  root.style.setProperty('--app-text-primary', theme.textPrimary)
  root.style.setProperty('--app-text-secondary', theme.textSecondary)
  root.style.setProperty('--app-text-muted', theme.textMuted)
  root.style.setProperty('--app-primary', theme.primaryColor)
  root.style.setProperty('--app-primary-hover', theme.accentColor)
  root.style.setProperty('--app-primary-subtle', theme.halo1)
  root.style.setProperty('--app-accent', theme.accentColor)
  root.style.setProperty('--app-border', theme.borderColor)
  root.style.setProperty('--app-border-subtle', theme.borderSubtle)
  root.style.setProperty('--app-header-bg', theme.headerBg)
  root.style.setProperty('--app-nav-bg', theme.navBg)
  root.style.setProperty('--app-halo-1', theme.halo1)
  root.style.setProperty('--app-halo-2', theme.halo2)
  root.style.setProperty('--app-input-bg', theme.inputBg)
  root.style.setProperty('--app-input-border', theme.inputBorder)
  root.style.setProperty('--app-card-gradient', theme.cardGradient)
  root.style.setProperty('--app-button-gradient', theme.buttonGradient)

  // Metatag theme-color
  let metaTheme = document.querySelector('meta[name="theme-color"]')
  if (!metaTheme) {
    metaTheme = document.createElement('meta')
    metaTheme.setAttribute('name', 'theme-color')
    document.head.appendChild(metaTheme)
  }
  metaTheme.setAttribute('content', theme.bgColor)
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME_ID)
  const [isLoaded, setIsLoaded] = useState(false)
  const supabase = useMemo(() => createClient(), [])

  const currentTheme = useMemo(() => getThemeById(themeId), [themeId])

  // Initialisation au chargement client
  useEffect(() => {
    let initialThemeId: ThemeId = DEFAULT_THEME_ID

    // 1. Lire d'abord depuis localStorage pour affichage instantané sans latence
    try {
      const localTheme = localStorage.getItem(STORAGE_KEY) as ThemeId | null
      if (localTheme && AVAILABLE_THEMES.some((t) => t.id === localTheme)) {
        initialThemeId = localTheme
      }
    } catch {
      // Ignorer si localStorage indisponible
    }

    setThemeId(initialThemeId)
    applyThemeToDOM(getThemeById(initialThemeId))
    setIsLoaded(true)

    // 2. Synchroniser avec le compte utilisateur Supabase (indépendant du type de profil).
    //    Un peu après l'ouverture, avec la vérification de session partagée avec la coquille : une demande au
    //    serveur garde la session verrouillée, elle ne doit pas retarder le premier affichage.
    async function syncWithUserAccount() {
      try {
        const user = await getVerifiedUser(supabase)

        if (!user) return

        // Récupérer le thème stocké dans les métadonnées du compte
        const userTheme = user.user_metadata?.theme as ThemeId | undefined

        if (userTheme && AVAILABLE_THEMES.some((t) => t.id === userTheme)) {
          if (userTheme !== initialThemeId) {
            setThemeId(userTheme)
            applyThemeToDOM(getThemeById(userTheme))
            try {
              localStorage.setItem(STORAGE_KEY, userTheme)
            } catch {
              // Ignorer
            }
          }
        } else if (initialThemeId) {
          // Si l'utilisateur n'a pas encore de thème enregistré dans ses métadonnées, on sauvegarde l'actuel
          await supabase.auth.updateUser({
            data: { theme: initialThemeId },
          })
        }
      } catch (err) {
        console.error('Erreur synchronisation thème avec compte utilisateur:', err)
      }
    }

    const syncTimer = setTimeout(syncWithUserAccount, SESSION_CHECK_DELAY_MS)

    // 3. Écoute des changements d'authentification (connexion / reconnexion)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        const accountTheme = session.user.user_metadata?.theme as ThemeId | undefined
        if (accountTheme && AVAILABLE_THEMES.some((t) => t.id === accountTheme)) {
          setThemeId(accountTheme)
          applyThemeToDOM(getThemeById(accountTheme))
          try {
            localStorage.setItem(STORAGE_KEY, accountTheme)
          } catch {
            // Ignorer
          }
        }
      }
    })

    return () => {
      clearTimeout(syncTimer)
      subscription.unsubscribe()
    }
  }, [supabase])

  // Changement de thème immédiat, dynamique et persistant
  const setTheme = useCallback(
    async (newId: ThemeId) => {
      if (!AVAILABLE_THEMES.some((t) => t.id === newId)) return

      const newTheme = getThemeById(newId)

      // 1. Mise à jour immédiate du state et du DOM (aucun rechargement nécessaire)
      setThemeId(newId)
      applyThemeToDOM(newTheme)

      // 2. Sauvegarde locale immédiate
      try {
        localStorage.setItem(STORAGE_KEY, newId)
      } catch {
        // Ignorer
      }

      // 3. Sauvegarde asynchrone sur le compte utilisateur Supabase
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (user) {
          await supabase.auth.updateUser({
            data: { theme: newId },
          })

          // Si une colonne `theme` existe sur `profiles`, on tente également de la mettre à jour
          try {
            await supabase
              .from('profiles')
              .update({ theme: newId } as any)
              .eq('id', user.id)
          } catch {
            // Ignorer si la colonne profiles.theme n'existe pas
          }
        }
      } catch (err) {
        console.error('Erreur sauvegarde thème sur Supabase:', err)
      }
    },
    [supabase]
  )

  const value = useMemo(
    () => ({
      currentTheme,
      themeId,
      setTheme,
      availableThemes: AVAILABLE_THEMES,
      isLoaded,
    }),
    [currentTheme, themeId, setTheme, isLoaded]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme doit être utilisé à l’intérieur d’un ThemeProvider')
  }
  return context
}
