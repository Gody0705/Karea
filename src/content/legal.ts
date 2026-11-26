/**
 * Conditions d'utilisation et Politique de confidentialité de Karea.
 *
 * Pour modifier le texte affiché sur la page /legal, il suffit d'éditer ce fichier.
 * Pensez à mettre à jour `LEGAL_LAST_UPDATED` à chaque changement.
 */

export type LegalBlock =
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; headers: [string, string]; rows: [string, string][] }

export interface LegalArticle {
  title: string
  blocks: LegalBlock[]
}

export interface LegalPart {
  id: string
  title: string
  intro?: string
  articles: LegalArticle[]
}

export const LEGAL_DOCUMENT_TITLE = 'Karea — Conditions d’utilisation et Politique de confidentialité'

export const LEGAL_LAST_UPDATED = '20 novembre 2026'

export const LEGAL_PUBLISHER =
  'Éditeur : ygogroup LLC, société enregistrée dans l’État du Nouveau-Mexique (États-Unis). Adresse : [adresse de la LLC aux États-Unis]. Contact : contact@livekarea.app. Site : livekarea.app'

export const LEGAL_CONTACT_EMAIL = 'contact@livekarea.app'

export const TERMS_PART: LegalPart = {
  id: 'cgu',
  title: 'Partie 1 — Conditions générales d’utilisation',
  articles: [
    {
      title: '1. Le Service',
      blocks: [
        {
          type: 'p',
          text: 'Karea est une application de rencontre et de discussion entre adultes, centrée sur l’appel vidéo. Elle permet de consulter une galerie de profils, de passer des appels vidéo payants (choisis ou au hasard), d’échanger des messages, d’offrir des cadeaux virtuels et, pour certaines utilisatrices, de percevoir une rémunération.',
        },
      ],
    },
    {
      title: '2. Conditions d’accès',
      blocks: [
        {
          type: 'p',
          text: 'Le Service est strictement réservé aux personnes de 18 ans ou plus. Karea peut demander une preuve d’âge ou d’identité à tout moment, notamment avant un retrait d’argent. Tout compte appartenant à une personne mineure est supprimé définitivement. Il vous appartient de vérifier que l’utilisation du Service est autorisée dans votre pays.',
        },
      ],
    },
    {
      title: '3. Compte utilisateur',
      blocks: [
        {
          type: 'p',
          text: 'L’inscription se fait avec un compte Google (ou Apple sur iPhone). Le genre choisi à l’inscription est définitif, car il détermine le fonctionnement du Service ; indiquer un genre inexact constitue une fraude. Le pseudo est modifiable à tout moment ; à défaut, un identifiant numérique est attribué. Les autres informations du profil sont facultatives mais doivent être exactes, et les photos doivent vous représenter. Un seul compte par personne est autorisé. Votre pays, déterminé par géolocalisation, peut être affiché sur votre profil avec son drapeau.',
        },
      ],
    },
    {
      title: '4. Vérification du profil',
      blocks: [
        {
          type: 'p',
          text: 'La vérification est facultative. Elle consiste à envoyer un selfie pris en direct, comparé manuellement à votre photo de profil, généralement sous un à deux jours. En cas de correspondance, un badge « vérifié » est ajouté. Ce badge confirme seulement que la personne correspond à sa photo.',
        },
      ],
    },
    {
      title: '5. Tokens',
      blocks: [
        {
          type: 'p',
          text: 'Les fonctionnalités payantes utilisent des tokens, monnaie virtuelle propre à Karea, achetée par packs. Les prix peuvent être affichés en monnaie locale à titre indicatif ; le paiement est effectué en dollars américains. Les paiements sont traités par des prestataires tiers (Stripe, Flutterwave ou Apple sur iPhone) ; Karea ne conserve pas vos numéros de carte. Les tokens n’ont aucune valeur en dehors du Service, ne sont ni revendables ni remboursables (sauf obligation légale ou décision de Karea), et peuvent être perdus en cas de suppression du compte pour violation des Conditions. Les tokens offerts par Karea ne sont jamais convertibles en argent.',
        },
      ],
    },
    {
      title: '6. Appels, messages et cadeaux',
      blocks: [
        {
          type: 'p',
          text: 'Appels choisis : l’appelant paie le tarif par minute affiché sur le profil appelé, selon le niveau de l’utilisatrice ; chaque minute commencée est due et l’appel s’arrête si le solde est insuffisant. Appels « Hasard » : un tarif unique et réduit s’applique, payé par l’utilisateur homme quelle que soit la personne qui lance l’appel. Messages : un utilisateur homme débloque une conversation par un paiement unique ; les utilisatrices écrivent gratuitement. Cadeaux : offerts en tokens dans la messagerie ou pendant un appel, ils sont définitifs. Karea ne garantit ni la disponibilité d’une personne ni la qualité de la connexion.',
        },
      ],
    },
    {
      title: '7. Rémunération et retraits',
      blocks: [
        {
          type: 'p',
          text: 'Les utilisatrices perçoivent une part des tokens dépensés lors des appels et cadeaux reçus ; cette part et le taux de conversion sont indiqués dans l’application. Les retraits sont possibles uniquement dans les pays et vers les moyens de paiement listés dans l’application, à partir d’un montant minimum, après les vérifications demandées et déduction des frais de transfert. Karea peut suspendre un retrait en cas de suspicion de fraude ; les gains frauduleux peuvent être annulés. Les utilisatrices sont seules responsables de leurs obligations fiscales et ne sont pas salariées de Karea.',
        },
      ],
    },
    {
      title: '8. Règles de conduite',
      blocks: [
        {
          type: 'p',
          text: 'Sont strictement interdits : la présence d’une personne de moins de 18 ans ; la nudité ou le contenu sexuel explicite ; l’enregistrement ou la capture d’un appel ; le harcèlement, les insultes, les menaces, les propos haineux ; les arnaques et demandes d’argent hors de l’application ; la prostitution ou tout contenu illégal ; les faux profils et l’usurpation d’identité ; la publicité et le spam ; la fraude sur les paiements ; le contournement d’une sanction.',
        },
      ],
    },
    {
      title: '9. Signalement, blocage et sanctions',
      blocks: [
        {
          type: 'p',
          text: 'Chaque utilisateur peut signaler une personne pendant ou après un appel, et la bloquer ; deux utilisateurs qui se sont bloqués ne se voient plus. Karea s’efforce de traiter les signalements sous 24 heures. Selon la gravité : avertissement, suspension, retrait du badge ou bannissement définitif ; au-delà de trois signalements, le dossier est examiné. Les faits graves peuvent entraîner un bannissement immédiat, étendu au numéro de téléphone et à l’appareil. En cas de fraude, les tokens et gains non retirés peuvent être annulés ; un utilisateur victime d’une arnaque avérée peut être recrédité.',
        },
      ],
    },
    {
      title: '10. Contenus des utilisateurs',
      blocks: [
        {
          type: 'p',
          text: 'Vous restez propriétaire de vos contenus et accordez à Karea une licence gratuite pour les héberger et les afficher dans le Service. Karea peut retirer tout contenu contraire aux Conditions. Ne communiquez jamais vos coordonnées bancaires et n’envoyez pas d’argent hors de l’application.',
        },
      ],
    },
    {
      title: '11. Suppression du compte',
      blocks: [
        {
          type: 'p',
          text: 'Vous pouvez supprimer votre compte depuis l’application ou en écrivant à contact@livekarea.app en indiquant le motif. Retirez vos gains avant : les tokens et gains non retirés sont perdus à la suppression.',
        },
      ],
    },
    {
      title: '12. Responsabilité',
      blocks: [
        {
          type: 'p',
          text: 'Le Service est fourni « en l’état », sans garantie de disponibilité continue. Dans les limites permises par la loi, la responsabilité de Karea est limitée au montant payé au cours des trois derniers mois. Karea n’est pas responsable des échanges ou rencontres entre utilisateurs.',
        },
      ],
    },
    {
      title: '13. Propriété intellectuelle',
      blocks: [
        {
          type: 'p',
          text: 'Le nom Karea, le logo, le design et le code appartiennent à ygogroup LLC.',
        },
      ],
    },
    {
      title: '14. Modifications et droit applicable',
      blocks: [
        {
          type: 'p',
          text: 'Karea peut modifier les Conditions et vous informera des changements importants. Les Conditions sont régies par le droit de l’État du Nouveau-Mexique, sous réserve des dispositions impératives de votre pays de résidence. En cas de litige, contactez d’abord contact@livekarea.app.',
        },
      ],
    },
  ],
}

export const PRIVACY_PART: LegalPart = {
  id: 'confidentialite',
  title: 'Partie 2 — Politique de confidentialité',
  intro:
    'Cette politique explique quelles données Karea collecte, pourquoi, avec qui elles sont partagées et combien de temps elles sont gardées. Elle s’applique à tous les utilisateurs, dans tous les pays, y compris dans l’Union européenne (RGPD).',
  articles: [
    {
      title: '1. Responsable du traitement',
      blocks: [
        {
          type: 'p',
          text: 'ygogroup LLC, [adresse de la LLC aux États-Unis]. Contact pour toute question sur vos données : contact@livekarea.app.',
        },
      ],
    },
    {
      title: '2. Données collectées',
      blocks: [
        {
          type: 'list',
          items: [
            'Compte : identifiant et adresse e-mail fournis par Google (ou Apple), genre, pseudo.',
            'Profil facultatif : photo, prénom, date de naissance, ville.',
            'Pays : uniquement le pays, déterminé par géolocalisation, pour afficher le drapeau. Aucune position précise n’est enregistrée.',
            'Vérification : le selfie envoyé pour obtenir le badge « vérifié ».',
            'Retraits : numéro de mobile money, nom du titulaire et, si demandé, pièce d’identité.',
            'Activité : historique des appels (durée, participants), tokens achetés et dépensés, cadeaux, messages, signalements et sanctions.',
            'Appareil : numéro de téléphone le cas échéant et identifiant de l’appareil, pour la sécurité et l’application des bannissements.',
            'Paiements : traités par nos prestataires. Karea ne conserve jamais vos numéros de carte.',
          ],
        },
        {
          type: 'p',
          text: 'Les appels vidéo ne sont jamais enregistrés. Ils sont transmis en direct et ne sont pas conservés.',
        },
      ],
    },
    {
      title: '3. Utilisation des données',
      blocks: [
        {
          type: 'p',
          text: 'Vos données servent à : faire fonctionner le Service (comptes, galerie, appels, messages) ; traiter les paiements et les retraits ; vérifier l’âge et les profils ; assurer la sécurité, la modération et la lutte contre la fraude ; mesurer l’efficacité de nos publicités ; respecter nos obligations légales.',
        },
        {
          type: 'p',
          text: 'Bases légales (RGPD) : l’exécution du contrat (le Service), notre intérêt légitime (sécurité, lutte contre la fraude), vos obligations légales et les nôtres, et votre consentement pour la mesure publicitaire.',
        },
      ],
    },
    {
      title: '4. Ce que voient les autres utilisateurs',
      blocks: [
        {
          type: 'p',
          text: 'Votre pseudo, vos photos, votre pays avec son drapeau, votre statut (en ligne, hors ligne, en appel), votre badge « vérifié » et, pour les utilisatrices, leur tarif par minute. Vous voyez vous-même votre historique d’appels, de tokens et de cadeaux.',
        },
      ],
    },
    {
      title: '5. Partage avec des prestataires',
      blocks: [
        {
          type: 'p',
          text: 'Karea ne vend jamais vos données. Elles sont partagées uniquement avec les prestataires nécessaires au Service :',
        },
        {
          type: 'table',
          headers: ['Prestataire', 'Rôle'],
          rows: [
            ['Supabase', 'Base de données, comptes, stockage des photos'],
            ['Agora', 'Transmission des appels vidéo en direct'],
            ['Stripe, Flutterwave, Apple', 'Paiements et retraits'],
            ['Firebase (Google)', 'Notifications'],
            ['Google Traduction', 'Traduction des messages, à votre demande'],
            ['Zoho', 'E-mails de contact'],
            ['Meta (pixel)', 'Mesure de l’efficacité publicitaire'],
          ],
        },
        {
          type: 'p',
          text: 'Ces prestataires peuvent traiter vos données hors de votre pays, notamment aux États-Unis. Nous pouvons aussi transmettre des données aux autorités lorsque la loi l’exige.',
        },
      ],
    },
    {
      title: '6. Durée de conservation',
      blocks: [
        {
          type: 'list',
          items: [
            'Messages et messages d’appel dans les conversations : supprimés automatiquement après 7 jours, sauf conversation signalée, gardée jusqu’au traitement du dossier.',
            'Selfie de vérification et données du profil : gardés tant que le compte existe.',
            'Après suppression du compte : données effacées sous 72 heures.',
            'Exception : les traces de paiements, de retraits, de signalements et de bannissements sont gardées 5 ans, pour nos obligations légales et la lutte contre la fraude.',
          ],
        },
      ],
    },
    {
      title: '7. Accès aux données',
      blocks: [
        {
          type: 'p',
          text: 'Seul l’administrateur de Karea a accès aux données des utilisateurs. Elles sont protégées par des droits d’accès et des connexions chiffrées.',
        },
      ],
    },
    {
      title: '8. Vos droits',
      blocks: [
        {
          type: 'p',
          text: 'Vous pouvez demander l’accès à vos données, leur correction, leur suppression, leur portabilité, ou vous opposer à la mesure publicitaire, en écrivant à contact@livekarea.app. Nous répondons sous 30 jours. Les utilisateurs de l’Union européenne peuvent aussi saisir l’autorité de protection des données de leur pays.',
        },
      ],
    },
    {
      title: '9. Suppression du compte',
      blocks: [
        {
          type: 'p',
          text: 'Depuis le bouton « Supprimer mon compte » dans l’application, ou par e-mail à contact@livekarea.app en indiquant le motif. Vos données sont effacées sous 72 heures, sauf les traces conservées 5 ans (article 6).',
        },
      ],
    },
    {
      title: '10. Mineurs',
      blocks: [
        {
          type: 'p',
          text: 'Karea est interdite aux moins de 18 ans. Nous supprimons immédiatement toute donnée d’une personne mineure dès que nous en avons connaissance.',
        },
      ],
    },
    {
      title: '11. Modifications',
      blocks: [
        {
          type: 'p',
          text: 'Nous pouvons modifier cette politique et vous informerons dans l’application en cas de changement important.',
        },
      ],
    },
  ],
}

export const LEGAL_PARTS: LegalPart[] = [TERMS_PART, PRIVACY_PART]
