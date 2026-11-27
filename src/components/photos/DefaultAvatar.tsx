'use client'

import { useTheme } from '@/contexts/ThemeContext'

/**
 * Avatar par défaut d'un profil sans photo : silhouette discrète sur le dégradé du thème.
 * Remplit son conteneur (qui fixe la forme : carte, cercle…) ; le conteneur doit être positionné.
 */
export function DefaultAvatar({
  label,
  variant = 'circle',
  className = '',
}: {
  label?: string
  /** circle : silhouette posée en bas (avatar rond) ; card : silhouette centrée (carte verticale, fiche) */
  variant?: 'circle' | 'card'
  className?: string
}) {
  const { currentTheme } = useTheme()

  return (
    <div
      role="img"
      aria-label={label}
      className={`absolute inset-0 overflow-hidden ${className}`}
      style={{ backgroundImage: currentTheme.buttonGradient }}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-black/20 to-black/50" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_32%,rgba(255,255,255,0.3),transparent_62%)]" />
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMax meet"
        aria-hidden="true"
        className={
          variant === 'card'
            ? 'absolute left-1/2 top-[42%] aspect-square w-[64%] max-w-[260px] -translate-x-1/2 -translate-y-1/2 text-white/30'
            : 'absolute inset-x-0 bottom-0 mx-auto h-[80%] w-[80%] text-white/30'
        }
      >
        <circle cx="50" cy="38" r="19" fill="currentColor" />
        <path d="M12 100c0-23 17-38 38-38s38 15 38 38z" fill="currentColor" />
      </svg>
    </div>
  )
}
