import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { MyVerification } from '@/types/database'

/** Statut de vérification de l'utilisatrice connectée (sans effet pour les hommes : applicable = false). */
export function useMyVerification(enabled = true) {
  const supabase = useMemo(() => createClient(), [])
  const [verification, setVerification] = useState<MyVerification | null>(null)
  const [isLoading, setIsLoading] = useState(enabled)

  const refresh = useCallback(
    () =>
      supabase.rpc('get_my_verification').then(({ data, error }) => {
        if (error) console.error('[verification] Lecture du statut impossible :', error.message)
        else setVerification(data)
        setIsLoading(false)
      }),
    [supabase]
  )

  useEffect(() => {
    if (enabled) void refresh()
  }, [enabled, refresh])

  return { verification, isLoading, refresh }
}
