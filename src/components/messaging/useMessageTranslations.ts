'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '@/components/i18n/I18nProvider'
import type { Locale } from '@/lib/i18n/config'

/** Taille maximale d'un lot (la même limite que le serveur) */
const BATCH_SIZE = 50
/** Petite attente pour regrouper les messages qui apparaissent en même temps */
const BATCH_DELAY_MS = 150

/**
 * Traductions des messages reçus, dans la langue de l'appli.
 * `request(id)` demande une traduction (une seule fois par message et par langue) ;
 * `translationOf(id)` renvoie le texte traduit, ou undefined (pas de traduction : même langue,
 * DeepL indisponible, quota épuisé…). Aucune erreur n'est jamais affichée.
 */
export function useMessageTranslations(options: { onArrive?: () => void } = {}) {
  const { locale } = useI18n()
  const [texts, setTexts] = useState<Record<string, string>>({})
  const requested = useRef(new Set<string>())
  const queue = useRef<{ lang: Locale; ids: Set<string> } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { onArrive } = options
  const onArriveRef = useRef(onArrive)

  useEffect(() => {
    onArriveRef.current = onArrive
  }, [onArrive])

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  const send = useCallback(async (lang: Locale, ids: string[]) => {
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE)
      try {
        const res = await fetch('/api/messages/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: batch, lang }),
        })
        const data = res.ok ? ((await res.json()) as { translations?: Record<string, unknown> }) : null
        const found: Record<string, string> = {}
        for (const [id, text] of Object.entries(data?.translations ?? {})) {
          if (typeof text === 'string' && text.trim()) found[`${lang}:${id}`] = text
        }
        if (Object.keys(found).length > 0) {
          setTexts((prev) => ({ ...prev, ...found }))
          onArriveRef.current?.()
        }
      } catch {
        // Réseau coupé : on pourra redemander plus tard
        for (const id of batch) requested.current.delete(`${lang}:${id}`)
      }
    }
  }, [])

  const request = useCallback(
    (messageId: string) => {
      const key = `${locale}:${messageId}`
      if (requested.current.has(key)) return
      requested.current.add(key)

      if (queue.current && queue.current.lang !== locale) queue.current = null
      if (!queue.current) queue.current = { lang: locale, ids: new Set() }
      queue.current.ids.add(messageId)

      if (timer.current) return
      timer.current = setTimeout(() => {
        timer.current = null
        const current = queue.current
        queue.current = null
        if (current) void send(current.lang, [...current.ids])
      }, BATCH_DELAY_MS)
    },
    [locale, send]
  )

  const translationOf = (messageId: string | undefined) => (messageId ? texts[`${locale}:${messageId}`] : undefined)

  return { request, translationOf }
}
