'use client'

import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

/** Revient à la page précédente (ou à l'accueil si la page a été ouverte directement). */
export function BackButton({ label }: { label: string }) {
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
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-stone-800 bg-stone-900/60 px-4 text-sm font-semibold text-stone-200 backdrop-blur-sm transition-colors hover:text-white cursor-pointer"
      data-testid="legal-back"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
      {label}
    </button>
  )
}
