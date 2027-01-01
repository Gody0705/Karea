'use client'

import { useState } from 'react'
import { Gift, X } from 'lucide-react'
import { BRAND_GRADIENT, FOCUS_RING } from '@/components/brand/styles'
import { useI18n } from '@/components/i18n/I18nProvider'
import { FREE_CALL_BANNER_CLOSED_KEY } from '@/lib/newMen'
import type { MyFreeCall } from '@/types/database'

function wasClosed(): boolean {
  try {
    return sessionStorage.getItem(FREE_CALL_BANNER_CLOSED_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Bandeau de la Galerie pour un nouvel homme qui a encore sa minute d'appel offerte (décidé par le serveur,
 * get_my_free_call). Disparaît dès que la minute a servi. ✕ le cache pendant cette visite seulement.
 */
export function FreeCallBanner({ freeCall, className = '' }: { freeCall: MyFreeCall | null; className?: string }) {
  const { t, locale, dir } = useI18n()
  const [closed, setClosed] = useState(wasClosed)

  if (!freeCall?.available || freeCall.minutes <= 0 || closed) return null

  const close = () => {
    try {
      sessionStorage.setItem(FREE_CALL_BANNER_CLOSED_KEY, '1')
    } catch {
      // ignoré : il reste caché jusqu'au prochain chargement
    }
    setClosed(true)
  }

  return (
    <div
      lang={locale}
      dir={dir}
      className={`rounded-2xl ${BRAND_GRADIENT} p-3.5 text-start text-white shadow-lg shadow-[#FE2B72]/25 ${className}`}
      data-testid="free-call-banner"
      data-minutes={freeCall.minutes}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20">
          <Gift aria-hidden="true" className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-base font-extrabold leading-snug" data-testid="free-call-banner-title">
            {freeCall.minutes === 1 ? t('freeCall.bannerTitleOne') : t('freeCall.bannerTitleMany', { minutes: freeCall.minutes })}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-white/90">{t('freeCall.bannerText')}</p>
        </div>
        <button
          type="button"
          onClick={close}
          aria-label={t('freeCall.bannerClose')}
          title={t('freeCall.bannerClose')}
          className={`-me-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/80 hover:text-white cursor-pointer touch-manipulation ${FOCUS_RING}`}
          data-testid="free-call-banner-close"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
    </div>
  )
}
