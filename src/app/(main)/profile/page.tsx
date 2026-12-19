import { createClient } from '@/lib/supabase/server'
import { MyProfileView } from '@/components/profile/MyProfileView'

/**
 * Ma page Profil. Le bouton « Admin » dépend de is_admin(), posée ici côté serveur
 * (la même vérification que la page /admin). La page s'affiche sans attendre la réponse ;
 * en cas d'erreur, la réponse est « non » et le bouton reste caché.
 */
export default async function ProfilePage() {
  const supabase = await createClient()
  const isAdmin = Promise.resolve(supabase.rpc('is_admin')).then(
    ({ data, error }) => !error && data === true,
    () => false
  )
  return <MyProfileView isAdmin={isAdmin} />
}
