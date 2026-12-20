'use client'

import { useEffect, useRef } from 'react'
import { Languages } from 'lucide-react'
import { useI18n } from '@/components/i18n/I18nProvider'

/**
 * Traduction d'un message reçu, affichée juste sous l'original, en plus petit.
 * La traduction n'est demandée que lorsque la bulle apparaît à l'écran (économie du quota DeepL).
 * Sans traduction (même langue, DeepL indisponible…), rien ne s'affiche.
 */
export function MessageTranslation({
  messageId,
  text,
  onVisible,
  className,
}: {
  messageId: string
  text: string | undefined
  onVisible: (messageId: string) => void
  className: string
}) {
  const { t, locale } = useI18n()
  const anchorRef = useRef<HTMLSpanElement>(null)

  // Demande la traduction quand la bulle (l'élément parent) devient visible
  useEffect(() => {
    const bubble = anchorRef.current?.parentElement
    if (!bubble) return
    if (typeof IntersectionObserver === 'undefined') {
      onVisible(messageId)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect()
        onVisible(messageId)
      }
    })
    observer.observe(bubble)
    return () => observer.disconnect()
  }, [messageId, onVisible])

  return (
    <>
      <span ref={anchorRef} hidden />
      {text && (
        // « relative » : garde le libellé invisible (sr-only) à l'intérieur de la bulle, sinon il dépasse
        // de la zone des messages et rend tout l'écran de discussion défilable
        <p lang={locale} className={`relative ${className}`} data-testid="message-translation">
          <Languages aria-hidden="true" className="me-1 inline h-3 w-3 align-[-2px] opacity-70" />
          <span className="sr-only">{t('inbox.translation')} </span>
          {text}
        </p>
      )}
    </>
  )
}
