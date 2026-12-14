import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { Ban, Clock, Mail } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getAccountStatusForDevice } from '@/lib/account'
import { DEVICE_COOKIE } from '@/lib/device'
import { getServerI18n } from '@/lib/i18n/server'
import { BlockedSignOutButton } from './BlockedSignOutButton'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerI18n()
  return { title: 'Karea', robots: { index: false, follow: false }, description: t('account.suspendedTitle') }
}

const CONTACT_EMAIL = 'contact@livekarea.app'

/** Page affichée aux comptes suspendus ou bannis : pourquoi, jusqu'à quand, comment nous contacter. */
export default async function AccountBlockedPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const cookieStore = await cookies()
  const account = await getAccountStatusForDevice(supabase, cookieStore.get(DEVICE_COOKIE)?.value)
  if (!account || account.status === 'active') redirect('/discover')
  // Appareil bloqué lors du bannissement d'un autre compte : message dédié, sans motif
  const deviceBlocked = account.device_blocked === true

  const { t, locale, dir } = await getServerI18n()
  const isBanned = account.status === 'banned'
  const until = account.until
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(account.until))
    : null

  return (
    <main
      lang={locale}
      dir={dir}
      className="flex min-h-screen w-full items-center justify-center bg-[#06050F] px-5 py-10 text-white"
    >
      <div className="w-full max-w-md space-y-6 rounded-3xl border border-white/10 bg-white/[0.03] p-6 shadow-2xl sm:p-8" data-testid="account-blocked">
        <div className="flex flex-col items-center gap-3 text-center">
          <span
            className={`flex h-16 w-16 items-center justify-center rounded-3xl ${
              isBanned ? 'bg-red-500/15 text-red-400' : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            {isBanned ? <Ban className="h-8 w-8" /> : <Clock className="h-8 w-8" />}
          </span>
          <h1 className="text-2xl font-extrabold">{deviceBlocked ? t('account.deviceBlockedTitle') : isBanned ? t('account.bannedTitle') : t('account.suspendedTitle')}</h1>
          <p className="text-sm leading-relaxed text-white/70">
            {deviceBlocked ? t('account.deviceBlockedText') : isBanned ? t('account.bannedText') : t('account.suspendedText', { date: until ?? '—' })}
          </p>
        </div>

        {!deviceBlocked && (
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/45 rtl:tracking-normal">{t('account.reasonLabel')}</p>
            <p className="mt-1.5 whitespace-pre-line text-sm text-white/90">{account.reason || t('account.noReason')}</p>
          </div>
        )}

        <p className="flex flex-wrap items-center justify-center gap-1.5 text-center text-xs text-white/55">
          <Mail className="h-3.5 w-3.5" />
          {t('account.contact')}
          <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr" className="font-semibold text-[#FD9A86] hover:underline">
            {CONTACT_EMAIL}
          </a>
        </p>

        <BlockedSignOutButton label={t('account.signOut')} />
      </div>
    </main>
  )
}
