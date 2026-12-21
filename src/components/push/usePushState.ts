'use client'

import { useSyncExternalStore } from 'react'
import { getPushState, type PushState } from '@/lib/push/client'

/** Envoyé après un changement fait dans l'appli (permission accordée, appareil abonné) */
export const PUSH_STATE_EVENT = 'karea-push-state'

function subscribe(onChange: () => void) {
  // La permission peut aussi changer dans les réglages du téléphone : relue au retour dans l'appli
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener(PUSH_STATE_EVENT, onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener(PUSH_STATE_EVENT, onChange)
  }
}

const serverState = (): PushState => 'unknown'

/** État des notifications sur cet appareil (« unknown » pendant le rendu serveur) */
export function usePushState(): PushState {
  return useSyncExternalStore(subscribe, getPushState, serverState)
}

export function announcePushStateChange() {
  window.dispatchEvent(new Event(PUSH_STATE_EVENT))
}
