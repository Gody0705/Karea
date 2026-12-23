import type { LegalContent } from './types'

/**
 * Textes légaux en français : version de référence (les autres langues sont des traductions).
 * {{name}}, {{email}}, {{date}}, {{messageDays}}, {{supportWhatsapp}}, {{callShare}}, {{hasardShare}}, {{giftShare}}
 * et {{withdrawalMin}} sont remplacés à l'affichage.
 */
const fr: LegalContent = {
  ui: {
    back: 'Retour',
    lastUpdated: 'Dernière mise à jour : {{date}}',
    date: '23 décembre 2026',
    publisher: 'Éditeur : {{name}}, société enregistrée aux États-Unis. Contact : {{email}}. Site : livekarea.app',
    hubTitle: 'Informations légales',
    otherPages: 'À lire aussi',
    days: { one: '{{n}} jour', other: '{{n}} jours' },
    messageDaysUnknown: 'une courte durée fixée par Karea',
    supportWhatsappUnknown: 'numéro indiqué dans l’application',
    credits: { one: '{{n}} crédit', other: '{{n}} crédits' },
    withdrawalMinNone: 'aucun',
    withdrawalMinUnknown: 'le montant indiqué dans la page Crédits',
    shareUnknown: 'la part indiquée dans l’application',
    termsCharterPart: 'Première partie : Charte des créatrices',
    termsGeneralPart: 'Deuxième partie : Conditions générales',
  },

  terms: {
    title: 'Conditions d’utilisation',
    summary: 'Les règles de Karea : Charte des créatrices, âge minimum, conduite, tokens, crédits, niveaux, tâches, parrainage, remboursements et sanctions.',
    intro:
      'En créant un compte ou en utilisant Karea, vous acceptez ces conditions. Lisez-les attentivement. Si vous n’êtes pas d’accord, n’utilisez pas Karea. Elles ont deux parties : la Charte des créatrices (première partie), pour les femmes qui reçoivent des appels, et les conditions générales (deuxième partie), pour tous les membres.',
    articles: [
      {
        title: '1. Le service',
        blocks: [
          {
            type: 'p',
            text: 'Karea est une application de rencontre et de discussion entre adultes, centrée sur l’appel vidéo. Elle est éditée par {{name}}. Elle permet de voir une galerie de profils, de passer des appels vidéo (en choisissant une personne ou au hasard), d’échanger des messages et d’offrir des cadeaux virtuels. Les femmes dont le profil est vérifié peuvent gagner des crédits et les retirer.',
          },
        ],
      },
      {
        title: '2. Réservé aux 18 ans et plus',
        blocks: [
          {
            type: 'p',
            text: 'Karea est strictement réservée aux personnes de 18 ans ou plus. À l’inscription, vous le confirmez en cochant la case « J’accepte les Conditions d’utilisation et la Charte des créatrices ». Karea peut vous demander une preuve d’âge à tout moment. Le compte d’une personne mineure est fermé définitivement. Vérifiez aussi que l’utilisation de Karea est autorisée dans votre pays.',
          },
        ],
      },
      {
        title: '3. Votre compte',
        blocks: [
          {
            type: 'list',
            items: [
              'Vous vous inscrivez avec une adresse e-mail et un mot de passe, ou avec votre compte Google.',
              'Un seul compte par personne. Vous êtes responsable de ce qui est fait avec votre compte : gardez votre mot de passe secret.',
              'Le genre choisi à l’inscription est définitif, car il détermine le fonctionnement de Karea. Indiquer un faux genre est une fraude.',
              'Votre prénom et vos photos doivent être les vôtres et être exacts. Les photos doivent vous montrer, vous.',
            ],
          },
        ],
      },
      {
        title: '4. Vérification des profils des femmes',
        blocks: [
          {
            type: 'p',
            text: 'Pour apparaître dans la galerie, recevoir des appels et gagner des crédits, une femme doit faire vérifier son profil. Elle prend un selfie en direct avec la caméra. Ce selfie est comparé automatiquement à sa photo de profil ; en cas de doute, l’équipe de Karea le contrôle. Si la vérification réussit, un badge « vérifié » s’affiche sur son profil. Changer de photo de profil retire le badge jusqu’à une nouvelle vérification. Le badge confirme seulement que la personne ressemble à sa photo : il ne garantit pas ses intentions.',
          },
        ],
      },
      {
        title: '5. Règles de conduite',
        blocks: [
          { type: 'p', text: 'Sur Karea, il est strictement interdit :' },
          {
            type: 'list',
            items: [
              'de montrer de la nudité, dans les photos, les messages ou les appels ;',
              'de publier, montrer ou demander du contenu sexuel, ou de proposer des services sexuels ;',
              'de proposer ou de rechercher un service d’escorte ou de prostitution ;',
              'd’arnaquer : demander de l’argent, faire du chantage, promettre un gain ou un investissement, inventer une urgence ;',
              'de harceler : insulter, menacer, humilier, tenir des propos haineux, insister après un refus ;',
              'de faire participer une personne de moins de 18 ans, même en arrière-plan ;',
              'd’enregistrer, de filmer ou de capturer un appel ou une conversation, et de les diffuser ;',
              'de créer un faux profil, d’utiliser les photos d’une autre personne ou de se faire passer pour quelqu’un ;',
              'de faire de la publicité, d’envoyer du spam ou d’attirer les membres vers d’autres services payants ;',
              'de tricher pour obtenir des tokens, des crédits, des récompenses de tâches ou des bonus de parrainage (faux comptes, faux appels, appels arrangés…) ;',
              'de contourner une sanction, par exemple en créant un nouveau compte.',
            ],
          },
          {
            type: 'p',
            text: 'Ces règles s’appliquent aussi pendant les appels vidéo, même s’ils ne sont pas enregistrés.',
          },
        ],
      },
      {
        title: '6. Les tokens',
        blocks: [
          {
            type: 'p',
            text: 'Les tokens sont la monnaie virtuelle de Karea. Ils servent à payer les appels vidéo et les cadeaux. Ils peuvent être achetés par packs, aux prix et avec les moyens de paiement affichés dans l’application au moment de l’achat, ou être offerts par Karea (bonus, gestes de l’équipe). Karea ne conserve jamais de numéro de carte bancaire.',
          },
          {
            type: 'list',
            items: [
              'Appel avec une personne choisie : le prix par minute est affiché sur son profil avant l’appel. Il est fixé au début de l’appel.',
              'Appel au hasard (Hasard) : le prix est affiché sur la page Hasard. Il est payé par l’homme, quelle que soit la personne qui lance l’appel.',
              'Les tokens sont débités pendant l’appel. L’appel s’arrête quand le solde ne suffit plus.',
              'Cadeaux : les hommes peuvent offrir des cadeaux aux femmes, dans les messages ou pendant un appel. Un cadeau envoyé est définitif.',
            ],
          },
          {
            type: 'p',
            text: 'Les tokens n’ont aucune valeur en dehors de Karea. Ils ne peuvent être ni revendus, ni transférés à une autre personne, ni échangés contre de l’argent.',
          },
        ],
      },
      {
        title: '7. Les crédits des femmes et les retraits',
        blocks: [
          {
            type: 'p',
            text: 'Une femme vérifiée reçoit des crédits quand on l’appelle et quand on lui offre des cadeaux. La part qu’elle reçoit et la valeur des crédits au moment du retrait sont affichées dans l’application.',
          },
          {
            type: 'list',
            items: [
              'Les retraits se font vers les moyens proposés dans l’application (par exemple Mobile Money). Un montant minimum peut s’appliquer.',
              'Les crédits demandés sont retirés du solde dès la demande. L’équipe de Karea vérifie la demande puis effectue le paiement.',
              'Si une demande est refusée, les crédits sont rendus.',
              'Karea peut bloquer ou refuser un retrait en cas de soupçon de fraude, et annuler les crédits obtenus en trichant.',
              'Les femmes ne sont pas salariées de Karea. Chacune est responsable de déclarer ses revenus si la loi de son pays l’exige.',
            ],
          },
        ],
      },
      {
        title: '8. Les niveaux',
        blocks: [
          {
            type: 'list',
            items: [
              'Le niveau d’une femme est calculé automatiquement d’après les crédits gagnés pendant la semaine en cours ou la semaine précédente (du lundi au dimanche, heure de Kinshasa).',
              'Chaque niveau débloque un prix maximum par minute. Elle choisit elle-même son prix parmi ceux de ses niveaux atteints et peut le changer quand elle veut.',
              'Le niveau ne peut pas baisser de plus d’un niveau par semaine.',
              'Karea peut, à titre exceptionnel, garantir un niveau minimum à une femme pendant une période limitée.',
              'Les niveaux, les crédits nécessaires et les prix sont affichés sur la page Niveau de l’application et peuvent évoluer.',
            ],
          },
        ],
      },
      {
        title: '9. Les tâches',
        blocks: [
          {
            type: 'p',
            text: 'Les femmes vérifiées peuvent accomplir des tâches quotidiennes ou hebdomadaires (temps en ligne, appels, réponses aux messages, crédits de la semaine). Les objectifs et les récompenses sont affichés sur la page Tâches. Une récompense se réclame une seule fois par jour ou par semaine et s’ajoute aux crédits. Elle ne compte ni pour le niveau ni pour les autres tâches. Karea peut annuler une récompense obtenue en trichant.',
          },
        ],
      },
      {
        title: '10. Le parrainage',
        blocks: [
          {
            type: 'list',
            items: [
              'Chaque femme vérifiée a un code et un lien d’invitation, sur la page Inviter.',
              'Le code se saisit seulement à l’inscription. Une personne n’a qu’une seule marraine et ne peut pas se parrainer elle-même.',
              'Le parrainage compte quand la nouvelle inscrite (la filleule) a fait vérifier son profil.',
              'Pendant une durée limitée, la marraine reçoit un bonus égal à un pourcentage des gains de sa filleule. Ce bonus est payé par Karea : il ne réduit pas les gains de la filleule. La durée et le pourcentage sont affichés sur la page Inviter.',
              'Pas de bonus si la marraine est bannie ou n’est plus vérifiée. Les bonus obtenus en trichant (faux comptes, comptes arrangés) sont annulés.',
            ],
          },
        ],
      },
      {
        title: '11. Notes et badges',
        blocks: [
          {
            type: 'p',
            text: 'Après un appel vidéo, l’homme peut noter la femme et lui attribuer des badges. Une note ne peut plus être modifiée. La femme ne voit jamais qui l’a notée, et rien n’est affiché avant un nombre minimum de notes. Le badge « Choisie par Karea » est une sélection de l’équipe : ce n’est pas une note et il ne compte pas dans la moyenne.',
          },
        ],
      },
      {
        title: '12. Remboursements',
        blocks: [
          {
            type: 'list',
            items: [
              'Les tokens déjà utilisés (appels, cadeaux) ne sont pas remboursables.',
              'Les tokens achetés et non utilisés ne sont pas remboursables, sauf si la loi de votre pays l’impose.',
              'En cas d’erreur technique (paiement débité sans tokens reçus, paiement en double, tokens débités à cause d’une panne de Karea), écrivez à {{email}} dans les 30 jours avec les détails. Après vérification, Karea recrédite les tokens ou rembourse le paiement.',
              'Si vous êtes victime d’une arnaque prouvée sur Karea, l’équipe peut décider de vous recréditer.',
              'Les tokens offerts par Karea ne sont jamais remboursables ni échangeables contre de l’argent.',
            ],
          },
        ],
      },
      {
        title: '13. Signalements',
        blocks: [
          {
            type: 'p',
            text: 'Vous pouvez signaler une personne pendant un appel, juste après un appel ou depuis son profil, avec le bouton « Signaler ». Votre signalement est confidentiel : la personne ne sait pas qui l’a signalée. L’équipe de Karea examine chaque signalement et peut lire la conversation concernée. Une conversation signalée est gardée jusqu’au traitement du signalement. Les faux signalements faits pour nuire sont interdits.',
          },
        ],
      },
      {
        title: '14. Suspension et fermeture des comptes',
        blocks: [
          {
            type: 'list',
            items: [
              'Si vous ne respectez pas ces conditions, Karea peut, selon la gravité : supprimer un contenu ou une photo, retirer un badge, suspendre le compte pour une durée limitée, ou le bannir définitivement.',
              'Les faits graves (mineur, contenu sexuel, arnaque, menaces) peuvent entraîner un bannissement immédiat et sans avertissement.',
              'Un bannissement peut aussi bloquer les appareils et le numéro de téléphone utilisés, pour empêcher la création d’un nouveau compte.',
              'Un compte suspendu ou banni voit le motif et, pour une suspension, sa date de fin. Il peut contester en écrivant à {{email}}.',
              'Pendant une suspension ou après un bannissement, les retraits sont impossibles. Les tokens et crédits obtenus par fraude peuvent être annulés.',
            ],
          },
        ],
      },
      {
        title: '15. Suppression de votre compte',
        blocks: [
          {
            type: 'p',
            text: 'Vous pouvez demander la suppression de votre compte à tout moment en écrivant à {{email}} depuis l’adresse e-mail de votre compte. L’équipe le supprime dans un délai de 30 jours au plus. Retirez vos crédits avant : les tokens et crédits restants sont perdus à la suppression, qui est définitive.',
          },
        ],
      },
      {
        title: '16. Vos contenus',
        blocks: [
          {
            type: 'p',
            text: 'Vous restez propriétaire de vos photos et de vos messages. Vous autorisez Karea à les héberger et à les afficher dans l’application, gratuitement, tant que votre compte existe. Karea peut retirer tout contenu contraire à ces conditions.',
          },
        ],
      },
      {
        title: '17. Responsabilité',
        blocks: [
          {
            type: 'p',
            text: 'Karea est fourni tel quel, sans garantie que le service soit toujours disponible ou sans panne. Karea ne garantit ni la disponibilité d’une personne ni la qualité de la connexion. Karea n’est pas responsable de ce que les membres se disent ou font entre eux, ni de l’argent envoyé à un membre en dehors de l’application. Dans les limites permises par la loi, la responsabilité de Karea est limitée aux sommes que vous avez payées à Karea pendant les trois derniers mois.',
          },
        ],
      },
      {
        title: '18. Propriété intellectuelle',
        blocks: [{ type: 'p', text: 'Le nom Karea, son logo, son design et son code appartiennent à {{name}}.' }],
      },
      {
        title: '19. Modifications',
        blocks: [
          {
            type: 'p',
            text: 'Karea peut modifier ces conditions. La date de mise à jour figure en haut de la page. En cas de changement important, vous en serez informé dans l’application. Continuer à utiliser Karea après la modification vaut acceptation.',
          },
        ],
      },
      {
        title: '20. Droit applicable et contact',
        blocks: [
          {
            type: 'p',
            text: 'Ces conditions sont régies par le droit de l’État du Nouveau-Mexique (États-Unis), sans vous priver des protections obligatoires de la loi de votre pays de résidence. En cas de problème, écrivez d’abord à {{email}} : nous chercherons une solution avec vous.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Politique de confidentialité',
    summary: 'Quelles données Karea collecte, pourquoi, avec quels services elles sont partagées et combien de temps elles sont gardées.',
    intro:
      'Cette politique explique quelles données Karea collecte, pourquoi, avec qui elles sont partagées et combien de temps elles sont gardées. Elle s’applique à tous les membres, dans tous les pays, y compris dans l’Union européenne (RGPD).',
    articles: [
      {
        title: '1. Qui est responsable de vos données',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, société enregistrée aux États-Unis, éditrice de Karea. Pour toute question sur vos données : {{email}}.',
          },
          {
            type: 'p',
            text: 'Service client (aide, question sur un achat, un retrait ou votre compte) : sur WhatsApp au {{supportWhatsapp}}, ou avec le bouton « Service client » de l’application. Pour exercer vos droits sur vos données (article 11), écrivez à {{email}}.',
          },
        ],
      },
      {
        title: '2. Les données collectées',
        blocks: [
          {
            type: 'list',
            items: [
              'Compte : adresse e-mail, mot de passe (enregistré de façon chiffrée, jamais lisible par l’équipe) ou informations de votre compte Google (nom, adresse e-mail), genre, pays (proposé d’après le pays de votre connexion, sans enregistrer votre adresse IP ; vous pouvez le changer), date de naissance si vous l’indiquez, date à laquelle vous avez accepté ces textes.',
              'Profil : prénom, photos, et les informations que vous ajoutez à votre profil.',
              'Selfie de vérification (femmes) : le selfie pris en direct et le résultat de son analyse automatique (nombre de visages, ressemblance avec la photo principale du profil, genre estimé). Pour celles qui reçoivent le bonus de bienvenue : l’empreinte de leur visage, gardée dans une liste privée chez Face++. Détails aux articles 6 et 7.',
              'Messages : les messages écrits, y compris ceux envoyés pendant un appel, les cadeaux et les traductions des messages.',
              'Appels : qui a appelé qui, quand, combien de temps et à quel prix. L’image et le son des appels ne sont jamais enregistrés.',
              'Activité : tokens, crédits, cadeaux, niveau, tâches, parrainage, notes données ou reçues, visites de profils, statut en ligne, dernière connexion et, pour les femmes, temps passé en ligne.',
              'Retraits (femmes) : moyen choisi, pays, réseau, nom complet, numéro de téléphone ou identifiant du compte de paiement.',
              'Achats de tokens (hommes) : pack, prix, devise, date et statut du paiement, numéro de la transaction SasPay et réseau utilisé. Le numéro de téléphone ou de carte saisi sur la page de paiement est traité par SasPay : Karea ne le conserve pas. Détails à l’article 8.',
              'Sécurité : identifiant de l’appareil, type de navigateur et d’appareil, signalements et sanctions, numéro de téléphone s’il est lié au compte.',
            ],
          },
          {
            type: 'p',
            text: 'Karea ne conserve jamais de numéro de carte bancaire.',
          },
        ],
      },
      {
        title: '3. Pourquoi nous les utilisons',
        blocks: [
          {
            type: 'list',
            items: [
              'Faire fonctionner Karea : compte, galerie, appels, messages, cadeaux, niveaux, tâches, parrainage.',
              'Vérifier les profils des femmes et lutter contre les faux profils (article 6).',
              'Donner le bonus de bienvenue une seule fois par personne : le visage, l’appareil et le numéro de retrait sont comparés à ceux des comptes qui l’ont déjà reçu (article 7).',
              'Encaisser les achats de tokens (article 8), débiter les tokens, calculer les crédits et payer les retraits.',
              'Assurer la sécurité : modération, signalements, sanctions, lutte contre la fraude et contre le retour des comptes bannis.',
              'Traduire les messages dans la langue de l’application.',
              'Répondre à vos demandes et respecter nos obligations légales.',
            ],
          },
          {
            type: 'p',
            text: 'Bases légales (RGPD) : l’exécution du contrat (le service que vous demandez), notre intérêt légitime (sécurité, lutte contre la fraude), nos obligations légales et, pour l’analyse du selfie de vérification, votre consentement, que vous donnez en envoyant le selfie.',
          },
        ],
      },
      {
        title: '4. Ce que voient les autres membres',
        blocks: [
          {
            type: 'p',
            text: 'Votre prénom, vos photos, votre âge s’il est indiqué, votre pays, votre statut (en ligne, hors ligne, en appel) et vos badges. Pour les femmes : leur prix par minute et, à partir d’un nombre minimum de notes, leur note moyenne et leurs badges les plus fréquents. Quand vous ouvrez le profil d’un membre, il peut voir que vous l’avez visité. Les notes sont anonymes : une femme ne voit jamais qui l’a notée.',
          },
        ],
      },
      {
        title: '5. Les services qui traitent vos données',
        blocks: [
          {
            type: 'p',
            text: 'Karea ne vend jamais vos données et n’affiche pas de publicité. Elles sont partagées uniquement avec les services nécessaires au fonctionnement de Karea :',
          },
          {
            type: 'table',
            headers: ['Service', 'Rôle'],
            rows: [
              ['Supabase', 'Hébergement de la base de données, des comptes, des photos, des selfies et des messages'],
              ['Vercel', 'Hébergement du site et de l’application'],
              ['Face++ (Megvii)', 'Vérification du selfie des femmes (article 6) et liste privée du bonus de bienvenue (article 7)'],
              ['SasPay', 'Page de paiement des achats de tokens, par mobile money ou carte (article 8) : reçoit votre adresse e-mail, votre prénom, le pack choisi et son prix'],
              ['Agora', 'Transmission en direct de l’image et du son des appels vidéo (sans enregistrement)'],
              ['DeepL', 'Traduction automatique des messages reçus dans la langue de l’application'],
              ['Google', 'Connexion avec un compte Google, si vous la choisissez'],
              ['flagcdn.com', 'Affichage des images de drapeaux (reçoit seulement l’adresse IP de votre appareil)'],
            ],
          },
          {
            type: 'p',
            text: 'Si vous contactez le service client sur WhatsApp, vos échanges passent aussi par WhatsApp (Meta). Ces services peuvent traiter vos données hors de votre pays, notamment aux États-Unis et, pour Face++, en Chine et au Canada (d’après sa politique de confidentialité). Nous pouvons aussi transmettre des données aux autorités quand la loi l’exige.',
          },
        ],
      },
      {
        title: '6. Vérification du visage (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Pour lutter contre les faux profils, chaque femme vérifie son profil avec un selfie pris en direct dans l’application. Ce selfie est analysé automatiquement par Face++, un service de la société Megvii. L’analyse sert seulement à vérifier que la personne est réelle : un seul visage sur le selfie, le même que sur la photo principale du profil, et une femme.',
          },
          {
            type: 'list',
            items: [
              'Envoyé à Face++ : le selfie et la photo principale du profil, par les serveurs de Karea. Aucune autre information n’est envoyée : ni nom, ni adresse e-mail, ni numéro de téléphone.',
              'Renvoyé par Face++ : le nombre de visages, le genre estimé et le degré de ressemblance entre les deux visages. Karea décide à partir de ces résultats ; s’ils ne suffisent pas, l’équipe de Karea regarde le selfie et décide.',
              'Gardé chez Karea : le selfie, dans un espace privé, jusqu’à ce qu’un nouveau selfie le remplace ou jusqu’à la suppression du compte ; les résultats de l’analyse, tant que le compte existe. Le selfie n’est jamais montré aux autres membres.',
              'Gardé chez Face++ : d’après sa politique de confidentialité, Face++ supprime ou rend anonymes les photos reçues dès que possible après l’analyse.',
            ],
          },
          {
            type: 'p',
            text: 'Karea n’utilise ce selfie et ces résultats pour rien d’autre que cette vérification et, pour les femmes qui reçoivent le bonus de bienvenue, le contrôle décrit à l’article 7 : ni publicité, ni profilage, ni revente. Les conditions de Face++ lui permettent toutefois d’utiliser les données reçues pour sa recherche interne, afin d’améliorer ses algorithmes.',
          },
        ],
      },
      {
        title: '7. Bonus de bienvenue (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Le bonus de bienvenue est donné une seule fois par personne. Pour cela, Karea garde chez Face++ une liste privée des visages des femmes qui l’ont reçu. Cette liste sert uniquement à éviter qu’une même personne reçoive le bonus deux fois, par exemple avec un deuxième compte. Aucun membre n’y a accès.',
          },
          {
            type: 'list',
            items: [
              'Quand le selfie d’une femme est validé, il est envoyé à Face++ et comparé aux visages de cette liste.',
              'Si son visage ne ressemble à aucun autre, l’empreinte de son visage est ajoutée à la liste, rattachée seulement à l’identifiant de son compte Karea (ni nom, ni adresse e-mail, ni numéro de téléphone). Le bonus est ensuite versé.',
              'Si son visage ressemble à celui d’un autre compte de la liste, le bonus est bloqué et son visage n’est pas ajouté. L’équipe de Karea peut vérifier et décider.',
              'Karea compare aussi l’appareil utilisé et, lors d’un retrait, le numéro Mobile Money avec ceux des comptes qui ont déjà reçu le bonus.',
              'L’empreinte reste dans la liste, même après la suppression du compte : sinon, la même personne pourrait recevoir le bonus une deuxième fois avec un nouveau compte. Karea ne l’utilise pour rien d’autre.',
            ],
          },
        ],
      },
      {
        title: '8. Paiements (SasPay)',
        blocks: [
          {
            type: 'p',
            text: 'Les achats de tokens se paient sur la page de paiement de SasPay, par mobile money ou par carte bancaire. Le numéro de téléphone ou de carte que vous y saisissez est traité par SasPay, jamais par Karea : Karea ne voit et ne garde jamais les numéros de carte.',
          },
          {
            type: 'list',
            items: [
              'Envoyé par Karea à SasPay : votre adresse e-mail, votre prénom, le nombre de tokens, le prix, la devise et une référence du paiement.',
              'Gardé par Karea : le pack, le prix, la devise, la date et le statut du paiement, le numéro de la transaction SasPay et le réseau utilisé. Ces informations sont gardées même après la suppression du compte, pour nos obligations légales et comptables.',
              'SasPay traite vos données de paiement selon sa propre politique de confidentialité.',
            ],
          },
        ],
      },
      {
        title: '9. Combien de temps nous les gardons',
        blocks: [
          {
            type: 'list',
            items: [
              'Messages (y compris ceux envoyés pendant un appel et leurs traductions) : supprimés automatiquement après {{messageDays}}. Exception : une conversation signalée est gardée jusqu’au traitement du signalement.',
              'Appels vidéo : jamais enregistrés.',
              'Selfie de vérification : gardé jusqu’à ce qu’un nouveau selfie le remplace ou jusqu’à la suppression du compte.',
              'Empreinte du visage pour le bonus de bienvenue : gardée dans la liste privée de Face++, même après la suppression du compte, seulement pour qu’une même personne ne reçoive pas deux fois ce bonus.',
              'Profil, photos, historique des appels, tokens, crédits et notes : gardés tant que le compte existe.',
              'Après la suppression du compte, vos données sont effacées. Restent seulement, pour nos obligations légales et la lutte contre la fraude : les achats et les retraits effectués, les signalements que vous avez faits, les identifiants bloqués lors d’un bannissement, l’empreinte du visage gardée pour le bonus de bienvenue et le journal des actions de l’équipe (gardé 5 ans).',
            ],
          },
        ],
      },
      {
        title: '10. Sécurité et accès',
        blocks: [
          {
            type: 'p',
            text: 'Les échanges avec Karea sont chiffrés (HTTPS). Les selfies de vérification sont stockés dans un espace privé. Seule l’équipe de Karea accède aux données des membres, quand c’est nécessaire : vérification, signalement, retrait ou demande d’aide. Lors d’un signalement, elle peut lire la conversation concernée.',
          },
        ],
      },
      {
        title: '11. Vos droits',
        blocks: [
          {
            type: 'p',
            text: 'Vous pouvez demander à consulter vos données, à les corriger, à les supprimer ou à en recevoir une copie, et vous opposer à certains traitements, en écrivant à {{email}}. Nous répondons dans les 30 jours. Si vous habitez dans l’Union européenne, vous pouvez aussi vous adresser à l’autorité de protection des données de votre pays.',
          },
        ],
      },
      {
        title: '12. Suppression du compte sur demande',
        blocks: [
          {
            type: 'p',
            text: 'Écrivez à {{email}} depuis l’adresse e-mail de votre compte pour demander sa suppression. Elle est faite dans un délai de 30 jours au plus. Vos données sont alors effacées, sauf celles indiquées à l’article 9. Pensez à retirer vos crédits avant : les tokens et crédits restants sont perdus.',
          },
        ],
      },
      {
        title: '13. Cookies et stockage sur votre appareil',
        blocks: [
          {
            type: 'p',
            text: 'Karea utilise seulement ce qui est nécessaire à son fonctionnement : la session de connexion, la langue choisie, un identifiant d’appareil (sécurité et application des bannissements, gardé jusqu’à 400 jours), le thème de couleurs et, le temps de l’inscription, le genre choisi, le code d’invitation et l’acceptation de ces textes. Karea n’utilise ni cookies publicitaires ni outils de mesure d’audience.',
          },
        ],
      },
      {
        title: '14. Mineurs',
        blocks: [
          {
            type: 'p',
            text: 'Karea est interdite aux moins de 18 ans. Si nous apprenons qu’un compte appartient à une personne mineure, nous le fermons et supprimons ses données.',
          },
        ],
      },
      {
        title: '15. Modifications',
        blocks: [
          {
            type: 'p',
            text: 'Nous pouvons modifier cette politique. La date de mise à jour figure en haut de la page. En cas de changement important, vous en serez informé dans l’application.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Sécurité',
    summary: 'Vérification des profils, modération des photos, bouton Signaler et conseils de prudence.',
    intro:
      'Karea veut que chacun puisse discuter en confiance. Voici ce que nous faisons pour votre sécurité, et ce que vous pouvez faire pour vous protéger.',
    articles: [
      {
        title: 'Des profils vérifiés',
        blocks: [
          {
            type: 'p',
            text: 'Chaque femme doit faire vérifier son profil avant d’apparaître dans la galerie et de recevoir des appels. Elle prend un selfie en direct, comparé automatiquement à sa photo de profil ; en cas de doute, l’équipe de Karea le contrôle. Le badge « vérifié » montre que la personne ressemble à sa photo. Si elle change de photo de profil, le badge disparaît jusqu’à une nouvelle vérification.',
          },
          {
            type: 'p',
            text: 'Attention : le badge ne garantit pas les intentions d’une personne. Restez prudent avec tout le monde.',
          },
        ],
      },
      {
        title: 'Des photos contrôlées',
        blocks: [
          {
            type: 'list',
            items: [
              'Les photos doivent vous montrer, vous, de façon correcte : pas de nudité, pas de lingerie, pas de contenu sexuel.',
              'L’équipe de Karea contrôle les photos publiées et supprime celles qui ne respectent pas les règles.',
              'Publier des photos interdites, ou celles d’une autre personne, peut entraîner la suspension ou la fermeture du compte.',
            ],
          },
        ],
      },
      {
        title: 'Le bouton Signaler',
        blocks: [
          {
            type: 'p',
            text: 'Si quelqu’un vous met mal à l’aise, vous insulte, vous montre de la nudité, vous demande de l’argent, semble mineur ou utilise un faux profil, signalez-le :',
          },
          {
            type: 'list',
            items: [
              'pendant un appel, avec le bouton « Signaler » de l’écran d’appel ;',
              'juste après un appel, dans la fenêtre qui s’affiche ;',
              'à tout moment, depuis son profil.',
            ],
          },
          {
            type: 'p',
            text: 'Choisissez le motif et décrivez ce qui s’est passé. Votre signalement est confidentiel : la personne ne sait pas que c’est vous. L’équipe de Karea examine chaque signalement et peut suspendre ou bannir le compte. La conversation signalée est gardée jusqu’au traitement. Si vous êtes en danger, contactez d’abord la police de votre pays.',
          },
        ],
      },
      {
        title: 'Conseils de prudence',
        blocks: [
          {
            type: 'list',
            items: [
              'N’envoyez jamais d’argent à un membre : ni Mobile Money, ni virement, ni crypto, ni carte cadeau, quelle que soit l’histoire (maladie, billet de transport, visa, colis bloqué, investissement).',
              'Ne partagez pas vos informations personnelles : adresse, lieu de travail, numéro de téléphone, réseaux sociaux, coordonnées bancaires, pièce d’identité, codes reçus par SMS.',
              'Restez sur Karea pour vos appels et vos messages. Méfiez-vous de quelqu’un qui veut vite continuer ailleurs.',
              'Méfiez-vous des déclarations d’amour très rapides et des histoires urgentes : ce sont des techniques d’arnaque courantes.',
              'Ne faites rien devant la caméra que vous pourriez regretter : enregistrer un appel est interdit, mais une personne malhonnête pourrait le faire.',
              'En cas de chantage, ne payez pas, gardez les preuves, signalez la personne et contactez la police.',
              'Karea ne vous demandera jamais votre mot de passe, ni de l’argent en dehors de l’application.',
            ],
          },
        ],
      },
      {
        title: 'Nous contacter',
        blocks: [
          {
            type: 'p',
            text: 'Pour toute question de sécurité, écrivez à {{email}}. Vous pouvez aussi joindre le support depuis votre Profil.',
          },
        ],
      },
    ],
  },

  charter: {
    title: 'Charte des créatrices',
    summary: 'Les règles des femmes qui reçoivent des appels : ce qu’elles gagnent, ce qui est interdit et les sanctions. C’est la première partie des Conditions d’utilisation.',
    date: '23 décembre 2026',
    intro: 'Cette charte s’adresse aux femmes qui reçoivent des appels sur Karea (les « créatrices »). C’est la première partie des Conditions d’utilisation : les conditions générales (deuxième partie) s’appliquent aussi.',
    articles: [
      {
        title: '1. Ce que vous gagnez',
        blocks: [
          { type: 'p', text: 'Vous gagnez des crédits à chaque appel et à chaque cadeau reçu. Votre part des tokens payés par l’homme :' },
          {
            type: 'list',
            items: [
              'appel avec un homme qui vous a choisie : {{callShare}} des tokens de l’appel ;',
              'appel au hasard (Hasard) : {{hasardShare}} des tokens de l’appel ;',
              'cadeau : {{giftShare}} de la valeur du cadeau.',
            ],
          },
          {
            type: 'p',
            text: 'Ces parts peuvent changer : cette page affiche toujours celles en vigueur. Votre prix par minute, vous le choisissez parmi ceux que votre niveau débloque (page Paramètres du chat). Les tâches et le parrainage peuvent vous rapporter des crédits en plus.',
          },
        ],
      },
      {
        title: '2. Retirer vos gains',
        blocks: [
          {
            type: 'list',
            items: [
              'Vos crédits s’ajoutent à votre solde, visible dans la page Crédits, avec leur valeur au moment du retrait.',
              'Minimum de retrait : {{withdrawalMin}}.',
              'Les retraits se font vers les moyens proposés dans l’application (par exemple Mobile Money). L’équipe de Karea vérifie chaque demande avant de payer.',
              'Les crédits obtenus en trichant (faux comptes, faux appels, appels arrangés) sont annulés.',
              'Vous n’êtes pas salariée de Karea : vous êtes responsable de déclarer vos revenus si la loi de votre pays l’exige.',
            ],
          },
        ],
      },
      {
        title: '3. Le bonus de bienvenue',
        blocks: [
          {
            type: 'p',
            text: 'Après la vérification de votre visage, vous pouvez recevoir un bonus de bienvenue en crédits, tant qu’il reste des places. Son montant vous est indiqué quand il est versé.',
          },
          {
            type: 'list',
            items: [
              'Un seul bonus par personne : votre visage est comparé à ceux des femmes qui l’ont déjà reçu (Politique de confidentialité, article 7).',
              'Il n’est pas versé, ou il peut être annulé, si le même appareil ou le même numéro de retrait a déjà servi à un autre compte qui l’a reçu.',
              'Il se retire comme vos autres gains, à partir du minimum de retrait.',
            ],
          },
        ],
      },
      {
        title: '4. Ce qui est interdit',
        blocks: [
          { type: 'p', text: 'Sur Karea, il est strictement interdit :' },
          {
            type: 'list',
            items: [
              'de montrer de la nudité ou du contenu sexuel pendant les appels (et aussi dans les photos et les messages) ;',
              'de donner ou de demander un numéro de téléphone, un réseau social ou un autre moyen de contact, ou de proposer un rendez-vous en dehors de Karea ;',
              'de créer un faux profil ou d’utiliser les photos d’une autre personne ;',
              'de s’inscrire avant 18 ans, ou de faire apparaître une personne de moins de 18 ans dans un appel, même en arrière-plan ;',
              'de demander de l’argent ou des cadeaux en dehors de Karea (Mobile Money, transfert, recharge, carte cadeau…) ;',
              'd’enregistrer, de filmer ou de capturer un appel (capture d’écran, autre téléphone…), ou de le diffuser ;',
              'd’insulter, de menacer ou de harceler une personne ;',
              'de montrer, de proposer ou d’encourager la drogue, les armes ou la violence ;',
              'd’avoir plusieurs comptes.',
            ],
          },
          {
            type: 'p',
            text: 'Ces règles s’appliquent aussi pendant les appels qui ne sont pas enregistrés. Les règles de conduite des conditions générales (deuxième partie des Conditions d’utilisation, article 5) s’appliquent aussi.',
          },
        ],
      },
      {
        title: '5. Les sanctions',
        blocks: [
          { type: 'p', text: 'Si vous ne respectez pas cette charte, l’équipe de Karea peut, selon la gravité :' },
          {
            type: 'list',
            items: [
              'vous envoyer un avertissement, qui explique la règle non respectée ;',
              'suspendre votre compte pour une durée limitée : pendant la suspension, vous ne pouvez ni recevoir d’appels ni retirer vos crédits ;',
              'bannir votre compte définitivement.',
            ],
          },
          {
            type: 'p',
            text: 'Les fautes graves (personne de moins de 18 ans, nudité ou contenu sexuel, demande d’argent ou arnaque, menaces, drogue, armes ou violence) peuvent entraîner un bannissement immédiat, sans avertissement, avec perte des gains : les crédits non retirés sont annulés et ne sont pas payés.',
          },
          {
            type: 'list',
            items: [
              'Un bannissement peut aussi bloquer vos appareils et votre numéro de téléphone, pour empêcher la création d’un nouveau compte.',
              'Vous voyez le motif de la sanction et, pour une suspension, sa date de fin. Vous pouvez la contester en écrivant à {{email}}.',
            ],
          },
        ],
      },
      {
        title: '6. Accepter la charte',
        blocks: [
          {
            type: 'list',
            items: [
              'Vous acceptez cette charte avec les Conditions d’utilisation, en cochant à l’inscription la case « J’accepte les Conditions d’utilisation et la Charte des créatrices ».',
              'Si vous étiez déjà inscrite, vous aviez accepté les Conditions d’utilisation : cette charte en fait désormais partie et s’applique à vous, comme toute modification des conditions (deuxième partie, article 19). L’application vous en informe une fois ; vous n’avez rien à faire et vos appels continuent normalement.',
              'Karea garde la date et la version de la charte que vous avez acceptée. Si elle change, l’application vous en informe.',
            ],
          },
        ],
      },
    ],
  },
}

export default fr
