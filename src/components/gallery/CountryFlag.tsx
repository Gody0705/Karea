'use client'

import { useState } from 'react'
import { countryFlagUrl } from '@/lib/utils/country'

/**
 * Petit drapeau d'un pays (image : les drapeaux emoji s'affichent en lettres sous Windows).
 * `round` : drapeau dans un rond. Rien n'est affiché si l'image ne charge pas : le nom du pays reste à côté.
 */
export function CountryFlag({
  code,
  round = false,
  className = 'h-4 w-6',
}: {
  code: string | null | undefined
  round?: boolean
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const src = countryFlagUrl(code)
  if (!src || failed) return null

  return (
    // eslint-disable-next-line @next/next/no-img-element -- petite image de drapeau (CDN public)
    <img
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 object-cover ring-1 ring-black/10 ${round ? 'rounded-full' : 'rounded-[3px]'} ${className}`}
    />
  )
}
