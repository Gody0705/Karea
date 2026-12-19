'use client'

import { useSyncExternalStore } from 'react'
import { getInstallMode, subscribeInstall, type InstallMode } from '@/lib/install'

const serverMode = (): InstallMode => 'unknown'

/** Ce que le bouton « Installer Karea » doit faire sur cet appareil (« unknown » côté serveur). */
export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribeInstall, getInstallMode, serverMode)
}
