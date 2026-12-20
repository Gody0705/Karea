'use client'

import { useEffect } from 'react'
import { LEGAL_PATHS } from '@/content/legal/constants'

/** Anciens liens (/legal#cgu, /legal#confidentialite, /legal#securite) : ouvrent la bonne page. */
const OLD_ANCHORS: Record<string, string> = {
  '#cgu': LEGAL_PATHS.terms,
  '#confidentialite': LEGAL_PATHS.privacy,
  '#securite': LEGAL_PATHS.safety,
}

export function OldAnchorRedirect() {
  useEffect(() => {
    const follow = () => {
      const target = OLD_ANCHORS[window.location.hash]
      if (target) window.location.replace(target)
    }
    follow()
    // Lien /legal#… ouvert alors que /legal est déjà affichée : seul le « # » change
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  return null
}
