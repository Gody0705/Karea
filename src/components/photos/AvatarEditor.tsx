'use client'

import React, { useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { Camera, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { toFriendlyPhotoError, updateMainPhoto } from '@/lib/photos/profilePhotos'
import { PHOTO_ACCEPT_ATTR } from '@/lib/photos/imageProcessing'

interface AvatarEditorProps {
  userId: string
  avatarUrl: string | null
  displayName: string
  /** Dégradé du thème pour l'avatar par défaut (initiale) */
  fallbackGradient: string
  onAvatarChange: (newUrl: string) => void
}

/** Photo de profil avec bouton pour l'ajouter ou la modifier. */
export function AvatarEditor({ userId, avatarUrl, displayName, fallbackGradient, onAvatarChange }: AvatarEditorProps) {
  const supabase = useMemo(() => createClient(), [])
  const inputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setIsUploading(true)
    try {
      const newUrl = await updateMainPhoto(supabase, userId, file, avatarUrl)
      onAvatarChange(newUrl)
    } catch (err) {
      setError(toFriendlyPhotoError(err))
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <div className="relative w-20 h-20">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          className="relative w-20 h-20 rounded-full border-2 border-[var(--app-primary)] overflow-hidden shadow-md cursor-pointer disabled:cursor-wait"
          aria-label={avatarUrl ? 'Modifier ma photo de profil' : 'Ajouter une photo de profil'}
        >
          {avatarUrl ? (
            <Image src={avatarUrl} alt={displayName} fill sizes="80px" className="object-cover" />
          ) : (
            <span
              className="w-full h-full flex items-center justify-center text-2xl font-extrabold text-white"
              style={{ backgroundImage: fallbackGradient }}
            >
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}

          {isUploading && (
            <span className="absolute inset-0 bg-black/60 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-white" />
            </span>
          )}
        </button>

        <span
          className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full border-2 border-[var(--app-surface)] text-white flex items-center justify-center shadow-md pointer-events-none"
          style={{ backgroundImage: fallbackGradient }}
        >
          <Camera className="w-3.5 h-3.5" />
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
        className="text-[10px] font-bold text-[var(--app-primary)] cursor-pointer disabled:opacity-50"
      >
        {avatarUrl ? 'Modifier' : 'Ajouter une photo'}
      </button>

      {error && <p className="text-[10px] text-red-400 max-w-[140px] text-center leading-tight">{error}</p>}
    </div>
  )
}
