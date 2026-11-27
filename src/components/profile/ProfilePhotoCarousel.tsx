'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DefaultAvatar } from '@/components/photos/DefaultAvatar'

export interface CarouselSlide {
  key: string
  /** null = avatar par défaut */
  url: string | null
}

interface ProfilePhotoCarouselProps {
  slides: CarouselSlide[]
  alt: string
  noPhotoLabel: string
  previousLabel: string
  nextLabel: string
  onSlideClick?: (index: number) => void
}

/**
 * Carrousel plein cadre des photos d'un profil : balayage au doigt sur mobile
 * (défilement natif aimanté), flèches et clavier sur ordinateur, indicateurs en haut.
 */
export function ProfilePhotoCarousel({
  slides,
  alt,
  noPhotoLabel,
  previousLabel,
  nextLabel,
  onSlideClick,
}: ProfilePhotoCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const count = slides.length

  const goTo = useCallback(
    (target: number) => {
      const track = trackRef.current
      if (!track || count === 0) return
      const next = Math.max(0, Math.min(count - 1, target))
      track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' })
    },
    [count]
  )

  const handleScroll = () => {
    const track = trackRef.current
    if (!track || track.clientWidth === 0) return
    setIndex(Math.max(0, Math.min(count - 1, Math.round(Math.abs(track.scrollLeft) / track.clientWidth))))
  }

  // Le nombre de photos peut changer (photo de profil modifiée en direct) : rester dans les bornes
  useEffect(() => {
    if (index > count - 1) goTo(count - 1)
  }, [count, index, goTo])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      goTo(index + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      goTo(index - 1)
    }
  }

  return (
    <div className="relative h-full w-full" onKeyDown={handleKeyDown}>
      <div
        ref={trackRef}
        onScroll={handleScroll}
        tabIndex={0}
        aria-roledescription="carousel"
        aria-label={alt}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth [scrollbar-width:none] focus:outline-none [&::-webkit-scrollbar]:hidden"
        data-testid="profile-carousel"
      >
        {slides.map((slide, i) => (
          <div
            key={slide.key}
            className="relative h-full w-full shrink-0 snap-center snap-always"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${count}`}
          >
            {slide.url ? (
              <button
                type="button"
                onClick={() => onSlideClick?.(i)}
                className="relative block h-full w-full cursor-zoom-in"
                aria-label={`${alt} — ${i + 1} / ${count}`}
              >
                <Image
                  src={slide.url}
                  alt={i === 0 ? alt : ''}
                  fill
                  priority={i === 0}
                  sizes="(max-width: 448px) 100vw, 448px"
                  className="object-cover"
                  draggable={false}
                />
              </button>
            ) : (
              <DefaultAvatar variant="card" label={noPhotoLabel} />
            )}
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          {/* Indicateurs de position */}
          <div className="pointer-events-none absolute inset-x-3 top-2 z-10 flex gap-1" aria-hidden="true">
            {slides.map((slide, i) => (
              <span
                key={slide.key}
                className={`h-1 flex-1 rounded-full transition-colors ${i === index ? 'bg-white' : 'bg-white/35'}`}
              />
            ))}
          </div>

          {/* Flèches (souris / trackpad uniquement) */}
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            className="absolute left-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md transition-opacity hover:bg-black/65 disabled:opacity-0 cursor-pointer [@media(pointer:fine)]:flex"
            aria-label={previousLabel}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={index === count - 1}
            className="absolute right-3 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md transition-opacity hover:bg-black/65 disabled:opacity-0 cursor-pointer [@media(pointer:fine)]:flex"
            aria-label={nextLabel}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}
    </div>
  )
}
