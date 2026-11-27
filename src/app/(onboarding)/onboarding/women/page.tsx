import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LocaleProvider } from '@/components/i18n/LocaleProvider'
import { WomenInfo } from '@/components/signup/WomenInfo'

/**
 * Écran d'information réservé aux femmes, pour celles qui ont choisi leur genre après la création du compte
 * (ex. arrivée directe sur la page de connexion). Le genre est vérifié côté serveur : les textes
 * de rémunération ne sont jamais envoyés aux autres comptes.
 */
export default async function MemberWomenInfoPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('gender')
    .eq('id', user.id)
    .maybeSingle<{ gender: string }>()

  if (!profile) redirect('/onboarding')
  if (profile.gender !== 'female') redirect('/discover')

  return (
    <LocaleProvider namespaces={['common', 'women']}>
      <WomenInfo mode="member" />
    </LocaleProvider>
  )
}
