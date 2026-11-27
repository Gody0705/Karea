import { PublicProfileView } from '@/components/profile/PublicProfileView'

/** Page profil d'un membre (ouverte depuis une carte de Discover). */
export default async function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PublicProfileView key={id} profileId={id} />
}
