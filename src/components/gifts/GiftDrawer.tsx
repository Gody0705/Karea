'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Coins, X, ChevronLeft, ChevronRight, Loader2, AlertCircle } from 'lucide-react'
import type { Gift } from '@/types/database'
import { createClient } from '@/lib/supabase/client'

// Liste locale des 24 cadeaux de secours pour affichage instantané sans latence
const FALLBACK_GIFTS: Omit<Gift, 'id' | 'created_at'>[] = [
  { name: 'Sucette', emoji: '🍭', price: 10, sort_order: 1, is_active: true },
  { name: 'Glace', emoji: '🍦', price: 20, sort_order: 2, is_active: true },
  { name: 'Bubble tea', emoji: '🧋', price: 20, sort_order: 3, is_active: true },
  { name: 'Cupcake', emoji: '🧁', price: 30, sort_order: 4, is_active: true },
  { name: 'Rose', emoji: '🌹', price: 50, sort_order: 5, is_active: true },
  { name: 'Gâteau', emoji: '🎂', price: 100, sort_order: 6, is_active: true },
  { name: 'Bisou', emoji: '💋', price: 100, sort_order: 7, is_active: true },
  { name: 'Champagne', emoji: '🥂', price: 150, sort_order: 8, is_active: true },
  { name: 'Nounours', emoji: '🧸', price: 200, sort_order: 9, is_active: true },
  { name: 'Love', emoji: '❤️', price: 300, sort_order: 10, is_active: true },
  { name: 'Feu d\'artifice', emoji: '🎆', price: 400, sort_order: 11, is_active: true },
  { name: 'Bague', emoji: '💍', price: 500, sort_order: 12, is_active: true },
  { name: 'Carrousel', emoji: '🎠', price: 800, sort_order: 13, is_active: true },
  { name: 'Couple', emoji: '💑', price: 800, sort_order: 14, is_active: true },
  { name: 'Grande roue', emoji: '🎡', price: 1000, sort_order: 15, is_active: true },
  { name: 'Robe de soirée', emoji: '👗', price: 1500, sort_order: 16, is_active: true },
  { name: 'Voiture de sport', emoji: '🏎️', price: 2000, sort_order: 17, is_active: true },
  { name: 'Yacht', emoji: '🛥️', price: 3000, sort_order: 18, is_active: true },
  { name: 'Croisière', emoji: '🚢', price: 4000, sort_order: 19, is_active: true },
  { name: 'Couronne', emoji: '👑', price: 5000, sort_order: 20, is_active: true },
  { name: 'Château', emoji: '🏰', price: 6000, sort_order: 21, is_active: true },
  { name: 'Diamant', emoji: '💎', price: 8000, sort_order: 22, is_active: true },
  { name: 'Jet privé', emoji: '🛩️', price: 10000, sort_order: 23, is_active: true },
  { name: 'Île paradisiaque', emoji: '🏝️', price: 15000, sort_order: 24, is_active: true },
]

export interface GiftDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSendGift: (gift: Gift) => Promise<void>
  currentUserBalance: number
  receiverName?: string
  isSending?: boolean
}

export const GiftDrawer: React.FC<GiftDrawerProps> = ({
  isOpen,
  onClose,
  onSendGift,
  currentUserBalance,
  receiverName = 'votre correspondante',
  isSending = false,
}) => {
  const router = useRouter()
  const supabase = createClient()
  const [gifts, setGifts] = useState<Gift[]>([])
  const [selectedGift, setSelectedGift] = useState<Gift | null>(null)
  const [currentPage, setCurrentPage] = useState(0)
  const [errorText, setErrorText] = useState<string | null>(null)
  const carouselRef = useRef<HTMLDivElement>(null)

  // 1. Chargement des cadeaux depuis Supabase
  useEffect(() => {
    let isMounted = true

    async function fetchGifts() {
      try {
        const { data, error } = await supabase
          .from('gifts')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })

        if (error) {
          console.warn('Erreur chargement cadeaux:', error.message)
          return
        }

        if (isMounted && data && data.length > 0) {
          setGifts(data as Gift[])
          if (!selectedGift) {
            setSelectedGift(data[0] as Gift)
          }
        }
      } catch (err) {
        console.error('Erreur récupération cadeaux:', err)
      }
    }

    if (isOpen) {
      fetchGifts()
    }

    return () => {
      isMounted = false
    }
  }, [isOpen, supabase])

  // Découpage en 3 pages de 8 cadeaux (4 cols x 2 rows)
  const displayedGifts = gifts.length > 0 ? gifts : (FALLBACK_GIFTS as unknown as Gift[])
  const pageSize = 8
  const totalPages = Math.ceil(displayedGifts.length / pageSize)
  const pages: Gift[][] = []

  for (let i = 0; i < displayedGifts.length; i += pageSize) {
    pages.push(displayedGifts.slice(i, i + pageSize))
  }

  // Sélection par défaut
  useEffect(() => {
    if (displayedGifts.length > 0 && !selectedGift) {
      setSelectedGift(displayedGifts[0])
    }
  }, [displayedGifts, selectedGift])

  // Navigation par swipe / scroll
  const handleScroll = () => {
    if (carouselRef.current) {
      const scrollLeft = carouselRef.current.scrollLeft
      const width = carouselRef.current.offsetWidth
      if (width > 0) {
        const pageIndex = Math.round(scrollLeft / width)
        setCurrentPage(pageIndex)
      }
    }
  }

  const scrollToPage = (pageIndex: number) => {
    if (carouselRef.current) {
      const width = carouselRef.current.offsetWidth
      carouselRef.current.scrollTo({
        left: pageIndex * width,
        behavior: 'smooth',
      })
      setCurrentPage(pageIndex)
    }
  }

  // Gestion de l'envoi
  const handleSend = async () => {
    if (!selectedGift || isSending) return

    if (currentUserBalance < selectedGift.price) {
      onClose()
      router.push('/recharge')
      return
    }

    setErrorText(null)
    try {
      await onSendGift(selectedGift)
    } catch (err: any) {
      setErrorText(err?.message || 'Erreur lors de l’envoi du cadeau.')
    }
  }

  if (!isOpen) return null

  const canAfford = selectedGift ? currentUserBalance >= selectedGift.price : false

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {/* Arrière-plan assombri */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
      />

      {/* Panneau inférieur (Drawer) */}
      <div className="relative z-10 w-full max-w-md mx-auto bg-[var(--app-surface)] border-t border-[var(--app-border)] rounded-t-3xl shadow-2xl flex flex-col max-h-[85vh] animate-in slide-in-from-bottom duration-300 text-[var(--app-text-primary)]">
        {/* Poignée de drag visuelle */}
        <div className="w-10 h-1 bg-[var(--app-border)] rounded-full mx-auto mt-2.5 mb-1" />

        {/* En-tête */}
        <div className="px-5 py-2.5 flex items-center justify-between border-b border-[var(--app-border)]">
          <div className="flex items-center gap-2">
            <span className="text-xl">🎁</span>
            <div>
              <h3 className="text-sm font-black text-[var(--app-text-primary)] tracking-wide">
                Envoyer un cadeau
              </h3>
              <p className="text-[10px] text-[var(--app-text-muted)]">
                Offrez un cadeau à <span className="text-[var(--app-text-primary)] font-semibold">{receiverName}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--app-bg)] border border-[var(--app-border)] text-[var(--app-text-muted)] hover:text-[var(--app-text-primary)] flex items-center justify-center transition-all cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Carrousel 3 pages de 8 cadeaux (4x2) */}
        <div
          ref={carouselRef}
          onScroll={handleScroll}
          className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none py-3 px-4"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {pages.map((pageItems, pageIdx) => (
            <div
              key={`page-${pageIdx}`}
              className="w-full shrink-0 snap-center grid grid-cols-4 grid-rows-2 gap-2.5"
            >
              {pageItems.map((gift) => {
                const isSelected = selectedGift?.name === gift.name
                const isAffordable = currentUserBalance >= gift.price

                return (
                  <button
                    key={gift.id || gift.name}
                    type="button"
                    onClick={() => {
                      setSelectedGift(gift)
                      setErrorText(null)
                    }}
                    className={`relative flex flex-col items-center justify-center p-2 rounded-2xl border transition-all duration-200 cursor-pointer group active:scale-95 ${
                      isSelected
                        ? 'border-[var(--app-primary)] bg-[var(--app-primary)]/15 shadow-lg shadow-[var(--app-primary)]/20 ring-1 ring-[var(--app-primary)]'
                        : 'border-[var(--app-border)] bg-[var(--app-bg)]/60 hover:bg-[var(--app-surface-hover)] hover:border-[var(--app-border-hover)]'
                    }`}
                  >
                    {/* Emoji en grand */}
                    <span className="text-3xl sm:text-4xl filter drop-shadow-md transition-transform duration-200 group-hover:scale-110">
                      {gift.emoji}
                    </span>

                    {/* Nom du cadeau */}
                    <span className="text-[10px] font-semibold text-[var(--app-text-primary)] mt-1 truncate max-w-full">
                      {gift.name}
                    </span>

                    {/* Prix en tokens */}
                    <div className="flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded-full bg-black/30 border border-[var(--app-border)]">
                      <Coins className={`w-2.5 h-2.5 ${isAffordable ? 'text-amber-400' : 'text-[var(--app-text-muted)]'}`} />
                      <span
                        className={`text-[10px] font-bold font-mono ${
                          isAffordable ? 'text-amber-400' : 'text-[var(--app-text-muted)]'
                        }`}
                      >
                        {gift.price}
                      </span>
                    </div>

                    {/* Badge sélectionné */}
                    {isSelected && (
                      <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[var(--app-primary)] border-2 border-[var(--app-surface)] flex items-center justify-center text-[8px] text-white font-black">
                        ✓
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        {/* Pagination à 3 petits points */}
        <div className="flex items-center justify-center gap-2 py-1.5">
          {Array.from({ length: totalPages }).map((_, dotIdx) => (
            <button
              key={`dot-${dotIdx}`}
              type="button"
              onClick={() => scrollToPage(dotIdx)}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                currentPage === dotIdx
                  ? 'w-6 bg-[var(--app-primary)]'
                  : 'w-1.5 bg-[var(--app-border)] hover:bg-[var(--app-text-muted)]'
              }`}
              aria-label={`Aller à la page ${dotIdx + 1}`}
            />
          ))}
        </div>

        {/* Message d'erreur de solde si insuffisant */}
        {errorText && (
          <div className="mx-4 mb-2 px-3 py-1.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-300 text-xs flex items-center gap-2 animate-in fade-in">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            <span className="text-[11px] font-medium">{errorText}</span>
          </div>
        )}

        {/* Pied de page : Solde actuel à gauche + Bouton Envoyer à droite */}
        <div className="px-5 py-3.5 border-t border-[var(--app-border)] bg-[var(--app-bg)]/80 flex items-center justify-between gap-3 safe-area-bottom">
          {/* Solde actuel de l'homme (cliquable pour recharger) */}
          <div
            onClick={() => {
              onClose()
              router.push('/recharge')
            }}
            className="flex items-center gap-2 bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-primary)]/50 px-3 py-2 rounded-2xl shadow-sm cursor-pointer transition-colors"
            title="Recharger des tokens"
          >
            <Coins className="w-4 h-4 text-amber-400" />
            <div className="flex flex-col">
              <span className="text-[9px] uppercase font-bold text-[var(--app-text-muted)] leading-none">
                Mon solde
              </span>
              <span className="text-xs font-black font-mono text-amber-400 leading-tight">
                {currentUserBalance} tokens
              </span>
            </div>
          </div>

          {/* Bouton d'envoi ou de recharge immédiate */}
          <button
            type="button"
            onClick={() => {
              if (!canAfford) {
                onClose()
                router.push('/recharge')
                return
              }
              handleSend()
            }}
            disabled={!selectedGift || isSending}
            style={
              canAfford || (!canAfford && selectedGift)
                ? { background: 'var(--app-button-gradient)' }
                : undefined
            }
            className={`flex-1 py-3 px-4 rounded-2xl font-black text-xs flex items-center justify-center gap-2 shadow-xl transition-all duration-200 cursor-pointer ${
              isSending
                ? 'bg-stone-800 text-stone-400 cursor-wait'
                : !canAfford && selectedGift
                ? 'text-white hover:scale-[1.02] active:scale-95'
                : canAfford
                ? 'text-white hover:scale-[1.02] active:scale-95'
                : 'bg-stone-800 text-stone-500 border border-stone-700 cursor-not-allowed opacity-60'
            }`}
          >
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Envoi en cours...</span>
              </>
            ) : !canAfford && selectedGift ? (
              <>
                <Coins className="w-4 h-4 text-amber-300 animate-pulse" />
                <span>Recharger pour offrir</span>
                <span className="font-mono bg-black/30 px-2 py-0.5 rounded-full text-[11px]">
                  {selectedGift.price} tokens
                </span>
              </>
            ) : selectedGift ? (
              <>
                <span>Envoyer</span>
                <span className="text-base">{selectedGift.emoji}</span>
                <span className="font-mono bg-black/30 px-2 py-0.5 rounded-full text-[11px]">
                  {selectedGift.price} tokens
                </span>
              </>
            ) : (
              <span>Choisir un cadeau</span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
