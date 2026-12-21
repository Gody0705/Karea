'use client'

import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Bell, BellOff, BellRing, Crown, Loader2, MessageCircle, Smartphone, Video, Wallet } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { BRAND_GRADIENT } from '@/components/brand/styles'
import { InstallGuide } from '@/components/install/InstallGuide'
import { announcePushStateChange, usePushState } from '@/components/push/usePushState'
import { enablePush, iosInstallGuideMode } from '@/lib/push/client'
import { PUSH_SETTING_KEYS, PUSH_WOMEN_ONLY, type NotificationSettings, type PushSettingKey } from '@/lib/push/config'
import type { MessageKey } from '@/lib/i18n/translate'

const TYPES: Record<PushSettingKey, { icon: ComponentType<{ className?: string }>; label: MessageKey; hint: MessageKey }> = {
  calls: { icon: Video, label: 'push.calls', hint: 'push.callsHint' },
  messages: { icon: MessageCircle, label: 'push.messages', hint: 'push.messagesHint' },
  withdrawals: { icon: Wallet, label: 'push.withdrawals', hint: 'push.withdrawalsHint' },
  levels: { icon: Crown, label: 'push.levels', hint: 'push.levelsHint' },
}

/**
 * Notifications : activation sur cet appareil (bouton, jamais sans toucher) et types reçus.
 * Les choix sont enregistrés par le serveur (set_my_notification_setting) et valent pour tous les appareils.
 * Retraits payés et nouveau niveau : seulement pour les femmes.
 */
export default function NotificationsPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()
  const pushState = usePushState()

  const [settings, setSettings] = useState<NotificationSettings | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState<PushSettingKey | null>(null)
  const [enabling, setEnabling] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) {
          router.push('/login')
          return
        }
        const { data, error } = await supabase.rpc('get_my_notification_settings')
        if (!isMounted) return
        if (error || !data) {
          console.error('[notifications] Chargement impossible :', error)
          setLoadFailed(true)
          return
        }
        setSettings(data)
        setLoadFailed(false)
      } catch (err) {
        console.error('[notifications] Chargement impossible :', err)
        if (isMounted) setLoadFailed(true)
      }
    }
    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase, attempt])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  const retry = () => {
    setLoadFailed(false)
    setAttempt((n) => n + 1)
  }

  // Appelé directement dans le toucher (Safari n'accepte la demande de permission que dans un geste)
  const enableHere = () => {
    if (enabling) return
    setEnabling(true)
    enablePush(supabase, locale)
      .then((state) => {
        if (state === 'granted') setToast(t('push.enabled'))
        else if (state === 'denied') setToast(t('push.denied'))
      })
      .catch((err) => {
        console.warn('[notifications] Activation impossible :', err instanceof Error ? err.message : err)
        setToast(t('push.error'))
      })
      .finally(() => {
        setEnabling(false)
        announcePushStateChange()
      })
  }

  const toggle = async (key: PushSettingKey) => {
    if (!settings || saving) return
    setSaving(key)
    try {
      const { data, error } = await supabase.rpc('set_my_notification_setting', { p_kind: key, p_enabled: !settings[key] })
      if (error || !data) {
        console.error('[notifications] Réglage refusé :', error)
        setToast(t('push.saveError'))
        return
      }
      setSettings(data)
      setToast(t('push.saved'))
    } catch (err) {
      console.error('[notifications] Réglage non enregistré :', err)
      setToast(t('push.saveError'))
    } finally {
      setSaving(null)
    }
  }

  const header = (
    <header className="flex items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => router.push('/profile')}
        aria-label={t('me.back')}
        className="flex h-12 w-12 items-center justify-center rounded-full text-[var(--app-text-primary)] cursor-pointer touch-manipulation active:bg-[var(--app-surface-hover)]"
        data-testid="notif-back"
      >
        <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
      </button>
      <h1 className="text-xl font-bold">{t('push.title')}</h1>
    </header>
  )

  const shell = 'min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(2rem+env(safe-area-inset-bottom))]'

  if (loadFailed) {
    return (
      <main lang={locale} dir={dir} className={shell}>
        {header}
        <div className="mx-4 mt-6 rounded-2xl bg-[var(--app-surface-subtle)] p-5 text-center" role="alert" data-testid="notif-error">
          <p className="text-base font-semibold">{t('push.loadError')}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-12 rounded-2xl bg-[var(--app-text-primary)] px-6 text-base font-bold text-[var(--app-surface)] cursor-pointer touch-manipulation"
            data-testid="notif-retry"
          >
            {t('push.retry')}
          </button>
        </div>
      </main>
    )
  }

  if (!settings) {
    return (
      <div lang={locale} dir={dir} role="status" className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3">
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
        <p className="text-base text-[var(--app-text-muted)]">{t('me.loading')}</p>
      </div>
    )
  }

  const visibleTypes = PUSH_SETTING_KEYS.filter((key) => settings.is_female || !PUSH_WOMEN_ONLY.includes(key))

  return (
    <main lang={locale} dir={dir} className={shell}>
      {header}

      {/* Cet appareil */}
      <section className="px-4 pt-2" aria-labelledby="notif-device-title" data-testid="notif-device" data-state={pushState}>
        <h2 id="notif-device-title" className="mb-2 px-1 text-base font-bold">
          {t('push.deviceTitle')}
        </h2>
        {pushState === 'ios-install' ? (
          <div className="rounded-3xl bg-[#14101F] p-5 text-white">
            <p className="flex items-start gap-2 text-lg font-bold leading-snug">
              <Smartphone aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#FF6A98]" />
              {t('push.installTitle')}
            </p>
            <p className="mt-1 text-sm text-white/70">{t('push.installText')}</p>
            <div className="mt-4">
              <InstallGuide mode={iosInstallGuideMode()} />
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--app-surface-subtle)] p-4">
            <div className="flex items-start gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  pushState === 'granted' ? 'bg-emerald-500/15 text-emerald-600' : pushState === 'denied' ? 'bg-amber-500/15 text-amber-600' : 'bg-[var(--app-border-subtle)] text-[var(--app-text-muted)]'
                }`}
              >
                {pushState === 'granted' ? <BellRing aria-hidden="true" className="h-5 w-5" /> : pushState === 'denied' ? <BellOff aria-hidden="true" className="h-5 w-5" /> : <Bell aria-hidden="true" className="h-5 w-5" />}
              </span>
              <p className={`min-w-0 flex-1 pt-2 text-base ${pushState === 'denied' ? 'font-semibold text-amber-600' : 'font-medium'}`} data-testid="notif-device-status">
                {pushState === 'granted'
                  ? t('push.deviceOn')
                  : pushState === 'denied'
                    ? t('push.deviceDenied')
                    : pushState === 'default'
                      ? t('push.deviceOff')
                      : pushState === 'unsupported'
                        ? t('push.deviceUnsupported')
                        : pushState === 'unconfigured'
                          ? t('push.deviceUnavailable')
                          : t('me.loading')}
              </p>
            </div>
            {pushState === 'default' && (
              <button
                type="button"
                onClick={enableHere}
                disabled={enabling}
                className={`mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl ${BRAND_GRADIENT} px-6 text-base font-bold text-white shadow-lg shadow-[#FE2B72]/25 cursor-pointer touch-manipulation active:scale-[0.98] disabled:opacity-70`}
                data-testid="notif-enable"
              >
                {enabling ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <Bell aria-hidden="true" className="h-5 w-5" />}
                {t('push.deviceButton')}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Ce que je reçois */}
      <section className="mt-6 px-4" aria-labelledby="notif-types-title" data-testid="notif-types">
        <h2 id="notif-types-title" className="mb-2 px-1 text-base font-bold">
          {t('push.typesTitle')}
        </h2>
        <ul className="divide-y divide-[var(--app-border-subtle)] overflow-hidden rounded-2xl bg-[var(--app-surface-subtle)]">
          {visibleTypes.map((key) => {
            const { icon: Icon, label, hint } = TYPES[key]
            const on = settings[key]
            return (
              <li key={key} className="flex items-center gap-3 px-4 py-3" data-testid={`notif-type-${key}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${on ? 'bg-[#FE2B72]/10 text-[#FE2B72]' : 'bg-[var(--app-border-subtle)] text-[var(--app-text-muted)]'}`}>
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span id={`notif-label-${key}`} className="block text-base font-semibold">
                    {t(label)}
                  </span>
                  <span className="block text-sm text-[var(--app-text-muted)]">{t(hint)}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-labelledby={`notif-label-${key}`}
                  disabled={saving !== null}
                  onClick={() => void toggle(key)}
                  className="flex h-12 w-16 shrink-0 items-center justify-center rounded-full cursor-pointer touch-manipulation disabled:cursor-wait disabled:opacity-70"
                  data-testid={`notif-switch-${key}`}
                >
                  {/* Zone de toucher de 48 px ; le rail visible fait 32 px */}
                  <span aria-hidden="true" className={`flex h-8 w-14 items-center rounded-full p-1 transition-colors ${on ? 'bg-emerald-500' : 'bg-[var(--app-border)]'}`}>
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'}`}>
                      {saving === key && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-text-muted)]" />}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 px-1 text-sm text-[var(--app-text-muted)]">{t('push.allDevices')}</p>
      </section>

      {toast && (
        <div className="fixed inset-x-4 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="notif-toast">
          <p className="rounded-2xl bg-[var(--app-text-primary)] px-4 py-3 text-center text-base font-semibold text-[var(--app-surface)] shadow-xl">{toast}</p>
        </div>
      )}
    </main>
  )
}
