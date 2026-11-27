'use client'

import { useState } from 'react'
import { Loader2, LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { signOutAndGoOffline } from '@/lib/auth/signOut'

export function BlockedSignOutButton({ label }: { label: string }) {
  const [isLoading, setIsLoading] = useState(false)

  return (
    <button
      type="button"
      disabled={isLoading}
      onClick={async () => {
        setIsLoading(true)
        try {
          await signOutAndGoOffline(createClient())
        } finally {
          window.location.replace('/login')
        }
      }}
      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] py-3 text-sm font-bold text-white hover:bg-white/[0.1] cursor-pointer disabled:opacity-60"
    >
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
      {label}
    </button>
  )
}
