'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Bandeau du haut de la Galerie (« Populaire / Suivis » et globe des pays), toujours visible pendant qu'on défile,
 * côté hommes et côté femmes.
 *
 * « position: sticky » ne marche pas ici : `html` et `body` ont tous les deux `overflow-x: hidden` (globals.css). Le
 * navigateur fait alors de `body` une zone de défilement qui ne défile jamais (c'est la fenêtre qui défile) : un élément
 * « sticky » n'a rien à quoi se coller. Le bandeau est donc fixé en haut de l'écran (même largeur que la page : `max-w-md`
 * centré) et un espace vide de même hauteur garde sa place dans la page, pour que rien ne saute.
 *
 * Hauteur de l'espace : mesurée sur le bandeau (un onglet peut passer sur deux lignes dans certaines langues) ; avant la
 * mesure, la hauteur habituelle (boutons de 3 rem + 0,5 rem en bas + marge du haut de l'écran, comme `pt-[max(...)]`).
 * Fond plein, sans flou : lisible sur les photos, en clair comme en sombre, et léger pour les petits téléphones.
 */
export function PinnedGalleryHeader({ children }: { children: ReactNode }) {
  const headerRef = useRef<HTMLElement>(null)
  const spacerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const header = headerRef.current
    const spacer = spacerRef.current
    if (!header || !spacer) return
    const sync = () => {
      spacer.style.height = `${header.offsetHeight}px`
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(sync)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div
        ref={spacerRef}
        aria-hidden="true"
        className="h-[calc(3.5rem+max(0.5rem,env(safe-area-inset-top)))] shrink-0"
        data-testid="gallery-header-spacer"
      />
      <header
        ref={headerRef}
        className="fixed inset-x-0 top-0 z-30 mx-auto flex w-full max-w-md items-center justify-between gap-3 bg-[var(--app-surface)] px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]"
        data-testid="gallery-header"
      >
        {children}
      </header>
    </>
  )
}
