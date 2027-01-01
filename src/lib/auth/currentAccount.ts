import type { User } from '@supabase/supabase-js'
import type { createClient } from '@/lib/supabase/client'
import { fetchMyProfile } from '@/lib/profile/publicProfile'
import type { Profile } from '@/types/database'

type Client = ReturnType<typeof createClient>

/**
 * Compte connecté, partagé par toute l'appli ouverte (coquille, thème, barre du bas, Galerie, Profil, Messages).
 *
 * - Session : lue sur le téléphone (getSession), sans aller-retour au serveur, une seule fois pour tout le monde ;
 *   relue après une connexion, une déconnexion, un renouvellement de session ou une modification du compte.
 *   `getUser()` sans argument garde la session verrouillée pendant tout son aller-retour au serveur : toutes les
 *   autres requêtes attendaient derrière. Le serveur vérifie toujours la session à chaque requête de données
 *   (règles de la base) et avant chaque page (proxy) : la session lue ici sert seulement à l'affichage.
 * - Vérification par le serveur : une seule fois, lancée SESSION_CHECK_DELAY_MS après l'ouverture (la coquille et le
 *   thème la partagent). Session fermée ailleurs : Supabase l'efface de ce téléphone et envoie SIGNED_OUT (la
 *   coquille renvoie alors vers la connexion, comme avant).
 * - Profil : la lecture faite par la coquille est partagée ; une page qui en a besoin pendant qu'elle est en cours
 *   attend la même réponse, sans deuxième requête. Gardé en mémoire seulement, jamais dans le stockage du téléphone.
 */

export const SESSION_CHECK_DELAY_MS = 10_000

type ProfileRead = { data: Profile | null; error: unknown }

let sessionUser: Promise<User | null> | null = null
let verifiedUser: Promise<User | null> | null = null
let listeningTo: Client | null = null
const profileReads = new Map<string, Promise<ProfileRead>>()
const knownProfiles = new Map<string, Profile>()

function listenToAuth(supabase: Client) {
  if (listeningTo === supabase) return
  listeningTo = supabase
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'INITIAL_SESSION') return
    sessionUser = null
    verifiedUser = null
    if (event === 'SIGNED_OUT') {
      profileReads.clear()
      knownProfiles.clear()
    }
  })
}

/** Personne connectée, lue sur le téléphone (null : pas de session). Une seule lecture partagée. */
export function getSessionUser(supabase: Client): Promise<User | null> {
  listenToAuth(supabase)
  if (!sessionUser) {
    const read = supabase.auth.getSession().then(
      ({ data }) => data.session?.user ?? null,
      () => null
    )
    sessionUser = read
    // « Pas de session » n'est pas gardé : une connexion juste après est vue tout de suite
    void read.then((user) => {
      if (!user && sessionUser === read) sessionUser = null
    })
  }
  return sessionUser
}

/** Session vérifiée par le serveur (une seule demande partagée). Session fermée ailleurs : SIGNED_OUT. */
export function getVerifiedUser(supabase: Client): Promise<User | null> {
  listenToAuth(supabase)
  if (!verifiedUser) {
    const check = supabase.auth.getUser().then(
      ({ data }) => data.user ?? null,
      () => null
    )
    verifiedUser = check
    void check.then((user) => {
      if (!user && verifiedUser === check) verifiedUser = null
    })
  }
  return verifiedUser
}

/** Vérification par le serveur, lancée un peu après l'ouverture (ne retarde pas le premier affichage). */
export function scheduleSessionCheck(supabase: Client, shouldRun: () => boolean = () => true): () => void {
  const timer = setTimeout(() => {
    if (shouldRun()) void getVerifiedUser(supabase)
  }, SESSION_CHECK_DELAY_MS)
  return () => clearTimeout(timer)
}

/**
 * Mon profil complet (solde, gains, date de naissance : par get_my_profile, jamais par la table).
 * Une lecture déjà en cours pour ce compte est partagée (pas de deuxième requête).
 */
export function readMyProfile(supabase: Client, userId: string): Promise<ProfileRead> {
  const pending = profileReads.get(userId)
  if (pending) return pending
  const read: Promise<ProfileRead> = fetchMyProfile(supabase, userId).then(
    ({ data, error }) => {
      if (data) knownProfiles.set(userId, data)
      return { data, error }
    },
    (error: unknown) => ({ data: null, error })
  )
  profileReads.set(userId, read)
  void read.then(() => {
    if (profileReads.get(userId) === read) profileReads.delete(userId)
  })
  return read
}

/** Sexe du compte, déjà connu par une lecture précédente de son profil (null : pas encore lu). */
export function knownGender(userId: string): Profile['gender'] | null {
  return knownProfiles.get(userId)?.gender ?? null
}
