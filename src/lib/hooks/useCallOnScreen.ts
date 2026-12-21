import { useEffect, useSyncExternalStore } from 'react'

/**
 * « Un appel est à l'écran » : appel entrant qui sonne, ou écran d'appel (lancé depuis n'importe quelle page,
 * Galerie et Hasard compris). Les fenêtres qui s'ouvrent seules (ex. « Active les notifications ») attendent
 * qu'il n'y en ait plus, et se cachent si un appel arrive pendant qu'elles sont ouvertes.
 */
let openCount = 0
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((listener) => listener())

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** À appeler dans l'écran d'appel et dans l'appel entrant : signalé tant que le composant est affiché. */
export function useMarkCallOnScreen() {
  useEffect(() => {
    openCount += 1
    emit()
    return () => {
      openCount -= 1
      emit()
    }
  }, [])
}

/** Vrai tant qu'un appel (entrant ou en cours) est affiché. */
export function useCallOnScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => openCount > 0,
    () => false
  )
}
