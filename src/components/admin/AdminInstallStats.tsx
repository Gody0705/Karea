'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { adminErrorMessage, formatDate, formatNumber } from '@/lib/admin/format'
import type { AdminAppInstallStats } from '@/types/database'
import { CARD, StatTile } from './ui'

const PLATFORMS = [
  { key: 'android', label: 'Android' },
  { key: 'ios', label: 'iPhone' },
  { key: 'desktop', label: 'Ordinateur' },
] as const

const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n > 1 ? many : one}`
const genderHint = (g: { male: number; female: number }) => `${plural(g.male, 'homme', 'hommes')} · ${plural(g.female, 'femme', 'femmes')}`

/**
 * Admin › Vue d'ensemble : combien de personnes ont installé Karea (admin_app_install_stats).
 * Rechargé à chaque actualisation de la vue d'ensemble (refreshKey). Tous les chiffres viennent du serveur.
 */
export function AdminInstallStats({ refreshKey }: { refreshKey?: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [stats, setStats] = useState<AdminAppInstallStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Une actualisation qui arrive pendant la précédente l'annule (pas de réponse ancienne affichée)
    let cancelled = false
    supabase.rpc('admin_app_install_stats').then(({ data, error: rpcError }) => {
      if (cancelled) return
      if (rpcError) {
        // Fonction introuvable (PostgREST) : le SQL n'est pas encore exécuté
        const missing = rpcError.code === 'PGRST202'
        setError(missing ? 'Le SQL installations_app.sql n’est pas encore exécuté dans Supabase.' : adminErrorMessage(rpcError))
      } else {
        setStats(data)
        setError(null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  if (!stats) {
    return (
      <div className={`${CARD} p-4 text-sm text-white/60`} data-testid="install-stats">
        {error ?? 'Chargement…'}
      </div>
    )
  }

  return (
    <div className="space-y-3" data-testid="install-stats">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div data-testid="install-stats-people">
          <StatTile
            label="Personnes"
            value={formatNumber(stats.people)}
            hint={genderHint(stats.people_by_gender)}
            accent={stats.people > 0}
          />
        </div>
        {PLATFORMS.map(({ key, label }) => (
          <div key={key} data-testid={`install-stats-${key}`}>
            <StatTile label={label} value={formatNumber(stats.people_by_platform[key])} hint={genderHint(stats.people_by_platform_gender[key])} />
          </div>
        ))}
      </div>

      <div className={`${CARD} space-y-1.5 p-4 text-[11px] leading-relaxed text-white/50`} data-testid="install-stats-details">
        <p>
          <span className="font-bold text-white/80">Ces 7 derniers jours : +{plural(stats.new_people_7_days, 'personne', 'personnes')}</span>
          {' · '}
          {plural(stats.devices, 'appareil', 'appareils')} au total ({formatNumber(stats.devices_by_source.appinstalled)} vus à l’installation,{' '}
          {formatNumber(stats.devices_by_source.standalone)} à l’ouverture en mode installé)
        </p>
        <p>
          {stats.since ? `Comptage depuis le ${formatDate(stats.since)}. ` : 'Aucune installation comptée pour l’instant. '}
          Une personne qui a Karea sur deux plateformes compte dans chacune, mais une seule fois dans « Personnes ». Les installations
          faites sans compte et les désinstallations ne se voient pas.
        </p>
      </div>
      {error && <p className="text-[11px] text-red-300">{error}</p>}
    </div>
  )
}
