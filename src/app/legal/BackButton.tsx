'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

/** Revient à la page précédente (ou à l'accueil si la page a été ouverte directement). */
export function BackButton() {
  const router = useRouter()

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push('/')
    }
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-300 hover:text-white px-3 py-1.5 rounded-full border border-stone-800 bg-stone-900/60 backdrop-blur-sm transition-colors cursor-pointer"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      Retour
    </button>
  )
}
