/**
 * Textes légaux en malgache : traduction de fr.ts (la version française fait foi).
 * Mêmes articles, blocs et listes que fr.ts ; les noms des pages et boutons reprennent ceux de mg.json.
 * {{name}}, {{email}}, {{date}} et {{messageDays}} sont remplacés à l'affichage.
 */
import type { LegalContent } from './types'

const mg: LegalContent = {
  ui: {
    back: 'Hiverina',
    lastUpdated: 'Fanavaozana farany: {{date}}',
    date: '23 Desambra 2026',
    publisher: 'Mpamoaka: {{name}}, orinasa voasoratra any Etazonia. Fifandraisana: {{email}}. Tranonkala: livekarea.app',
    hubTitle: 'Fampahalalana ara-dalàna',
    otherPages: 'Vakio koa',
    translationNote: 'Dikanteny ity. Raha misy fahasamihafana, ny lahatsoratra amin’ny teny frantsay no manan-kery.',
    days: { one: '{{n}} andro', other: '{{n}} andro' },
    messageDaysUnknown: 'fotoana fohy voafetran’i Karea',
    supportWhatsappUnknown: 'laharana aseho ao amin’ny rindranasa',
    credits: { one: 'kredy {{n}}', other: 'kredy {{n}}' },
    withdrawalMinNone: 'tsy misy',
    withdrawalMinUnknown: 'ny vola aseho ao amin’ny pejy Kredy',
    shareUnknown: 'ny anjara aseho ao amin’ny rindranasa',
    termsCharterPart: 'Fizarana voalohany: Satan’ny mpamorona',
    termsGeneralPart: 'Fizarana faharoa: Fepetra ankapobeny',
  },

  terms: {
    title: 'Fepetra fampiasana',
    summary: 'Ny fitsipiky ny Karea: Satan’ny mpamorona, taona farafahakeliny, fitondran-tena, tokens, kredy, ambaratonga, asa, fanasana namana, famerenana vola ary sazy.',
    intro:
      'Amin’ny famoronana kaonty na amin’ny fampiasana ny Karea, dia manaiky ireo fepetra ireo ianao. Vakio tsara izy ireo. Raha tsy manaiky ianao, aza mampiasa ny Karea. Misy fizarana roa izy ireo: ny Satan’ny mpamorona (fizarana voalohany), ho an’ireo vehivavy mandray antso, sy ny fepetra ankapobeny (fizarana faharoa), ho an’ny mpikambana rehetra.',
    articles: [
      {
        title: '1. Ny tolotra',
        blocks: [
          {
            type: 'p',
            text: 'Karea dia rindranasa fihaonana sy firesahana eo amin’ny olon-dehibe, mifototra amin’ny antso video. {{name}} no mamoaka azy. Ahafahana mijery galeria misy mombamomba, manao antso video (amin’ny fisafidianana olona iray na amin’ny kisendrasendra), mifanakalo hafatra ary manome fanomezana virtoaly izy. Ny vehivavy voamarina ny mombamomba azy dia afaka mahazo kredy sy misintona izany.',
          },
        ],
      },
      {
        title: '2. Ho an’ny 18 taona no ho miakatra ihany',
        blocks: [
          {
            type: 'p',
            text: 'Natokana tanteraka ho an’ny olona 18 taona no ho miakatra ihany ny Karea. Rehefa misoratra anarana ianao, dia manamafy izany amin’ny fanamarihana ny efajoro « Manaiky ny Fepetra fampiasana sy ny Satan’ny mpamorona aho ». Afaka mangataka porofon’ny taonanao amin’ny fotoana rehetra ny Karea. Hakatona tanteraka ny kaontin’ny olona tsy ampy taona. Hamarino koa fa azo ampiasaina ara-dalàna ao amin’ny firenenao ny Karea.',
          },
        ],
      },
      {
        title: '3. Ny kaontinao',
        blocks: [
          {
            type: 'list',
            items: [
              'Misoratra anarana amin’ny adiresy mailaka sy tenimiafina ianao, na amin’ny kaontinao Google.',
              'Kaonty iray ihany isaky ny olona. Tompon’andraikitra amin’izay atao amin’ny kaontinao ianao: tazony ho tsiambaratelo ny tenimiafinao.',
              'Tsy azo ovaina intsony ny maha-lahy na maha-vavy nofidianao tamin’ny fisoratana anarana, satria io no mamaritra ny fiasan’ny Karea. Fisolokiana ny fanambarana maha-lahy na maha-vavy diso.',
              'Tsy maintsy anao sy marina ny anaranao sy ny sarinao. Ianao mihitsy no tsy maintsy hita ao amin’ny sary.',
            ],
          },
        ],
      },
      {
        title: '4. Fanamarinana ny mombamomba ny vehivavy',
        blocks: [
          {
            type: 'p',
            text: 'Mba hisehoana ao amin’ny galeria, handraisana antso ary hahazoana kredy, ny vehivavy dia tsy maintsy mampanamarina ny mombamomba azy. Maka selfie mivantana amin’ny fakantsary izy. Ampitahaina ho azy amin’ny sarin’ny mombamomba azy io selfie io; raha misy fisalasalana, ny ekipan’i Karea no manamarina azy. Raha mahomby ny fanamarinana, dia miseho eo amin’ny mombamomba azy ny mari-pamantarana « voamarina ». Ny fanovana ny sarin’ny mombamomba dia manala ny mari-pamantarana mandra-pahatongan’ny fanamarinana vaovao. Manamafy fotsiny ny mari-pamantarana fa mitovy amin’ny sariny ilay olona: tsy miantoka ny fikasany izany.',
          },
        ],
      },
      {
        title: '5. Fitsipika momba ny fitondran-tena',
        blocks: [
          { type: 'p', text: 'Ao amin’ny Karea, voarara tanteraka:' },
          {
            type: 'list',
            items: [
              'ny fampisehoana fitanjahana, na amin’ny sary, na amin’ny hafatra, na mandritra ny antso;',
              'ny famoahana, ny fampisehoana na ny fangatahana votoaty ara-nofo, na ny fanolorana tolotra ara-nofo;',
              'ny fanolorana na ny fitadiavana tolotra mpiaraka an-karama (escorte) na fivarotan-tena;',
              'ny hosoka: fangatahana vola, fanerena amin’ny fandrahonana (chantage), fampanantenana tombony na fampiasam-bola, famoronana raharaha maika sandoka;',
              'ny fanorisorenana: fanevatevana, fandrahonana, fanalam-baraka, teny feno fankahalana, fanerena aorian’ny fandavana;',
              'ny fampandraisana anjara olona latsaky ny 18 taona, na dia any ambadika aza;',
              'ny firaketana, ny fakana horonan-tsary na ny fakana sary ny antso na ny resaka, ary ny fanaparitahana azy ireo;',
              'ny famoronana mombamomba sandoka, ny fampiasana ny sarin’olon-kafa na ny fisandohana ho olon-kafa;',
              'ny fanaovana dokambarotra, ny fandefasana spam na ny fisarihana ny mpikambana any amin’ny tolotra hafa mila fandoavana;',
              'ny fisolokiana mba hahazoana tokens, kredy, valisoa amin’ny asa na tambiny amin’ny fanasana namana (kaonty sandoka, antso sandoka, antso nifanarahana mialoha…);',
              'ny fialana amin’ny sazy, ohatra amin’ny famoronana kaonty vaovao.',
            ],
          },
          {
            type: 'p',
            text: 'Mihatra koa ireo fitsipika ireo mandritra ny antso video, na dia tsy voarakitra aza izy ireo.',
          },
        ],
      },
      {
        title: '6. Ny tokens',
        blocks: [
          {
            type: 'p',
            text: 'Ny tokens no vola virtoalin’ny Karea. Ampiasaina handoavana ny antso video sy ny fanomezana izy ireo. Azo vidiana amin’ny fonosana izy ireo, amin’ny vidiny sy amin’ny fomba fandoavana aseho ao amin’ny rindranasa amin’ny fotoana hividianana, na omen’ny Karea (bonus, fanomezana avy amin’ny ekipa). Tsy mitahiry nomeraon’ny karatra banky mihitsy ny Karea.',
          },
          {
            type: 'list',
            items: [
              'Antso amin’olona nofidina: aseho eo amin’ny mombamomba azy ny vidiny isa-minitra alohan’ny antso. Raikitra izany vidiny izany rehefa manomboka ny antso.',
              'Antso kisendrasendra (Kisendrasendra): aseho eo amin’ny pejy Kisendrasendra ny vidiny. Ny lehilahy no mandoa azy, na iza na iza no manomboka ny antso.',
              'Esorina mandritra ny antso ny tokens. Mijanona ny antso rehefa tsy ampy intsony ny tokens ananana.',
              'Fanomezana: afaka manome fanomezana ny vehivavy ny lehilahy, ao amin’ny hafatra na mandritra ny antso. Tsy azo averina intsony ny fanomezana efa nalefa.',
            ],
          },
          {
            type: 'p',
            text: 'Tsy misy sandany ivelan’ny Karea ny tokens. Tsy azo amidy indray, na afindra amin’olon-kafa, na atakalo vola izy ireo.',
          },
        ],
      },
      {
        title: '7. Ny kredin’ny vehivavy sy ny fisintonana',
        blocks: [
          {
            type: 'p',
            text: 'Mahazo kredy ny vehivavy voamarina rehefa misy miantso azy sy rehefa misy manome fanomezana azy. Aseho ao amin’ny rindranasa ny anjara azony sy ny sandan’ny kredy amin’ny fotoana hisintonana.',
          },
          {
            type: 'list',
            items: [
              'Atao amin’ireo fomba atolotra ao amin’ny rindranasa ny fisintonana (ohatra: Mobile Money). Mety hisy vola farafahakeliny takiana.',
              'Esorina avy hatrany amin’ny kredy ananana ny kredy angatahina, rehefa vao mangataka. Hamarinin’ny ekipan’i Karea ny fangatahana, avy eo aloany ny vola.',
              'Raha lavina ny fangatahana iray, dia averina ny kredy.',
              'Afaka manakana na mandà fisintonana ny Karea raha misy ahiahy fisolokiana, ary manafoana ny kredy azo tamin’ny fisolokiana.',
              'Tsy mpiasa karamain’ny Karea ny vehivavy. Samy tompon’andraikitra amin’ny fanambarana ny fidiram-bolany avy izy raha takian’ny lalàna ao amin’ny fireneny izany.',
            ],
          },
        ],
      },
      {
        title: '8. Ny ambaratonga',
        blocks: [
          {
            type: 'list',
            items: [
              'Kajiana ho azy ny ambaratongan’ny vehivavy iray araka ny kredy azony nandritra ny herinandro ankehitriny na ny herinandro teo aloha (manomboka alatsinainy ka hatramin’ny alahady, ora any Kinshasa).',
              'Ny ambaratonga tsirairay dia manokatra vidiny ambony indrindra isa-minitra. Izy ihany no mifidy ny vidiny amin’ireo vidin’ny ambaratonga efa tratrany, ary azony ovaina amin’ny fotoana tiany izany.',
              'Tsy afaka midina mihoatra ny ambaratonga iray isan-kerinandro ny ambaratonga.',
              'Afaka miantoka ambaratonga farafahakeliny ho an’ny vehivavy iray ny Karea, amin’ny toe-javatra manokana, mandritra ny fotoana voafetra.',
              'Aseho eo amin’ny pejy Ambaratonga ao amin’ny rindranasa ny ambaratonga, ny kredy ilaina ary ny vidiny, ary mety hiova izy ireo.',
            ],
          },
        ],
      },
      {
        title: '9. Ny asa',
        blocks: [
          {
            type: 'p',
            text: 'Afaka manatanteraka asa isan’andro na isan-kerinandro ny vehivavy voamarina (fotoana an-tserasera, antso, valin’ny hafatra, kredin’ny herinandro). Aseho eo amin’ny pejy Asa ny tanjona sy ny valisoa. Indray mandeha ihany isan’andro na isan-kerinandro no azo angatahina ny valisoa iray, ary ampiana amin’ny kredy izany. Tsy isaina amin’ny ambaratonga na amin’ireo asa hafa izany. Afaka manafoana valisoa azo tamin’ny fisolokiana ny Karea.',
          },
        ],
      },
      {
        title: '10. Ny fanasana namana',
        blocks: [
          {
            type: 'list',
            items: [
              'Manana kaody sy rohy fanasana ny vehivavy voamarina tsirairay, eo amin’ny pejy Hanasa.',
              'Amin’ny fisoratana anarana ihany no ampidirina ny kaody. Vehivavy iray ihany no mety ho nanasa olona iray (ilay mpanasa), ary tsy afaka manasa ny tenany ny olona.',
              'Isaina ny fanasana rehefa nampanamarina ny mombamomba azy ilay vao nisoratra anarana (ilay nasaina).',
              'Mandritra ny fotoana voafetra, mahazo tambiny ilay mpanasa, mitovy amin’ny isan-jaton’ny tombombolan’ilay nasainy. Ny Karea no mandoa io tambiny io: tsy mampihena ny tombombolan’ilay nasaina izany. Aseho eo amin’ny pejy Hanasa ny faharetany sy ny isan-jato.',
              'Tsy misy tambiny raha voarara ilay mpanasa na tsy voamarina intsony. Foanana ny tambiny azo tamin’ny fisolokiana (kaonty sandoka, kaonty nifanarahana mialoha).',
            ],
          },
        ],
      },
      {
        title: '11. Naoty sy mari-pankasitrahana',
        blocks: [
          {
            type: 'p',
            text: 'Aorian’ny antso video, afaka manome naoty ny vehivavy ny lehilahy ary manome azy mari-pankasitrahana. Tsy azo ovaina intsony ny naoty iray. Tsy hitan’ny vehivavy mihitsy hoe iza no nanome naoty azy, ary tsy misy aseho raha tsy tratra ny isan’ny naoty farafahakeliny. Ny mari-pamantarana « Nofidin’i Karea » dia safidin’ny ekipa: tsy naoty izy ary tsy isaina amin’ny salan’isa.',
          },
        ],
      },
      {
        title: '12. Famerenana vola',
        blocks: [
          {
            type: 'list',
            items: [
              'Tsy misy famerenana vola ho an’ny tokens efa nampiasaina (antso, fanomezana).',
              'Tsy misy famerenana vola ho an’ny tokens novidiana nefa tsy nampiasaina, afa-tsy raha takian’ny lalàna ao amin’ny firenenao izany.',
              'Raha misy olana ara-teknika (vola voaesotra nefa tsy nahazo tokens, fandoavana indroa, tokens voaesotra noho ny fahasimban’ny Karea), manorata any amin’ny {{email}} ao anatin’ny 30 andro miaraka amin’ny antsipiriany. Aorian’ny fanamarinana, averin’ny Karea ao amin’ny kaontinao ny tokens na averiny aminao ny vola naloa.',
              'Raha niharan’ny hosoka voaporofo tao amin’ny Karea ianao, dia afaka manapa-kevitra ny hameno indray ny kaontinao ny ekipa.',
              'Ny tokens omen’ny Karea dia tsy misy famerenana vola mihitsy ary tsy azo atakalo vola.',
            ],
          },
        ],
      },
      {
        title: '13. Fitatitra',
        blocks: [
          {
            type: 'p',
            text: 'Afaka mitatitra olona iray ianao mandritra ny antso, avy hatrany aorian’ny antso na avy eo amin’ny mombamomba azy, amin’ny bokotra « Hitatitra ». Tsiambaratelo ny fitatitranao: tsy fantatr’ilay olona hoe iza no nitatitra azy. Dinihin’ny ekipan’i Karea ny fitatitra tsirairay ary afaka mamaky ny resaka voakasika izy. Tehirizina mandra-pahavitan’ny fandinihana ny fitatitra ny resaka voatatitra. Voarara ny fitatitra sandoka atao hanimbana olona.',
          },
        ],
      },
      {
        title: '14. Fampiatoana sy fanakatonana ny kaonty',
        blocks: [
          {
            type: 'list',
            items: [
              'Raha tsy manaja ireo fepetra ireo ianao, dia afaka manao ireto ny Karea, araka ny hamafin’ny fahadisoana: mamafa votoaty na sary, manala mari-pamantarana, mampiato ny kaonty mandritra ny fotoana voafetra, na mandrara azy tanteraka.',
              'Ny fahadisoana lehibe (olona tsy ampy taona, votoaty ara-nofo, hosoka, fandrahonana) dia mety hiteraka fandrarana avy hatrany sy tsy misy fampitandremana.',
              'Ny fandrarana dia mety hanakana koa ireo fitaovana sy laharan-telefaona nampiasaina, mba tsy hamoronana kaonty vaovao.',
              'Ny kaonty nampiatoina na voarara dia mahita ny antony ary, raha fampiatoana, ny daty hiafarany. Afaka manohitra izany ny tompony amin’ny fanoratana any amin’ny {{email}}.',
              'Mandritra ny fampiatoana na aorian’ny fandrarana, tsy azo atao ny fisintonana. Mety hofoanana ny tokens sy kredy azo tamin’ny fisolokiana.',
            ],
          },
        ],
      },
      {
        title: '15. Famafana ny kaontinao',
        blocks: [
          {
            type: 'p',
            text: 'Afaka mangataka ny famafana ny kaontinao ianao amin’ny fotoana rehetra, amin’ny fanoratana any amin’ny {{email}} avy amin’ny adiresy mailaka mifandray amin’ny kaontinao. Fafan’ny ekipa ao anatin’ny 30 andro farafahabetsany izany. Sintony aloha ny kredinao: very ny tokens sy kredy sisa rehefa voafafa ny kaonty, ary tsy azo averina intsony ny famafana.',
          },
        ],
      },
      {
        title: '16. Ny votoatinao',
        blocks: [
          {
            type: 'p',
            text: 'Mbola anao ihany ny sarinao sy ny hafatrao. Omenao alalana ny Karea hitahiry sy haneho azy ireo ao amin’ny rindranasa, maimaim-poana, raha mbola misy ny kaontinao. Afaka manala izay votoaty mifanohitra amin’ireo fepetra ireo ny Karea.',
          },
        ],
      },
      {
        title: '17. Andraikitra',
        blocks: [
          {
            type: 'p',
            text: 'Atolotra araka izay misy azy ny Karea, tsy misy antoka fa ho azo ampiasaina foana na tsy hisy fahasimbana mihitsy ny tolotra. Tsy miantoka ny Karea fa ho afaka foana ny olona iray na ho tsara ny fifandraisana. Tsy tompon’andraikitra amin’izay lazain’ny mpikambana na ataony eo amin’izy samy izy ny Karea, na amin’ny vola alefa amin’ny mpikambana iray ivelan’ny rindranasa. Ao anatin’ny fetra avelan’ny lalàna, ny andraikitry ny Karea dia voafetra amin’ny vola naloanao tamin’ny Karea nandritra ny telo volana farany.',
          },
        ],
      },
      {
        title: '18. Fananana ara-tsaina',
        blocks: [{ type: 'p', text: 'An’i {{name}} ny anarana Karea, ny sary famantarany, ny endriny ary ny kaody informatikany.' }],
      },
      {
        title: '19. Fanovana',
        blocks: [
          {
            type: 'p',
            text: 'Afaka manova ireo fepetra ireo ny Karea. Aseho eo an-tampon’ny pejy ny daty nanavaozana. Raha misy fiovana lehibe, dia hampahafantarina anao ao amin’ny rindranasa izany. Raha manohy mampiasa ny Karea ianao aorian’ny fanovana, dia midika izany fa manaiky azy ianao.',
          },
        ],
      },
      {
        title: '20. Lalàna mihatra sy fifandraisana',
        blocks: [
          {
            type: 'p',
            text: 'Fehezin’ny lalànan’ny Fanjakan’i New Mexico (Etazonia) ireo fepetra ireo, nefa tsy manaisotra aminao ny fiarovana tsy maintsy omen’ny lalànan’ny firenena onenanao. Raha misy olana, manorata aloha any amin’ny {{email}}: hiara-hitady vahaolana aminao izahay.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Politikan’ny tsiambaratelo',
    summary: 'Inona avy ireo angona angonin’ny Karea, nahoana, amin’ireo tolotra inona no zaraina izy ireo ary hafiriana no hitehirizana azy.',
    intro:
      'Manazava ity politika ity hoe inona avy ireo angona angonin’ny Karea, nahoana, iza no iarahana mizara azy ireo ary hafiriana no hitehirizana azy. Mihatra amin’ny mpikambana rehetra izy, any amin’ny firenena rehetra, ao anatin’izany ny Vondrona Eoropeana (RGPD).',
    articles: [
      {
        title: '1. Iza no tompon’andraikitra amin’ny angonao',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, orinasa voasoratra any Etazonia, mpamoaka ny Karea. Ho an’izay fanontaniana rehetra momba ny angonao: {{email}}.',
          },
          {
            type: 'p',
            text: 'Sampan-draharaha mpanjifa (fanampiana, fanontaniana momba ny fividianana, fisintonana na ny kaontinao): amin’ny WhatsApp amin’ny {{supportWhatsapp}}, na amin’ny bokotra « Sampan-draharaha mpanjifa » ao amin’ny rindranasa. Mba hampiharana ny zonao amin’ny angonao (andininy faha-11), manorata any amin’ny {{email}}.',
          },
        ],
      },
      {
        title: '2. Ireo angona angonina',
        blocks: [
          {
            type: 'list',
            items: [
              'Kaonty: adiresy mailaka, tenimiafina (voatahiry amin’ny fomba miafina, tsy azon’ny ekipa vakiana mihitsy) na ireo fampahalalana avy amin’ny kaontinao Google (anarana, adiresy mailaka), maha-lahy na maha-vavy, firenena (aroso araka ny firenena misy ny fifandraisanao, tsy voatahiry ny adiresy IP-nao; azonao ovaina izany), daty nahaterahana raha omenao, daty nanekenao ireo lahatsoratra ireo.',
              'Mombamomba: anarana, sary, ary ireo fampahalalana ampianao amin’ny mombamomba anao.',
              'Selfie fanamarinana (vehivavy): ilay selfie nalaina mivantana sy ny vokatry ny fandalinana azy ho azy (isan’ny tarehy, fitoviana amin’ny sary voalohany amin’ny mombamomba, tombana ny maha-lahy na maha-vavy). Ho an’ireo mahazo ny valisoa fandraisana: ny mari-pamantarana ny tarehiny, tehirizina ao anaty lisitra manokana ao amin’ny Face++. Antsipiriany ao amin’ny andininy faha-6 sy faha-7.',
              'Hafatra: ireo hafatra an-tsoratra, ao anatin’izany ireo nalefa nandritra ny antso, ny fanomezana ary ny dikantenin’ireo hafatra.',
              'Antso: iza no niantso an’iza, oviana, nandritra ny hafiriana ary tamin’ny vidiny ohatrinona. Tsy voarakitra mihitsy ny sary sy ny feon’ny antso.',
              'Hetsika: tokens, kredy, fanomezana, ambaratonga, asa, fanasana namana, naoty nomena na voaray, fitsidihana mombamomba, sata an-tserasera, fidirana farany ary, ho an’ny vehivavy, fotoana nijanonana an-tserasera.',
              'Fisintonana (vehivavy): fomba nofidiana, firenena, tambajotra, anarana feno, laharan-telefaona na famantarana ny kaonty fandoavana.',
              'Fividianana tokens (lehilahy): fonosana, vidiny, vola ampiasaina, daty sy sata ny fandoavana, laharan’ny fifanakalozana SasPay ary tambajotra nampiasaina. Ny laharan-telefaona na karatra nampidirina tao amin’ny pejy fandoavana dia karakarain’ny SasPay: tsy tehirizin’ny Karea izany. Antsipiriany ao amin’ny andininy faha-8.',
              'Fiarovana: famantarana ny fitaovana, karazana navigateur sy fitaovana, fitatitra sy sazy, laharan-telefaona raha mifandray amin’ny kaonty.',
            ],
          },
          {
            type: 'p',
            text: 'Tsy mitahiry nomeraon’ny karatra banky mihitsy ny Karea.',
          },
        ],
      },
      {
        title: '3. Nahoana no ampiasainay izy ireo',
        blocks: [
          {
            type: 'list',
            items: [
              'Hampandeha ny Karea: kaonty, galeria, antso, hafatra, fanomezana, ambaratonga, asa, fanasana namana.',
              'Hanamarina ny mombamomba ny vehivavy sy hiady amin’ny mombamomba sandoka (andininy faha-6).',
              'Hanome ny valisoa fandraisana indray mandeha monja isaky ny olona: ampitahaina amin’ireo an’ny kaonty efa nahazo azy ny tarehy, ny fitaovana ary ny laharana fisintonana (andininy faha-7).',
              'Handray ny fandoavana ny fividianana tokens (andininy faha-8), hanala ny tokens, hanisa ny kredy ary handoa ny fisintonana.',
              'Hiantoka ny fiarovana: fanaraha-maso, fitatitra, sazy, ady amin’ny fisolokiana sy amin’ny fiverenan’ireo kaonty voarara.',
              'Handika ny hafatra ho amin’ny fitenin’ny rindranasa.',
              'Hamaly ny fangatahanao sy hanaja ny adidinay ara-dalàna.',
            ],
          },
          {
            type: 'p',
            text: 'Fototra ara-dalàna (RGPD): ny fanatanterahana ny fifanarahana (ny tolotra angatahinao), ny tombontsoanay ara-dalàna (fiarovana, ady amin’ny fisolokiana), ny adidinay ara-dalàna ary, ho an’ny fandalinana ny selfie fanamarinana, ny fanekenao, izay omenao rehefa mandefa ny selfie ianao.',
          },
        ],
      },
      {
        title: '4. Izay hitan’ny mpikambana hafa',
        blocks: [
          {
            type: 'p',
            text: 'Ny anaranao, ny sarinao, ny taonanao raha voalaza, ny firenenao, ny satanao (mifandray, tsy mifandray, ao anaty antso) ary ny mari-pamantaranao. Ho an’ny vehivavy: ny vidiny isa-minitra ary, rehefa tratra ny isan’ny naoty farafahakeliny, ny salan’isan’ny naotiny sy ireo mari-pankasitrahana be indrindra voarainy. Rehefa manokatra ny mombamomba mpikambana iray ianao, dia mety ho hitany fa nitsidika azy ianao. Tsiambaratelo ny naoty: tsy hitan’ny vehivavy mihitsy hoe iza no nanome naoty azy.',
          },
        ],
      },
      {
        title: '5. Ireo tolotra mikirakira ny angonao',
        blocks: [
          {
            type: 'p',
            text: 'Tsy mivarotra ny angonao mihitsy ny Karea ary tsy mampiseho dokambarotra. Zaraina amin’ireo tolotra ilaina amin’ny fiasan’ny Karea ihany izy ireo:',
          },
          {
            type: 'table',
            headers: ['Tolotra', 'Anjara asa'],
            rows: [
              ['Supabase', 'Fampiantranoana ny tahiry angona, ny kaonty, ny sary, ny selfie ary ny hafatra'],
              ['Vercel', 'Fampiantranoana ny tranonkala sy ny rindranasa'],
              ['Face++ (Megvii)', 'Fanamarinana ny selfie-n’ny vehivavy (andininy faha-6) sy lisitra manokana ho an’ny valisoa fandraisana (andininy faha-7)'],
              ['SasPay', 'Pejy fandoavana ny fividianana tokens, amin’ny mobile money na karatra (andininy faha-8): mahazo ny adiresy mailakao, ny anaranao, ny fonosana nofidiana sy ny vidiny'],
              ['Agora', 'Fampitana mivantana ny sary sy ny feon’ny antso video (tsy misy firaketana)'],
              ['DeepL', 'Fandikana ho azy ny hafatra voaray ho amin’ny fitenin’ny rindranasa'],
              ['Google', 'Fidirana amin’ny kaonty Google, raha io no safidinao'],
              ['flagcdn.com', 'Fampisehoana ny sarin’ny saina (ny adiresy IP an’ny fitaovanao ihany no raisiny)'],
            ],
          },
          {
            type: 'p',
            text: 'Raha mifandray amin’ny sampan-draharaha mpanjifa amin’ny WhatsApp ianao, dia mandalo amin’ny WhatsApp (Meta) koa ny resakareo. Mety hikirakira ny angonao any ivelan’ny firenenao ireo tolotra ireo, indrindra any Etazonia ary, ho an’ny Face++, any Sina sy Kanada (araka ny politikany momba ny tsiambaratelo). Mety hampita angona amin’ny manampahefana koa izahay rehefa takian’ny lalàna izany.',
          },
        ],
      },
      {
        title: '6. Fanamarinana ny tarehy (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Mba hiadiana amin’ny mombamomba sandoka, manamarina ny mombamombany amin’ny selfie nalaina mivantana ao amin’ny rindranasa ny vehivavy tsirairay. Ny Face++, tolotra an’ny orinasa Megvii, no mandalina ho azy io selfie io. Ny fandalinana dia tsy ilaina afa-tsy hanamarinana fa olona tena misy izy: tarehy iray monja eo amin’ny selfie, mitovy amin’ilay eo amin’ny sary voalohany amin’ny mombamomba, ary vehivavy.',
          },
          {
            type: 'list',
            items: [
              'Alefa any amin’ny Face++: ny selfie sy ny sary voalohany amin’ny mombamomba, avy amin’ny mpizara an’i Karea. Tsy misy fampahalalana hafa alefa: na anarana, na adiresy mailaka, na laharan-telefaona.',
              'Averin’ny Face++: ny isan’ny tarehy, ny tombana ny maha-lahy na maha-vavy ary ny haavon’ny fitoviana eo amin’ireo tarehy roa. Ny Karea no manapa-kevitra araka ireo vokatra ireo; raha tsy ampy izy ireo, ny ekipan’i Karea no mijery ny selfie ary manapa-kevitra.',
              'Tehirizin’ny Karea: ny selfie, ao amin’ny toerana manokana, mandra-pisolo azy ny selfie vaovao na mandra-pamafana ny kaonty; ny vokatry ny fandalinana, raha mbola misy ny kaonty. Tsy asehona amin’ny mpikambana hafa mihitsy ny selfie.',
              'Tehirizin’ny Face++: araka ny politikany momba ny tsiambaratelo, fafan’ny Face++ na atao tsy hahafantarana ny tompony ny sary azony, haingana araka izay azo atao aorian’ny fandalinana.',
            ],
          },
          {
            type: 'p',
            text: 'Tsy ampiasain’ny Karea amin’ny zavatra hafa io selfie io sy ireo vokatra ireo, afa-tsy amin’ity fanamarinana ity ary, ho an’ireo vehivavy mahazo ny valisoa fandraisana, amin’ny fanaraha-maso voalaza ao amin’ny andininy faha-7: tsy misy dokam-barotra, tsy misy famakafakana ny toetranao, tsy misy fivarotana. Na izany aza, ny fepetran’ny Face++ dia mamela azy hampiasa ny angona azony amin’ny fikarohana anatiny, mba hanatsarana ny algorithme-ny.',
          },
        ],
      },
      {
        title: '7. Valisoa fandraisana (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'Indray mandeha monja isaky ny olona no omena ny valisoa fandraisana. Noho izany, mitahiry lisitra manokana misy ny tarehin’ireo vehivavy efa nahazo azy ao amin’ny Face++ ny Karea. Tsy ilaina afa-tsy hisorohana ny olona iray tsy hahazo ny valisoa indroa io lisitra io, ohatra amin’ny kaonty faharoa. Tsy misy mpikambana afaka miditra ao.',
          },
          {
            type: 'list',
            items: [
              'Rehefa ekena ny selfie-n’ny vehivavy iray, dia alefa any amin’ny Face++ izy ary ampitahaina amin’ireo tarehy ao anatin’io lisitra io.',
              'Raha tsy mitovy amin’ny hafa ny tarehiny, dia ampidirina ao amin’ny lisitra ny mari-pamantarana ny tarehiny, mifandray amin’ny famantarana ny kaontiny Karea ihany (tsy misy anarana, na adiresy mailaka, na laharan-telefaona). Avy eo dia aloa ny valisoa.',
              'Raha mitovy amin’ny an’ny kaonty hafa ao amin’ny lisitra ny tarehiny, dia sakanana ny valisoa ary tsy ampidirina ny tarehiny. Afaka manamarina sy manapa-kevitra ny ekipan’i Karea.',
              'Ampitahain’ny Karea koa ny fitaovana nampiasaina sy, amin’ny fotoana fisintonana, ny laharana Mobile Money amin’ireo an’ny kaonty efa nahazo ny valisoa.',
              'Mijanona ao amin’ny lisitra ny mari-pamantarana, na dia efa voafafa aza ny kaonty: raha tsy izany, dia mety hahazo ny valisoa fanindroany amin’ny kaonty vaovao ilay olona. Tsy ampiasain’ny Karea amin’ny zavatra hafa izany.',
            ],
          },
        ],
      },
      {
        title: '8. Fandoavana (SasPay)',
        blocks: [
          {
            type: 'p',
            text: 'Aloa ao amin’ny pejy fandoavana an’ny SasPay ny fividianana tokens, amin’ny mobile money na amin’ny karatra banky. Ny laharan-telefaona na karatra ampidirinao ao dia karakarain’ny SasPay, fa tsy ny Karea mihitsy: tsy mahita ary tsy mitahiry laharana karatra mihitsy ny Karea.',
          },
          {
            type: 'list',
            items: [
              'Alefan’ny Karea any amin’ny SasPay: ny adiresy mailakao, ny anaranao, ny isan’ny tokens, ny vidiny, ny vola ampiasaina ary famantarana ny fandoavana.',
              'Tehirizin’ny Karea: ny fonosana, ny vidiny, ny vola ampiasaina, ny daty sy ny sata ny fandoavana, ny laharan’ny fifanakalozana SasPay ary ny tambajotra nampiasaina. Tehirizina na dia efa voafafa aza ny kaonty ireo fampahalalana ireo, noho ny adidinay ara-dalàna sy ara-kaonty.',
              'Karakarain’ny SasPay araka ny politikany manokana momba ny tsiambaratelo ny angona fandoavanao.',
            ],
          },
        ],
      },
      {
        title: '9. Hafiriana no itehirizanay azy ireo',
        blocks: [
          {
            type: 'list',
            items: [
              'Hafatra (ao anatin’izany ireo nalefa nandritra ny antso sy ny dikanteniny): voafafa ho azy aorian’ny {{messageDays}}. Ankoatra izany: tehirizina mandra-pahavitan’ny fandinihana ny fitatitra ny resaka voatatitra.',
              'Antso video: tsy voarakitra mihitsy.',
              'Selfie fanamarinana: tehirizina mandra-pisolo azy ny selfie vaovao na mandra-pamafana ny kaonty.',
              'Mari-pamantarana ny tarehy ho an’ny valisoa fandraisana: tehirizina ao amin’ny lisitra manokana ao amin’ny Face++, na dia efa voafafa aza ny kaonty, mba tsy hahazoan’ny olona iray io valisoa io indroa fotsiny.',
              'Mombamomba, sary, tantaran’ny antso, tokens, kredy ary naoty: tehirizina raha mbola misy ny kaonty.',
              'Aorian’ny famafana ny kaonty, voafafa ny angonao. Ireto ihany no tavela, noho ny adidinay ara-dalàna sy ny ady amin’ny fisolokiana: ny fividianana sy ny fisintonana efa natao, ny fitatitra nataonao, ireo famantarana voasakana nandritra ny fandrarana, ny mari-pamantarana ny tarehy tehirizina ho an’ny valisoa fandraisana ary ny rakitry ny hetsika nataon’ny ekipa (tehirizina 5 taona).',
            ],
          },
        ],
      },
      {
        title: '10. Fiarovana sy fidirana',
        blocks: [
          {
            type: 'p',
            text: 'Voaaro amin’ny fomba miafina (HTTPS) ny fifandraisana amin’ny Karea. Voatahiry ao amin’ny toerana manokana tsy hitan’ny besinimaro ny selfie fanamarinana. Ny ekipan’i Karea ihany no afaka miditra amin’ny angon’ny mpikambana, rehefa ilaina: fanamarinana, fitatitra, fisintonana na fangatahana fanampiana. Rehefa misy fitatitra, dia afaka mamaky ny resaka voakasika izy.',
          },
        ],
      },
      {
        title: '11. Ny zonao',
        blocks: [
          {
            type: 'p',
            text: 'Afaka mangataka ny hijery ny angonao, hanitsy azy, hamafa azy na hahazo dika mitovy aminy ianao, ary manohitra ny fikirakirana sasany, amin’ny fanoratana any amin’ny {{email}}. Mamaly ao anatin’ny 30 andro izahay. Raha monina ao amin’ny Vondrona Eoropeana ianao, dia afaka mitodika any amin’ny manampahefana miaro ny angona ao amin’ny firenenao koa.',
          },
        ],
      },
      {
        title: '12. Famafana ny kaonty raha angatahina',
        blocks: [
          {
            type: 'p',
            text: 'Manorata any amin’ny {{email}} avy amin’ny adiresy mailaka mifandray amin’ny kaontinao mba hangataka ny famafana azy. Atao ao anatin’ny 30 andro farafahabetsany izany. Voafafa amin’izay ny angonao, afa-tsy ireo voalaza ao amin’ny andininy faha-9. Aza adino ny misintona ny kredinao aloha: very ny tokens sy kredy sisa.',
          },
        ],
      },
      {
        title: '13. Cookies sy fitahirizana ao amin’ny fitaovanao',
        blocks: [
          {
            type: 'p',
            text: 'Izay ilaina amin’ny fiasany ihany no ampiasain’ny Karea: ny fotoam-pidirana (session), ny fiteny nofidiana, famantarana ny fitaovana (fiarovana sy fampiharana ny fandrarana, tehirizina hatramin’ny 400 andro), ny lokon’ny endrika ary, mandritra ny fisoratana anarana fotsiny, ny maha-lahy na maha-vavy nofidiana, ny kaody fanasana ary ny faneken’ireo lahatsoratra ireo. Tsy mampiasa cookies ho an’ny dokambarotra na fitaovana fandrefesana mpitsidika ny Karea.',
          },
        ],
      },
      {
        title: '14. Olona tsy ampy taona',
        blocks: [
          {
            type: 'p',
            text: 'Voarara ho an’ny olona latsaky ny 18 taona ny Karea. Raha fantatray fa an’olona tsy ampy taona ny kaonty iray, dia akatonay izany ary fafanay ny angony.',
          },
        ],
      },
      {
        title: '15. Fanovana',
        blocks: [
          {
            type: 'p',
            text: 'Afaka manova ity politika ity izahay. Aseho eo an-tampon’ny pejy ny daty nanavaozana. Raha misy fiovana lehibe, dia hampahafantarina anao ao amin’ny rindranasa izany.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Fiarovana',
    summary: 'Fanamarinana ny mombamomba, fanaraha-maso ny sary, bokotra Hitatitra ary torohevitra momba ny fitandremana.',
    intro:
      'Tian’ny Karea ho afaka hifampiresaka amim-pitokisana ny tsirairay. Ireto ny ataonay ho fiarovanao, sy izay azonao atao hiarovana ny tenanao.',
    articles: [
      {
        title: 'Mombamomba voamarina',
        blocks: [
          {
            type: 'p',
            text: 'Ny vehivavy tsirairay dia tsy maintsy mampanamarina ny mombamomba azy alohan’ny hisehoany ao amin’ny galeria sy handraisany antso. Maka selfie mivantana izy, ampitahaina ho azy amin’ny sarin’ny mombamomba azy; raha misy fisalasalana, ny ekipan’i Karea no manamarina azy. Mampiseho ny mari-pamantarana « voamarina » fa mitovy amin’ny sariny ilay olona. Raha manova ny sarin’ny mombamomba azy izy, dia manjavona ny mari-pamantarana mandra-pahatongan’ny fanamarinana vaovao.',
          },
          {
            type: 'p',
            text: 'Tandremo: tsy miantoka ny fikasan’ny olona ny mari-pamantarana. Mitandrema amin’ny olona rehetra.',
          },
        ],
      },
      {
        title: 'Sary voadinika',
        blocks: [
          {
            type: 'list',
            items: [
              'Ianao mihitsy no tsy maintsy hita ao amin’ny sary, amin’ny fomba mendrika: tsy misy fitanjahana, tsy misy akanjo anatiny, tsy misy votoaty ara-nofo.',
              'Dinihin’ny ekipan’i Karea ny sary navoaka ary fafany izay tsy manaja ny fitsipika.',
              'Ny famoahana sary voarara, na sarin’olon-kafa, dia mety hiteraka fampiatoana na fanakatonana ny kaonty.',
            ],
          },
        ],
      },
      {
        title: 'Ny bokotra Hitatitra',
        blocks: [
          {
            type: 'p',
            text: 'Raha misy olona mahatonga anao tsy ho tamana, manevateva anao, mampiseho fitanjahana aminao, mangataka vola aminao, toa tsy ampy taona na mampiasa mombamomba sandoka, tatero izy:',
          },
          {
            type: 'list',
            items: [
              'mandritra ny antso, amin’ny bokotra « Hitatitra » eo amin’ny efijerin’ny antso;',
              'avy hatrany aorian’ny antso, ao amin’ny varavarankely miseho;',
              'amin’ny fotoana rehetra, avy eo amin’ny mombamomba azy.',
            ],
          },
          {
            type: 'p',
            text: 'Fidio ny antony ary lazao izay nitranga. Tsiambaratelo ny fitatitranao: tsy fantatr’ilay olona fa ianao no nitatitra. Dinihin’ny ekipan’i Karea ny fitatitra tsirairay ary afaka mampiato na mandrara ny kaonty izy. Tehirizina mandra-pahavitan’ny fandinihana ny resaka voatatitra. Raha tandindonin-doza ianao, antsoy aloha ny polisy ao amin’ny firenenao.',
          },
        ],
      },
      {
        title: 'Torohevitra momba ny fitandremana',
        blocks: [
          {
            type: 'list',
            items: [
              'Aza mandefa vola mihitsy amin’ny mpikambana iray: na Mobile Money, na famindrana vola, na crypto, na karatra fanomezana, na inona na inona tantara lazainy (aretina, tapakila fitaterana, visa, entana voasakana, fampiasam-bola).',
              'Aza mizara ny fampahalalana manokana momba anao: adiresy, toeram-piasana, laharan-telefaona, tambajotra sosialy, fampahalalana momba ny kaonty banky, karapanondro, kaody voaray amin’ny SMS.',
              'Mijanòna ao amin’ny Karea ho an’ny antso sy ny hafatrao. Mitandrema amin’izay olona maika te-hanohy any an-kafa.',
              'Mitandrema amin’ny fanambarana fitiavana haingana loatra sy ireo tantara maika: fomba fanaovana hosoka mahazatra ireo.',
              'Aza manao na inona na inona eo anoloan’ny fakantsary mety hanenenanao: voarara ny firaketana antso, saingy mety hanao izany ny olona tsy marin-toetra.',
              'Raha misy manery anao amin’ny fandrahonana (chantage), aza mandoa, tehirizo ny porofo, tatero ilay olona ary antsoy ny polisy.',
              'Tsy hangataka ny tenimiafinao mihitsy ny Karea, na vola ivelan’ny rindranasa.',
            ],
          },
        ],
      },
      {
        title: 'Mifandraisa aminay',
        blocks: [
          {
            type: 'p',
            text: 'Ho an’izay fanontaniana rehetra momba ny fiarovana, manorata any amin’ny {{email}}. Afaka mifandray amin’ny sampan-draharaha mpanjifa koa ianao avy ao amin’ny pejy Mombamomba.',
          },
        ],
      },
    ],
  },

  charter: {
    title: 'Satan’ny mpamorona',
    summary: 'Ireo fitsipika ho an’ireo vehivavy mandray antso: izay azony, izay voarara ary ny sazy. Izy no fizarana voalohany amin’ny Fepetra fampiasana.',
    date: '23 Desambra 2026',
    intro: 'Ity sata ity dia natao ho an’ireo vehivavy mandray antso ao amin’ny Karea (ireo « mpamorona »). Izy no fizarana voalohany amin’ny Fepetra fampiasana: mihatra koa ny fepetra ankapobeny (fizarana faharoa).',
    articles: [
      {
        title: '1. Izay azonao',
        blocks: [
          {
            type: 'p',
            text: 'Mahazo kredy ianao isaky ny antso sy isaky ny fanomezana voarainao. Ny anjaranao amin’ny token aloan’ilay lehilahy:',
          },
          {
            type: 'list',
            items: [
              'antso amin’ny lehilahy nifidy anao: {{callShare}} amin’ny tokenan’ny antso;',
              'antso kisendrasendra (fomba kisendrasendra): {{hasardShare}} amin’ny tokenan’ny antso;',
              'fanomezana: {{giftShare}} amin’ny sandan’ny fanomezana.',
            ],
          },
          {
            type: 'p',
            text: 'Mety hiova ireo anjara ireo: ity pejy ity dia mampiseho foana izay manan-kery. Ny vidinao isa-minitra dia safidianao amin’ireo novohan’ny ambaratonganao (pejy Fikirana chat). Ny asa sy ny fanasana namana dia mety hanome kredy fanampiny ho anao.',
          },
        ],
      },
      {
        title: '2. Fisintonana ny vola azonao',
        blocks: [
          {
            type: 'list',
            items: [
              'Ampiana ny kredinao ny fitambaran’ny kaontinao, hita ao amin’ny pejy Kredy miaraka amin’ny sandany amin’ny fotoana hisintonana.',
              'Farafahakeliny hisintonana: {{withdrawalMin}}.',
              'Atao amin’ireo fomba atolotra ao amin’ny rindranasa ny fisintonana (ohatra Mobile Money). Dinihin’ny ekipan’i Karea ny fangatahana tsirairay alohan’ny handoavana.',
              'Foanana ny kredy azo tamin’ny hosoka (kaonty sandoka, antso sandoka, antso nifanarahana).',
              'Tsy mpiasan’i Karea ianao: tompon’andraikitra amin’ny fanambarana ny fidiram-bolanao ianao raha takian’ny lalàn’ny firenenao izany.',
            ],
          },
        ],
      },
      {
        title: '3. Ny tambin-karama fandraisana',
        blocks: [
          {
            type: 'p',
            text: 'Aorian’ny fanamarinana ny tavanao, dia mety hahazo tambin-karama fandraisana amin’ny kredy ianao, raha mbola misy toerana. Lazaina aminao ny habetsahany rehefa aloa izy.',
          },
          {
            type: 'list',
            items: [
              'Tambin-karama iray isan’olona: ampitahaina amin’ny tavan’ireo vehivavy efa nahazo azy ny tavanao (Politikan’ny tsiambaratelo, andininy faha-7).',
              'Tsy aloa izy, na mety ho foanana, raha efa nampiasain’ny kaonty hafa nahazo azy ilay fitaovana na ilay laharana fisintonana.',
              'Sintonina toy ny vola hafa azonao izy, manomboka amin’ny farafahakeliny hisintonana.',
            ],
          },
        ],
      },
      {
        title: '4. Izay voarara',
        blocks: [
          {
            type: 'p',
            text: 'Ao amin’ny Karea, voarara tanteraka ny:',
          },
          {
            type: 'list',
            items: [
              'mampiseho fitanjahana na votoaty ara-nofo mandritra ny antso (ary koa amin’ny sary sy ny hafatra);',
              'manome na mangataka laharan-telefaona, tambajotra sosialy na fomba fifandraisana hafa, na manolotra fihaonana ivelan’ny Karea;',
              'mamorona mombamomba sandoka na mampiasa ny sarin’olon-kafa;',
              'misoratra anarana alohan’ny faha-18 taona, na mampiseho olona latsaky ny 18 taona ao anaty antso, na dia any aoriana aza;',
              'mangataka vola na fanomezana ivelan’ny Karea (Mobile Money, famindrana vola, fameno, karatra fanomezana…);',
              'mandrakitra, maka sary na maka ny antso (sarin’efijery, telefaona hafa…), na manaparitaka azy;',
              'manompa, mandrahona na manorisory olona;',
              'mampiseho, manolotra na mamporisika zava-mahadomelina, fitaovam-piadiana na herisetra;',
              'manana kaonty maromaro.',
            ],
          },
          {
            type: 'p',
            text: 'Mihatra koa ireo fitsipika ireo mandritra ny antso tsy voarakitra. Mihatra koa ny fitsipi-pitondran-tena ao amin’ny fepetra ankapobeny (fizarana faharoa amin’ny Fepetra fampiasana, andininy faha-5).',
          },
        ],
      },
      {
        title: '5. Ny sazy',
        blocks: [
          {
            type: 'p',
            text: 'Raha tsy manaja ity sata ity ianao, dia afaka manao ireto ny ekipan’i Karea, araka ny hamafin’ny fahadisoana:',
          },
          {
            type: 'list',
            items: [
              'mandefa fampitandremana aminao manazava ny fitsipika tsy voahaja;',
              'mampiato ny kaontinao mandritra ny fotoana voafetra: mandritra ny fampiatoana, tsy afaka mandray antso na misintona ny kredinao ianao;',
              'mandrara tanteraka ny kaontinao.',
            ],
          },
          {
            type: 'p',
            text: 'Ny fahadisoana lehibe (olona latsaky ny 18 taona, fitanjahana na votoaty ara-nofo, fangatahana vola na hosoka, fandrahonana, zava-mahadomelina, fitaovam-piadiana na herisetra) dia mety hiteraka fandrarana avy hatrany, tsy misy fampitandremana, miaraka amin’ny fahaverezan’ny vola azo: foanana ary tsy aloa ny kredy mbola tsy voasintona.',
          },
          {
            type: 'list',
            items: [
              'Ny fandrarana dia mety hanakana koa ny fitaovanao sy ny laharan-telefaonanao, mba tsy hamoronana kaonty vaovao.',
              'Hitanao ny antony nahatonga ny sazy ary, raha fampiatoana, ny daty iafarany. Afaka manohitra izany ianao amin’ny fanoratana any amin’ny {{email}}.',
            ],
          },
        ],
      },
      {
        title: '6. Fanekena ny sata',
        blocks: [
          {
            type: 'list',
            items: [
              'Ekenao miaraka amin’ny Fepetra fampiasana ity sata ity, rehefa manamarika ny efajoro « Manaiky ny Fepetra fampiasana sy ny Satan’ny mpamorona aho » ianao am-pisoratana anarana.',
              'Raha efa nisoratra anarana ianao, dia efa nanaiky ny Fepetra fampiasana: anisan’izany ity sata ity izao ary mihatra aminao, toy ny fanovana rehetra amin’ny fepetra (fizarana faharoa, andininy faha-19). Hampahafantatra anao indray mandeha ny rindranasa; tsy mila manao na inona na inona ianao ary mitohy ara-dalàna ny antsonao.',
              'Tehirizin’i Karea ny daty sy ny dika amin’ny sata nekenao. Raha miova izy, dia hampahafantatra anao ny rindranasa.',
            ],
          },
        ],
      },
    ],
  },
}

export default mg
