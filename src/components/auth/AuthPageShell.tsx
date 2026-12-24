import type { ReactNode } from 'react'

/** Fond des pages sans compte (mêmes couleurs et halos que la page de connexion). */
export function AuthPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#0D0B0B] text-stone-100 flex flex-col justify-center p-6 max-w-md mx-auto relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-72 h-72 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />
      <div className="relative z-10 w-full">{children}</div>
    </main>
  )
}
