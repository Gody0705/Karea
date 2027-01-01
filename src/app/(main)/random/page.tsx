'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Coins, Loader2, Plus, Shuffle, X } from 'lucide-react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { BottomNav } from '@/components/navigation/BottomNav'
import { VideoCallRoom } from '@/components/video/VideoCallRoom'
import { fetchAgoraToken } from '@/lib/agora/token'
import { useI18n } from '@/components/i18n/I18nProvider'
import { VerificationBanner } from '@/components/verification/VerificationBanner'
import { getVerificationErrorCode, needsVerification } from '@/lib/verification'
import { configNumber } from '@/lib/currency'
import type { Profile, CallSession } from '@/types/database'
import { PUBLIC_PROFILE_COLUMNS, fetchMyProfile, mergeProfileUpdate, type PublicProfile } from '@/lib/profile/publicProfile'

/** Tarifs du Hasard, réglables dans Admin › Réglages (app_config). Aucun prix n'est écrit ici. */
const HASARD_PRICE_KEY = 'hasard_price_per_minute'
/** Forfait de départ : c'est aussi le solde minimum pour lancer le Hasard. */
const HASARD_INTRO_KEY = 'hasard_intro_price'
/** Une recherche s'arrête d'elle-même au bout de 30 secondes. */
const SEARCH_LIMIT_MS = 30_000

interface ActiveCallState {
  session: CallSession
  partner: PublicProfile
  isCaller: boolean
  token: string
  tokenExpiresAt: string
  appId: string
  channelName: string
}

interface HasardPrices {
  perMinute: number | null
  intro: number | null
}

interface MatchResult {
  success: boolean
  reason?: string
  required_tokens?: number
  session?: CallSession
  // find_random_match : prénom, photo, ville et sexe seulement
  partner?: PublicProfile
}

/** Hasard : fond flou, un cercle au milieu, un seul gros bouton « Commencer » et le prix juste en dessous. */
export default function RandomCallPage() {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [currentUser, setCurrentUser] = useState<SupabaseUser | null>(null)
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [prices, setPrices] = useState<HasardPrices>({ perMinute: null, intro: null })
  const [isLoading, setIsLoading] = useState(true)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null)

  // Références de la recherche (lues dans les minuteries et les écouteurs)
  const isSearchingRef = useRef(false)
  const searchStartTimeRef = useRef(0)
  const currentRingingSessionIdRef = useRef<string | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const performSearchRef = useRef<() => Promise<void>>(async () => {})

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 4500)
  }, [])

  const stopSearching = useCallback(() => {
    isSearchingRef.current = false
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
    retryTimerRef.current = null
    setIsSearching(false)
  }, [])

  /** Annule un appel Hasard qui sonne encore chez l'autre personne. */
  const cancelSession = useCallback(
    (sessionId: string) => {
      supabase
        .rpc('end_direct_call', { p_session_id: sessionId, p_reason: 'cancelled' })
        .then(({ error }) => {
          if (error) console.error('[hasard] Annulation impossible :', error.message)
        })
    },
    [supabase]
  )

  // 1. Chargement : moi et les tarifs du Hasard (app_config)
  useEffect(() => {
    let isMounted = true

    async function load() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!isMounted) return
        if (!user) {
          router.push('/login')
          return
        }
        setCurrentUser(user)

        const [{ data: profile }, { data: config }] = await Promise.all([
          fetchMyProfile(supabase, user.id),
          supabase.from('app_config').select('key, value').in('key', [HASARD_PRICE_KEY, HASARD_INTRO_KEY]),
        ])
        if (!isMounted) return

        const read = (key: string) => configNumber(config?.find((row) => row.key === key)?.value)
        setPrices({ perMinute: read(HASARD_PRICE_KEY), intro: read(HASARD_INTRO_KEY) })

        if (profile) {
          setMyProfile(profile)
          // En ligne et disponible dès l'arrivée sur la page
          supabase
            .from('profiles')
            .update({ status: 'online', in_call: false, last_seen_at: new Date().toISOString() })
            .eq('id', user.id)
            .then(() => {})
        }
      } catch (err) {
        console.error('[hasard] Chargement impossible :', err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    load()
    return () => {
      isMounted = false
    }
  }, [router, supabase])

  // 2. Solde à jour en direct (après un appel, un achat…)
  useEffect(() => {
    if (!currentUser) return
    const channel = supabase
      .channel(`random_profile_${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${currentUser.id}` },
        (payload) => {
          // Complète mon profil sans effacer ce que le message ne contient pas (solde lu par get_my_profile)
          if (payload.new) setMyProfile((prev) => (prev ? mergeProfileUpdate(prev, payload.new as Record<string, unknown>) : prev))
        }
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentUser, supabase])

  // 3. L'autre personne décroche pendant que la connexion vidéo se prépare
  useEffect(() => {
    if (!currentUser) return
    const channel = supabase
      .channel(`random_calls_caller_listener_${currentUser.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'call_sessions' }, async (payload) => {
        const session = payload.new as CallSession
        if (!session) return
        if (!isSearchingRef.current || currentRingingSessionIdRef.current !== session.id || session.status !== 'in_progress') return

        const partnerId = session.caller_id === currentUser.id ? session.receiver_id : session.caller_id
        const { data: partnerProfile } = await supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq('id', partnerId)
          .maybeSingle<PublicProfile>()
        if (!partnerProfile) return

        try {
          const channelName = session.channel_name || `karea_${session.id}`
          const agora = await fetchAgoraToken(supabase, channelName)
          stopSearching()
          currentRingingSessionIdRef.current = null
          setActiveCall({
            session,
            partner: partnerProfile,
            token: agora.token,
            tokenExpiresAt: agora.expiresAt,
            appId: agora.appId,
            channelName,
            isCaller: session.caller_id === currentUser.id,
          })
        } catch (tokenErr) {
          console.error('[hasard] Jeton vidéo indisponible :', tokenErr)
          showToast(t('random.videoError'))
          stopSearching()
        }
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentUser, supabase, showToast, stopSearching, t])

  // 4. Recherche d'une personne du genre opposé en ligne (nouvel essai toutes les 2 à 3 secondes, 30 secondes au plus)
  const performSearch = useCallback(async () => {
    if (!isSearchingRef.current) return
    const retry = (ms: number) => {
      if (isSearchingRef.current) retryTimerRef.current = setTimeout(() => void performSearchRef.current(), ms)
    }

    if (Date.now() - searchStartTimeRef.current >= SEARCH_LIMIT_MS) {
      stopSearching()
      currentRingingSessionIdRef.current = null
      showToast(t('random.noOne'))
      return
    }

    try {
      const { data, error } = await supabase.rpc('find_random_match')
      if (error) {
        console.error('[hasard] find_random_match :', error.message)
        if (getVerificationErrorCode(error.message) === 'self') {
          stopSearching()
          showToast(t('verification.callBlockedSelf'))
          return
        }
        retry(3000)
        return
      }

      const result = data as MatchResult
      // Recherche arrêtée pendant la réponse : on n'appelle personne
      if (!isSearchingRef.current) {
        if (result.session) cancelSession(result.session.id)
        return
      }
      if (!result.success && result.reason === 'verification_required') {
        stopSearching()
        showToast(t('verification.callBlockedSelf'))
        return
      }
      if (!result.success && result.reason === 'insufficient_balance') {
        stopSearching()
        router.push('/recharge')
        return
      }
      if (!result.success || !result.session || !result.partner) {
        retry(2000)
        return
      }

      // Personne trouvée : l'écran d'appel vidéo s'ouvre tout de suite
      const session = result.session
      currentRingingSessionIdRef.current = session.id
      try {
        const channelName = session.channel_name || `karea_${session.id}`
        const agora = await fetchAgoraToken(supabase, channelName)
        if (!isSearchingRef.current) return
        stopSearching()
        setActiveCall({
          session,
          partner: result.partner,
          isCaller: true,
          token: agora.token,
          tokenExpiresAt: agora.expiresAt,
          appId: agora.appId,
          channelName,
        })
      } catch (tokenErr) {
        console.error('[hasard] Jeton vidéo indisponible :', tokenErr)
        stopSearching()
        cancelSession(session.id)
        currentRingingSessionIdRef.current = null
        showToast(t('random.videoError'))
      }
    } catch (searchErr) {
      console.error('[hasard] Recherche impossible :', searchErr)
      retry(2000)
    }
  }, [supabase, router, showToast, stopSearching, cancelSession, t])

  useEffect(() => {
    performSearchRef.current = performSearch
  }, [performSearch])

  // En quittant la page : la recherche s'arrête et l'appel qui sonne encore est annulé
  useEffect(() => {
    return () => {
      isSearchingRef.current = false
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      const ringing = currentRingingSessionIdRef.current
      if (ringing) cancelSession(ringing)
    }
  }, [cancelSession])

  // 5. Le gros bouton : « Commencer », ou « Arrêter » pendant la recherche
  const handleStart = () => {
    if (!myProfile || !currentUser) return

    if (isSearchingRef.current) {
      stopSearching()
      const ringing = currentRingingSessionIdRef.current
      currentRingingSessionIdRef.current = null
      if (ringing) cancelSession(ringing)
      return
    }

    // Une femme doit être vérifiée pour lancer le Hasard
    if (needsVerification(myProfile)) {
      showToast(t('verification.callBlockedSelf'))
      return
    }

    // Homme : il faut au moins le forfait de départ (app_config). Sinon → boutique.
    // Si le réglage n'a pas pu être lu, la base fait le contrôle elle-même.
    if (myProfile.gender === 'male' && prices.intro !== null) {
      const balance = Math.floor(Number(myProfile.token_balance ?? 0))
      if (balance < prices.intro) {
        router.push('/recharge')
        return
      }
    }

    setToastMessage(null)
    isSearchingRef.current = true
    searchStartTimeRef.current = Date.now()
    setIsSearching(true)
    void performSearch()
  }

  // 6. Fin de l'appel : retour à l'écran du Hasard (« Commencer » relance une rencontre)
  //    L'appel est aussi marqué terminé dans la base (durée exacte, ligne « Appel vidéo » si une discussion existe).
  const handleEndCall = () => {
    const sessionId = activeCall?.session.id
    setActiveCall(null)
    if (sessionId) {
      supabase
        .rpc('end_direct_call', { p_session_id: sessionId, p_reason: 'ended' })
        .then(({ error }) => {
          if (error) console.warn('[hasard] Fin d’appel non enregistrée :', error.message)
        })
    }
  }

  if (activeCall && myProfile && currentUser) {
    return (
      <VideoCallRoom
        session={activeCall.session}
        partner={activeCall.partner}
        currentProfile={myProfile}
        isCaller={activeCall.isCaller}
        token={activeCall.token}
        tokenExpiresAt={activeCall.tokenExpiresAt}
        appId={activeCall.appId}
        channelName={activeCall.channelName}
        currentUserId={currentUser.id}
        onEndCall={handleEndCall}
      />
    )
  }

  const isMan = myProfile?.gender === 'male'
  const avatar = myProfile?.avatar_url ?? null
  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)
  const balance = Math.floor(Number(myProfile?.token_balance ?? 0))
  // Prix juste sous le bouton : ce que paie un homme (app_config) ; le Hasard est gratuit pour les femmes
  const priceLabel = !myProfile
    ? null
    : isMan
      ? prices.perMinute !== null
        ? t('random.price', { price: formatNumber(prices.perMinute) })
        : null
      : t('random.free')

  return (
    <main
      lang={locale}
      dir={dir}
      className="relative isolate mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-hidden bg-[#1b0b14] pb-[calc(4rem+env(safe-area-inset-bottom))] text-white"
    >
      {/* Fond flou : sa propre photo, ou les couleurs de Karea */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden" data-testid="random-background">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatar} alt="" className="h-full w-full scale-125 object-cover blur-2xl" />
        ) : (
          <div className="absolute inset-0 blur-3xl">
            <div className="absolute -start-20 top-16 h-80 w-80 rounded-full bg-[#FE2B72]/70" />
            <div className="absolute -end-24 bottom-24 h-96 w-96 rounded-full bg-[#FD6C5D]/60" />
          </div>
        )}
        <div className="absolute inset-0 bg-black/45" />
      </div>

      <h1 className="sr-only">{t('nav.random')}</h1>

      {/* En haut à gauche : solde de tokens et petit « + » vers la boutique (hommes) */}
      <div className="flex min-h-16 items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {isMan && (
          <button
            type="button"
            onClick={() => router.push('/recharge')}
            aria-label={t('random.balance', { count: formatNumber(balance) })}
            className="flex h-11 items-center gap-2 rounded-full bg-white/15 pe-1.5 ps-3 text-lg font-semibold backdrop-blur-md cursor-pointer touch-manipulation active:scale-95 transition-transform"
            data-testid="random-balance"
          >
            <Coins aria-hidden="true" className="h-5 w-5 text-amber-300" />
            <span data-testid="random-balance-value">{formatNumber(balance)}</span>
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#FE2B72]">
              <Plus className="h-5 w-5" strokeWidth={2.5} />
            </span>
          </button>
        )}
      </div>

      {needsVerification(myProfile) && <VerificationBanner className="mx-4" />}

      {/* Au milieu : le cercle, le gros bouton et le prix juste en dessous */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 pb-6">
        <div className="relative flex h-44 w-44 items-center justify-center" data-testid="random-circle" data-searching={isSearching}>
          {isSearching && (
            <>
              <span aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-white/70 motion-safe:animate-ping" />
              <span aria-hidden="true" className="absolute -inset-5 rounded-full border border-white/30 motion-safe:animate-pulse" />
            </>
          )}
          <div className="relative flex h-44 w-44 items-center justify-center overflow-hidden rounded-full border-4 border-white/85 bg-white/15 shadow-2xl backdrop-blur-sm">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              <Shuffle aria-hidden="true" className="h-16 w-16 text-white" strokeWidth={1.5} />
            )}
          </div>
        </div>

        <p className="min-h-7 text-lg font-medium text-white/90" role="status" data-testid="random-status">
          {isSearching ? t('random.searching') : ''}
        </p>

        <div className="flex w-full max-w-xs flex-col items-center gap-3">
          <button
            type="button"
            onClick={handleStart}
            disabled={isLoading}
            aria-busy={isLoading}
            className={`flex h-16 w-full items-center justify-center gap-2 rounded-full text-xl font-bold shadow-xl cursor-pointer touch-manipulation transition active:scale-[0.98] disabled:cursor-wait ${
              isSearching
                ? 'bg-white text-[#FE2B72]'
                : 'bg-gradient-to-r from-[#FE2B72] to-[#FD6C5D] text-white shadow-[#FE2B72]/40'
            }`}
            data-testid="random-start"
          >
            {isLoading ? (
              <Loader2 aria-label={t('random.loading')} className="h-7 w-7 animate-spin" />
            ) : isSearching ? (
              <>
                <X aria-hidden="true" className="h-6 w-6" strokeWidth={2.5} />
                {t('random.stop')}
              </>
            ) : (
              t('random.start')
            )}
          </button>
          {priceLabel && (
            <p className="text-base font-medium text-white/90" data-testid="random-price">
              {priceLabel}
            </p>
          )}
        </div>
      </div>

      {/* Message passager : en bas, au-dessus de la barre */}
      {toastMessage && (
        <div
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md"
          role="status"
          data-testid="random-toast"
        >
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3 ps-4 text-base text-slate-900 shadow-2xl">
            <span className="font-medium">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t('random.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 cursor-pointer"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <BottomNav />
    </main>
  )
}
