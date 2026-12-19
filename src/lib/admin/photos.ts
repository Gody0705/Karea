import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { removeStorageFiles } from './storage'

type Client = SupabaseClient<Database>

/** Motifs proposés en un clic quand l'admin refuse une photo (un texte libre reste possible). */
export const PHOTO_REFUSAL_REASONS = ['Lingerie', 'Nudité', 'Pas sa photo']

/** La photo de profil désigne-t-elle ce fichier de la galerie (bucket `profile-photos`) ? */
export const isProfilePhotoPath = (avatarUrl: string | null | undefined, storagePath: string) =>
  !!avatarUrl && avatarUrl.split('?')[0].endsWith(`/profile-photos/${storagePath}`)

/**
 * Refuse une photo de galerie : supprimée définitivement (motif inscrit au journal), puis ses fichiers.
 * Si c'était la photo de profil, la base en désigne une autre parmi les photos restantes.
 */
export async function refuseGalleryPhoto(supabase: Client, photoId: string, reason: string): Promise<void> {
  const { data, error } = await supabase.rpc('admin_remove_photo', { p_photo_id: photoId, p_reason: reason })
  if (error) throw error
  await removeStorageFiles(supabase, { 'profile-photos': data?.paths })
}

/** Refuse la photo de profil importée d'un membre : il n'a plus de photo de profil et le fichier est supprimé. */
export async function refuseImportedAvatar(supabase: Client, userId: string, reason: string): Promise<void> {
  const { data, error } = await supabase.rpc('admin_set_profile_photo', {
    p_user_id: userId,
    p_photo_id: null,
    p_public_url: null,
    p_reason: reason,
  })
  if (error) throw error
  await removeStorageFiles(supabase, { avatars: data?.remove_avatar_paths })
}
