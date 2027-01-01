'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronRight, Eye, Headset, LayoutGrid, Loader2, MessageCircle, UserRound, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getSessionUser } from '@/lib/auth/currentAccount'
import { BottomNav } from '@/components/navigation/BottomNav'
import { ConversationRow } from '@/components/messaging/ConversationRow'
import { useI18n } from '@/components/i18n/I18nProvider'
import { fetchSupportWhatsapp, whatsappHref } from '@/lib/support'
import { fetchMyVisitors } from '@/lib/visitors'
import type { ConversationListItem } from '@/types/messaging'
import type { Message, ProfileVisitor } from '@/types/database'
import { PUBLIC_PROFILE_COLUMNS, type PublicProfile } from '@/lib/profile/publicProfile'

/** Nombre de petites photos montrées sur la ligne « Visiteurs » */
const VISITOR_FACES = 3

function Loading({ label }: { label: string }) {
  const { locale, dir } = useI18n()
  return (
    <div
      lang={locale}
      dir={dir}
      role="status"
      className="min-h-screen bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col items-center justify-center gap-3"
    >
      <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-[var(--app-primary)]" />
      <p className="text-base text-[var(--app-text-muted)]">{label}</p>
    </div>
  )
}

/** Messages : service client et visiteurs en haut, puis la liste simple des discussions. */
function MessagesContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const partnerParam = searchParams.get('partner')
  const supabase = useMemo(() => createClient(), [])
  const { t, locale, dir } = useI18n()

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [isMan, setIsMan] = useState(false)
  const [conversations, setConversations] = useState<ConversationListItem[]>([])
  const [visitors, setVisitors] = useState<{ faces: ProfileVisitor[]; total: number } | null>(null)
  const [supportNumber, setSupportNumber] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isCreatingConv, setIsCreatingConv] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string) => {
    setToastMessage(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastMessage(null), 4000)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    },
    []
  )

  // 1. Mes discussions : correspondant, dernier message et nombre de non-lus
  const loadConversations = useCallback(
    async (userId: string) => {
      try {
        const { data: convs, error: convsError } = await supabase
          .from('conversations')
          .select('*')
          .or(`man_id.eq.${userId},woman_id.eq.${userId}`)
          .order('updated_at', { ascending: false })

        if (convsError || !convs || convs.length === 0) {
          if (convsError) console.error('[messages] Discussions indisponibles :', convsError)
          setConversations([])
          return
        }

        const partnerIds = Array.from(new Set(convs.map((c) => (c.man_id === userId ? c.woman_id : c.man_id))))
        // Correspondants : colonnes permises seulement (jamais leur solde, leurs gains ni leur date de naissance)
        const { data: partnerProfiles } = await supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).in('id', partnerIds)
        const profileMap = new Map<string, PublicProfile>((partnerProfiles ?? []).map((p) => [p.id, p as PublicProfile]))

        const items: ConversationListItem[] = await Promise.all(
          convs.map(async (conv) => {
            const partnerId = conv.man_id === userId ? conv.woman_id : conv.man_id
            // Profil caché ou introuvable : une carte neutre, sans prénom ni photo
            const partner: PublicProfile =
              profileMap.get(partnerId) ??
              ({
                id: partnerId,
                first_name: null,
                gender: conv.man_id === userId ? 'female' : 'male',
                status: 'offline',
                in_call: false,
                last_seen_at: null,
                avatar_url: null,
              } as unknown as PublicProfile)

            const [{ data: lastMsgs }, { count: unreadCount }] = await Promise.all([
              supabase
                .from('messages')
                .select('*')
                .eq('conversation_id', conv.id)
                .order('created_at', { ascending: false })
                .limit(1),
              supabase
                .from('messages')
                .select('id', { count: 'exact', head: true })
                .eq('conversation_id', conv.id)
                .eq('receiver_id', userId)
                .eq('is_read', false),
            ])

            const lastMessage: Message | null = lastMsgs && lastMsgs.length > 0 ? lastMsgs[0] : null
            return {
              id: conv.id,
              man_id: conv.man_id,
              woman_id: conv.woman_id,
              is_unlocked_by_man: conv.is_unlocked_by_man,
              unlocked_at: conv.unlocked_at,
              partner,
              lastMessage,
              unreadCount: unreadCount || 0,
              updated_at: conv.updated_at,
            }
          })
        )

        // Le message le plus récent en haut
        const time = (item: ConversationListItem) => new Date(item.lastMessage?.created_at ?? item.updated_at).getTime()
        items.sort((a, b) => time(b) - time(a))
        setConversations(items)
      } catch (err) {
        console.error('[messages] Chargement impossible :', err)
      }
    },
    [supabase]
  )

  // 2. Démarrage : moi, ?partner=… (ouvrir une discussion), visiteurs et service client
  useEffect(() => {
    let isMounted = true
    let isLeaving = false

    async function init() {
      try {
        // Session lue sur le téléphone (partagée, sans aller-retour au serveur)
        const user = await getSessionUser(supabase)
        if (!user) {
          isLeaving = true
          router.push('/login')
          return
        }

        // Contrôle du sexe et, en même temps, les discussions, les visiteurs et le numéro du service client.
        // Sauf en venant d'un profil (« Écrire ») : le contrôle, puis la discussion s'ouvre, comme avant.
        // (Promise.resolve : la requête part tout de suite, une requête Supabase ne part qu'au moment où on l'attend)
        const genderRead = Promise.resolve(supabase.from('profiles').select('gender').eq('id', user.id).maybeSingle())
        const partnerToOpen = partnerParam && partnerParam !== user.id ? partnerParam : null
        const opensConversation = partnerToOpen !== null
        const startLists = () => {
          fetchMyVisitors(supabase, VISITOR_FACES)
            .then(({ visitors: faces, total }) => isMounted && setVisitors({ faces, total }))
            .catch((err) => console.error('[messages] Visiteurs indisponibles :', err))
          fetchSupportWhatsapp(supabase).then((digits) => isMounted && setSupportNumber(digits))
          return loadConversations(user.id)
        }
        const earlyLists = opensConversation ? null : startLists()
        // Une erreur reste traitée plus bas (await), sans avertissement « promesse rejetée » en attendant
        earlyLists?.catch(() => {})

        const { data: myProfile } = await genderRead
        if (!myProfile?.gender) {
          isLeaving = true
          router.push('/onboarding')
          return
        }
        if (!isMounted) return
        setCurrentUserId(user.id)
        setIsMan(myProfile.gender === 'male')

        // Venir d'un profil (« Écrire ») : créer ou retrouver la discussion, puis l'ouvrir
        if (partnerToOpen) {
          setIsCreatingConv(true)
          const { data: convId, error } = await supabase.rpc('get_or_create_conversation', { p_other_user_id: partnerToOpen })
          if (!error && convId) {
            router.replace(`/messages/${convId}`)
            return
          }
          if (isMounted) setIsCreatingConv(false)
        }

        await (earlyLists ?? startLists())
      } catch (err) {
        console.error('[messages] Démarrage impossible :', err)
      } finally {
        if (isMounted && !isLeaving) setIsLoading(false)
      }
    }

    init()
    return () => {
      isMounted = false
    }
  }, [loadConversations, partnerParam, router, supabase])

  // 3. Nouveaux messages et discussions en direct
  useEffect(() => {
    if (!currentUserId) return
    const channel = supabase
      .channel('messages-list-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadConversations(currentUserId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => loadConversations(currentUserId))
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentUserId, loadConversations, supabase])

  const totalUnreadCount = useMemo(() => conversations.reduce((acc, c) => acc + c.unreadCount, 0), [conversations])

  if (isLoading || isCreatingConv) {
    return <Loading label={t(isCreatingConv ? 'inbox.opening' : 'inbox.loading')} />
  }

  const formatNumber = (n: number) => new Intl.NumberFormat(locale).format(n)
  const supportIcon = <Headset aria-hidden="true" className="h-6 w-6" />
  const SUPPORT_BUTTON =
    'flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 cursor-pointer touch-manipulation active:scale-95 transition-transform'

  return (
    <main
      lang={locale}
      dir={dir}
      className="min-h-screen w-full max-w-md mx-auto bg-[var(--app-surface)] text-[var(--app-text-primary)] flex flex-col pb-[calc(5rem+env(safe-area-inset-bottom))]"
    >
      {/* En haut : le titre et l'icône du service client */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-[var(--app-surface)] px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="text-2xl font-bold">{t('inbox.title')}</h1>
        {supportNumber ? (
          <a
            href={whatsappHref(supportNumber)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('me.support')}
            title={t('me.support')}
            className={SUPPORT_BUTTON}
            data-testid="inbox-support"
          >
            {supportIcon}
          </a>
        ) : (
          <button
            type="button"
            onClick={() => showToast(t('me.supportSoon'))}
            aria-label={t('me.support')}
            title={t('me.support')}
            className={SUPPORT_BUTTON}
            data-testid="inbox-support"
          >
            {supportIcon}
          </button>
        )}
      </header>

      {/* Ligne « Visiteurs » : qui a vu mon profil */}
      <Link
        href="/messages/visitors"
        className="mx-4 mt-1 flex min-h-16 items-center gap-3 rounded-2xl bg-[var(--app-surface-subtle)] px-4 py-3 cursor-pointer touch-manipulation active:scale-[0.99] transition-transform"
        data-testid="visitors-row"
      >
        {visitors && visitors.faces.length > 0 ? (
          <span className="flex shrink-0 items-center" aria-hidden="true">
            {visitors.faces.map((v, i) => (
              <span
                key={v.visitor_id}
                className={`flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-[var(--app-surface)] ring-2 ring-[var(--app-surface-subtle)] ${i > 0 ? '-ms-3' : ''}`}
              >
                {v.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <UserRound className="h-5 w-5 text-[var(--app-text-muted)]" />
                )}
              </span>
            ))}
          </span>
        ) : (
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FE2B72]/10 text-[#FE2B72]">
            <Eye className="h-5 w-5" />
          </span>
        )}
        <span className="text-lg font-semibold">{t('inbox.visitors')}</span>
        {visitors && (
          <span className="ms-auto text-lg font-bold" data-testid="visitors-count">
            {formatNumber(visitors.total)}
          </span>
        )}
        <ChevronRight aria-hidden="true" className={`${visitors ? '' : 'ms-auto'} h-5 w-5 shrink-0 text-[var(--app-text-muted)] rtl:rotate-180`} />
      </Link>

      {/* Liste simple des discussions */}
      {conversations.length > 0 && currentUserId ? (
        <ul className="mt-3 divide-y divide-[var(--app-border-subtle)]" data-testid="conversation-list">
          {conversations.map((item) => (
            <li key={item.id}>
              <ConversationRow conversation={item} currentUserId={currentUserId} isMan={isMan} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center" data-testid="inbox-empty">
          <span aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--app-surface-subtle)] text-[var(--app-text-muted)]">
            <MessageCircle className="h-10 w-10" strokeWidth={1.5} />
          </span>
          <p className="text-lg font-semibold">{t('inbox.empty')}</p>
          <Link
            href="/discover"
            className="flex h-14 items-center gap-2 rounded-full bg-gradient-to-r from-[#FE2B72] to-[#FD6C5D] px-8 text-lg font-semibold text-white shadow-lg cursor-pointer touch-manipulation active:scale-95 transition-transform"
            data-testid="inbox-gallery"
          >
            <LayoutGrid aria-hidden="true" className="h-5 w-5" />
            {t('nav.gallery')}
          </Link>
        </div>
      )}

      {/* Message passager : en bas, au-dessus de la barre */}
      {toastMessage && (
        <div className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md" role="status" data-testid="inbox-toast">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 ps-4 text-base text-[var(--app-text-primary)] shadow-2xl">
            <span className="font-medium [overflow-wrap:anywhere]">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t('me.close')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] cursor-pointer"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <BottomNav unreadMessagesCount={totalUnreadCount} />
    </main>
  )
}

function MessagesFallback() {
  const { t } = useI18n()
  return <Loading label={t('inbox.loading')} />
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<MessagesFallback />}>
      <MessagesContent />
    </Suspense>
  )
}
