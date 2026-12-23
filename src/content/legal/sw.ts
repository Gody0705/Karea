/**
 * Textes légaux en swahili : traduction de fr.ts (la version française fait foi).
 * Même structure que fr.ts ; {{name}}, {{email}}, {{date}} et {{messageDays}} sont remplacés à l'affichage.
 */
import type { LegalContent } from './types'

const sw: LegalContent = {
  ui: {
    back: 'Rudi',
    lastUpdated: 'Ilisasishwa mwisho: {{date}}',
    date: '23 Desemba 2026',
    publisher: 'Mchapishaji: {{name}}, kampuni iliyosajiliwa Marekani. Mawasiliano: {{email}}. Tovuti: livekarea.app',
    hubTitle: 'Taarifa za kisheria',
    otherPages: 'Soma pia',
    translationNote: 'Hii ni tafsiri. Kukiwa na tofauti yoyote, toleo la Kifaransa ndilo linalotumika.',
    days: { one: 'siku {{n}}', other: 'siku {{n}}' },
    messageDaysUnknown: 'muda mfupi uliowekwa na Karea',
  },

  terms: {
    title: 'Masharti ya matumizi',
    summary: 'Sheria za Karea: umri wa chini, tabia, tokeni, krediti, viwango, kazi, mialiko, kurejeshewa pesa na adhabu.',
    intro:
      'Kwa kufungua akaunti au kutumia Karea, unakubali masharti haya. Yasome kwa makini. Ikiwa hukubaliani nayo, usitumie Karea.',
    articles: [
      {
        title: '1. Huduma',
        blocks: [
          {
            type: 'p',
            text: 'Karea ni programu ya kukutana na kuzungumza kati ya watu wazima, inayolenga simu za video. Inachapishwa na {{name}}. Inakuwezesha kuona galeri ya wasifu, kupiga simu za video (kwa kuchagua mtu au kwa bahati nasibu), kubadilishana ujumbe na kutoa zawadi za mtandaoni. Wanawake ambao wasifu wao umethibitishwa wanaweza kupata krediti na kuzitoa.',
          },
        ],
      },
      {
        title: '2. Ni kwa watu wenye umri wa miaka 18 na zaidi pekee',
        blocks: [
          {
            type: 'p',
            text: 'Karea imetengwa kikamilifu kwa watu wenye umri wa miaka 18 au zaidi pekee. Unapojisajili, unathibitisha hili kwa kuweka alama kwenye kisanduku kilichowekwa kwa ajili hiyo. Karea inaweza kukuomba uthibitisho wa umri wakati wowote. Akaunti ya mtu mwenye umri mdogo inafungwa kabisa. Hakikisha pia kwamba matumizi ya Karea yanaruhusiwa nchini mwako.',
          },
        ],
      },
      {
        title: '3. Akaunti yako',
        blocks: [
          {
            type: 'list',
            items: [
              'Unajisajili kwa anwani ya barua pepe na nenosiri, au kwa akaunti yako ya Google.',
              'Akaunti moja tu kwa kila mtu. Unawajibika kwa kila kinachofanywa kwa akaunti yako: weka nenosiri lako siri.',
              'Jinsia uliyochagua wakati wa kujisajili ni ya kudumu, kwa sababu ndiyo inayoamua jinsi Karea inavyofanya kazi. Kutaja jinsia isiyo ya kweli ni udanganyifu.',
              'Jina lako la kwanza na picha zako lazima viwe vyako na viwe sahihi. Picha lazima zikuonyeshe wewe mwenyewe.',
            ],
          },
        ],
      },
      {
        title: '4. Uthibitishaji wa wasifu wa wanawake',
        blocks: [
          {
            type: 'p',
            text: 'Ili kuonekana kwenye galeri, kupokea simu na kupata krediti, mwanamke lazima athibitishe wasifu wake. Anapiga selfie moja kwa moja kwa kamera. Selfie hii inalinganishwa kiotomatiki na picha yake ya wasifu; kukiwa na shaka, timu ya Karea huikagua. Uthibitishaji ukifaulu, beji ya “Wasifu umethibitishwa” inaonekana kwenye wasifu wake. Kubadilisha picha ya wasifu kunaondoa beji hadi uthibitishaji mpya ufanyike. Beji inathibitisha tu kwamba mtu huyo anafanana na picha yake: haihakikishi nia yake.',
          },
        ],
      },
      {
        title: '5. Sheria za tabia',
        blocks: [
          { type: 'p', text: 'Kwenye Karea, ni marufuku kabisa:' },
          {
            type: 'list',
            items: [
              'kuonyesha uchi, kwenye picha, ujumbe au simu;',
              'kuchapisha, kuonyesha au kuomba maudhui ya ngono, au kutoa huduma za ngono;',
              'kutoa au kutafuta huduma ya escort au ya ukahaba;',
              'kutapeli: kuomba pesa, kumtishia mtu ili upate pesa au kitu (blackmail), kuahidi faida au uwekezaji, kubuni dharura;',
              'kunyanyasa: kutukana, kutishia, kudhalilisha, kutoa matamshi ya chuki, kuendelea kusisitiza baada ya kukataliwa;',
              'kumshirikisha mtu aliye chini ya umri wa miaka 18, hata akionekana nyuma tu;',
              'kurekodi, kupiga video au kupiga picha ya skrini ya simu au mazungumzo, na kuyasambaza;',
              'kufungua wasifu bandia, kutumia picha za mtu mwingine au kujifanya mtu mwingine;',
              'kufanya matangazo, kutuma barua taka (spam) au kuwavuta wanachama kwenda kwenye huduma nyingine za kulipia;',
              'kudanganya ili kupata tokeni, krediti, zawadi za kazi au bonasi za mwaliko (akaunti bandia, simu bandia, simu za kupanga…);',
              'kukwepa adhabu, kwa mfano kwa kufungua akaunti mpya.',
            ],
          },
          {
            type: 'p',
            text: 'Sheria hizi zinatumika pia wakati wa simu za video, hata kama hazirekodiwi.',
          },
        ],
      },
      {
        title: '6. Tokeni',
        blocks: [
          {
            type: 'p',
            text: 'Tokeni ni pesa ya mtandaoni ya Karea. Zinatumika kulipia simu za video na zawadi. Zinaweza kununuliwa kwa vifurushi, kwa bei na kwa njia za malipo zinazoonyeshwa kwenye programu wakati wa kununua, au kutolewa bure na Karea (bonasi, ukarimu wa timu). Karea haihifadhi kamwe namba ya kadi ya benki.',
          },
          {
            type: 'list',
            items: [
              'Simu na mtu uliyemchagua: bei kwa dakika inaonyeshwa kwenye wasifu wake kabla ya simu. Inawekwa mwanzoni mwa simu.',
              'Simu ya bahati nasibu (Bahati nasibu): bei inaonyeshwa kwenye ukurasa wa Bahati nasibu. Inalipwa na mwanamume, bila kujali ni nani aliyeanzisha simu.',
              'Tokeni zinakatwa wakati wa simu. Simu inasimama salio lisipotosha tena.',
              'Zawadi: wanaume wanaweza kuwapa wanawake zawadi, kwenye ujumbe au wakati wa simu. Zawadi ikishatumwa, haiwezi kurudishwa.',
            ],
          },
          {
            type: 'p',
            text: 'Tokeni hazina thamani yoyote nje ya Karea. Haziwezi kuuzwa tena, kuhamishiwa kwa mtu mwingine, wala kubadilishwa kuwa pesa.',
          },
        ],
      },
      {
        title: '7. Krediti za wanawake na utoaji wa pesa',
        blocks: [
          {
            type: 'p',
            text: 'Mwanamke aliyethibitishwa hupokea krediti anapopigiwa simu na anapopewa zawadi. Sehemu anayopokea na thamani ya krediti wakati wa kutoa pesa zinaonyeshwa kwenye programu.',
          },
          {
            type: 'list',
            items: [
              'Utoaji wa pesa unafanywa kupitia njia zinazopendekezwa kwenye programu (kwa mfano Mobile Money). Kunaweza kuwa na kiasi cha chini.',
              'Krediti zilizoombwa huondolewa kwenye salio mara tu ombi linapotumwa. Timu ya Karea hukagua ombi kisha hufanya malipo.',
              'Ombi likikataliwa, krediti hurudishwa.',
              'Karea inaweza kuzuia au kukataa utoaji wa pesa ikiwa kuna shaka ya udanganyifu, na kufuta krediti zilizopatikana kwa kudanganya.',
              'Wanawake si waajiriwa wa Karea. Kila mmoja anawajibika kutangaza mapato yake ikiwa sheria ya nchi yake inahitaji hivyo.',
            ],
          },
        ],
      },
      {
        title: '8. Viwango',
        blocks: [
          {
            type: 'list',
            items: [
              'Kiwango cha mwanamke kinahesabiwa kiotomatiki kulingana na krediti alizopata wiki hii au wiki iliyopita (Jumatatu hadi Jumapili, saa za Kinshasa).',
              'Kila kiwango kinafungua bei ya juu kwa dakika. Mwanamke mwenyewe anachagua bei yake kati ya bei za viwango alivyofikia, na anaweza kuibadilisha wakati wowote.',
              'Kiwango hakiwezi kushuka zaidi ya kiwango kimoja kwa wiki.',
              'Karea inaweza, kwa njia ya kipekee, kumhakikishia mwanamke kiwango cha chini kwa kipindi chenye kikomo.',
              'Viwango, krediti zinazohitajika na bei zinaonyeshwa kwenye ukurasa wa Kiwango wa programu na vinaweza kubadilika.',
            ],
          },
        ],
      },
      {
        title: '9. Kazi',
        blocks: [
          {
            type: 'p',
            text: 'Wanawake waliothibitishwa wanaweza kukamilisha kazi za kila siku au za kila wiki (muda wa kuwa mtandaoni, simu, majibu ya ujumbe, krediti za wiki). Malengo na zawadi zinaonyeshwa kwenye ukurasa wa Kazi. Zawadi inadaiwa mara moja tu kwa siku au kwa wiki na inaongezwa kwenye krediti. Haihesabiwi kwa kiwango wala kwa kazi nyingine. Karea inaweza kufuta zawadi iliyopatikana kwa kudanganya.',
          },
        ],
      },
      {
        title: '10. Mialiko',
        blocks: [
          {
            type: 'list',
            items: [
              'Kila mwanamke aliyethibitishwa ana msimbo na kiungo cha mwaliko, kwenye ukurasa wa Alika.',
              'Msimbo unaingizwa wakati wa kujisajili tu. Mtu ana mwalikaji mmoja tu na hawezi kujialika mwenyewe.',
              'Mwaliko unahesabiwa pale wasifu wa mwanamke mpya aliyejisajili (aliyealikwa) unapothibitishwa.',
              'Kwa muda wenye kikomo, mwalikaji hupokea bonasi sawa na asilimia fulani ya mapato ya aliyealikwa wake. Bonasi hii hulipwa na Karea: haipunguzi mapato ya aliyealikwa. Muda na asilimia vinaonyeshwa kwenye ukurasa wa Alika.',
              'Hakuna bonasi ikiwa mwalikaji amefungiwa au hajathibitishwa tena. Bonasi zilizopatikana kwa kudanganya (akaunti bandia, akaunti za kupanga) zinafutwa.',
            ],
          },
        ],
      },
      {
        title: '11. Ukadiriaji na beji',
        blocks: [
          {
            type: 'p',
            text: 'Baada ya simu ya video, mwanamume anaweza kumkadiria mwanamke na kumpa beji. Ukadiriaji hauwezi kubadilishwa tena. Mwanamke haoni kamwe nani alimkadiria, na hakuna kinachoonyeshwa kabla ya idadi ya chini ya ukadiriaji. Beji ya “Chaguo la Karea” ni uteuzi wa timu: si ukadiriaji na haihesabiwi kwenye wastani.',
          },
        ],
      },
      {
        title: '12. Kurejeshewa pesa',
        blocks: [
          {
            type: 'list',
            items: [
              'Pesa za tokeni ambazo tayari zimetumika (simu, zawadi) hazirudishwi.',
              'Pesa za tokeni zilizonunuliwa na ambazo hazijatumika hazirudishwi, isipokuwa ikiwa sheria ya nchi yako inalazimisha hivyo.',
              'Kukiwa na hitilafu ya kiufundi (malipo yamekatwa bila kupokea tokeni, malipo mara mbili, tokeni kukatwa kwa sababu ya hitilafu ya Karea), tuandikie kwa {{email}} ndani ya siku 30 ukieleza maelezo yote. Baada ya ukaguzi, Karea inakurudishia tokeni au inakurejeshea malipo.',
              'Ukiwa mwathirika wa utapeli uliothibitishwa kwenye Karea, timu inaweza kuamua kukurudishia salio.',
              'Tokeni zinazotolewa bure na Karea haziwezi kamwe kurudishwa kwa pesa wala kubadilishwa kuwa pesa.',
            ],
          },
        ],
      },
      {
        title: '13. Ripoti',
        blocks: [
          {
            type: 'p',
            text: 'Unaweza kuripoti mtu wakati wa simu, mara tu baada ya simu au kutoka kwenye wasifu wake, kwa kitufe cha “Ripoti”. Ripoti yako ni ya siri: mtu huyo hajui nani alimripoti. Timu ya Karea inakagua kila ripoti na inaweza kusoma mazungumzo yanayohusika. Mazungumzo yaliyoripotiwa huhifadhiwa hadi ripoti ishughulikiwe. Ripoti za uongo zinazofanywa kwa nia ya kudhuru ni marufuku.',
          },
        ],
      },
      {
        title: '14. Kusimamishwa na kufungwa kwa akaunti',
        blocks: [
          {
            type: 'list',
            items: [
              'Usipoheshimu masharti haya, Karea inaweza, kulingana na uzito wa kosa: kuondoa maudhui au picha, kuondoa beji, kusimamisha akaunti kwa muda wenye kikomo, au kuifungia kabisa.',
              'Makosa makubwa (mtu mwenye umri mdogo, maudhui ya ngono, utapeli, vitisho) yanaweza kusababisha kufungiwa mara moja bila onyo.',
              'Kufungiwa kunaweza pia kuzuia vifaa na namba ya simu vilivyotumika, ili kuzuia kufunguliwa kwa akaunti mpya.',
              'Mwenye akaunti iliyosimamishwa au kufungiwa anaona sababu na, kwa kusimamishwa, tarehe ya mwisho wake. Anaweza kupinga uamuzi kwa kuandika kwa {{email}}.',
              'Wakati wa kusimamishwa au baada ya kufungiwa, utoaji wa pesa hauwezekani. Tokeni na krediti zilizopatikana kwa udanganyifu zinaweza kufutwa.',
            ],
          },
        ],
      },
      {
        title: '15. Kufuta akaunti yako',
        blocks: [
          {
            type: 'p',
            text: 'Unaweza kuomba akaunti yako ifutwe wakati wowote kwa kuandika kwa {{email}} kutoka kwa anwani ya barua pepe ya akaunti yako. Timu inaifuta ndani ya muda usiozidi siku 30. Toa krediti zako kabla: tokeni na krediti zilizobaki zinapotea akaunti inapofutwa, na kufutwa huko ni kwa kudumu.',
          },
        ],
      },
      {
        title: '16. Maudhui yako',
        blocks: [
          {
            type: 'p',
            text: 'Picha zako na ujumbe wako vinabaki kuwa mali yako. Unaipa Karea ruhusa ya kuvihifadhi na kuvionyesha kwenye programu, bila malipo, maadamu akaunti yako ipo. Karea inaweza kuondoa maudhui yoyote yanayokiuka masharti haya.',
          },
        ],
      },
      {
        title: '17. Uwajibikaji',
        blocks: [
          {
            type: 'p',
            text: 'Karea inatolewa kama ilivyo, bila hakikisho kwamba huduma itapatikana kila wakati au bila hitilafu. Karea haihakikishi kwamba mtu fulani atapatikana wala ubora wa muunganisho. Karea haiwajibiki kwa yale wanachama wanayoambiana au kufanyiana, wala kwa pesa zilizotumwa kwa mwanachama nje ya programu. Kwa kadiri inavyoruhusiwa na sheria, uwajibikaji wa Karea una kikomo cha kiasi ulichoilipa Karea katika miezi mitatu iliyopita.',
          },
        ],
      },
      {
        title: '18. Haki miliki',
        blocks: [{ type: 'p', text: 'Jina Karea, nembo yake, muundo wake na msimbo wake wa programu ni mali ya {{name}}.' }],
      },
      {
        title: '19. Mabadiliko',
        blocks: [
          {
            type: 'p',
            text: 'Karea inaweza kubadilisha masharti haya. Tarehe ya kusasishwa inaonyeshwa juu ya ukurasa. Kukiwa na mabadiliko muhimu, utajulishwa kwenye programu. Kuendelea kutumia Karea baada ya mabadiliko kunamaanisha kwamba unayakubali.',
          },
        ],
      },
      {
        title: '20. Sheria inayotumika na mawasiliano',
        blocks: [
          {
            type: 'p',
            text: 'Masharti haya yanaongozwa na sheria ya Jimbo la New Mexico (Marekani), bila kukunyima ulinzi wa lazima wa sheria ya nchi unayoishi. Kukiwa na tatizo, kwanza tuandikie kwa {{email}}: tutatafuta suluhisho pamoja nawe.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Sera ya faragha',
    summary: 'Data gani Karea inakusanya, kwa nini, inashirikiwa na huduma zipi na inahifadhiwa kwa muda gani.',
    intro:
      'Sera hii inaeleza data gani Karea inakusanya, kwa nini, inashirikiwa na nani na inahifadhiwa kwa muda gani. Inatumika kwa wanachama wote, katika nchi zote, ikiwemo Umoja wa Ulaya (GDPR).',
    articles: [
      {
        title: '1. Nani anawajibika kwa data yako',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, kampuni iliyosajiliwa Marekani, mchapishaji wa Karea. Kwa swali lolote kuhusu data yako: {{email}}.',
          },
        ],
      },
      {
        title: '2. Data inayokusanywa',
        blocks: [
          {
            type: 'list',
            items: [
              'Akaunti: anwani ya barua pepe, nenosiri (linahifadhiwa kwa njia iliyosimbwa, haliwezi kusomwa kamwe na timu) au taarifa za akaunti yako ya Google (jina, anwani ya barua pepe), jinsia, nchi (inapendekezwa kulingana na nchi ya muunganisho wako, bila kuhifadhi anwani yako ya IP; unaweza kuibadilisha), tarehe ya kuzaliwa ukiiandika, tarehe uliyokubali maandishi haya.',
              'Wasifu: jina la kwanza, picha, na taarifa unazoongeza kwenye wasifu wako.',
              'Selfie ya uthibitisho (wanawake): selfie iliyopigwa moja kwa moja na matokeo ya uchambuzi wake wa kiotomatiki (kufanana na picha ya wasifu, makadirio ya jinsia). Kwa wanaopokea bonasi ya kukaribishwa: alama ya uso wao, inayohifadhiwa katika orodha binafsi kwenye Face++.',
              'Ujumbe: ujumbe ulioandikwa, ikiwemo ule uliotumwa wakati wa simu, zawadi na tafsiri za ujumbe.',
              'Simu: nani alimpigia nani, lini, kwa muda gani na kwa bei gani. Picha na sauti za simu hazirekodiwi kamwe.',
              'Shughuli: tokeni, krediti, zawadi, kiwango, kazi, mialiko, ukadiriaji uliotoa au kupokea, kutembelewa kwa wasifu, hali ya kuwa mtandaoni, mara ya mwisho kuingia na, kwa wanawake, muda uliotumika mtandaoni.',
              'Utoaji wa pesa (wanawake): njia iliyochaguliwa, nchi, mtandao, jina kamili, namba ya simu au kitambulisho cha akaunti ya malipo.',
              'Ununuzi wa tokeni (wanaume): kifurushi, bei, sarafu, tarehe na hali ya malipo, namba ya muamala wa SasPay na mtandao uliotumika. Namba ya simu au ya kadi iliyoingizwa kwenye ukurasa wa malipo inashughulikiwa na SasPay: Karea haiihifadhi.',
              'Usalama: kitambulisho cha kifaa, aina ya kivinjari na ya kifaa, ripoti na adhabu, namba ya simu ikiwa imeunganishwa na akaunti.',
            ],
          },
          {
            type: 'p',
            text: 'Karea haihifadhi kamwe namba ya kadi ya benki.',
          },
        ],
      },
      {
        title: '3. Kwa nini tunaitumia',
        blocks: [
          {
            type: 'list',
            items: [
              'Kuendesha Karea: akaunti, galeri, simu, ujumbe, zawadi, viwango, kazi, mialiko.',
              'Kuthibitisha wasifu wa wanawake na kupambana na wasifu bandia.',
              'Kutoa bonasi ya kukaribishwa mara moja tu kwa kila mtu: uso, kifaa na namba ya kutoa pesa hulinganishwa na vile vya akaunti zilizokwisha kuipokea.',
              'Kupokea malipo ya ununuzi wa tokeni, kukata tokeni, kuhesabu krediti na kulipa utoaji wa pesa.',
              'Kuhakikisha usalama: udhibiti wa maudhui, ripoti, adhabu, kupambana na udanganyifu na kuzuia akaunti zilizofungiwa zisirudi.',
              'Kutafsiri ujumbe kwa lugha ya programu.',
              'Kujibu maombi yako na kutimiza wajibu wetu wa kisheria.',
            ],
          },
          {
            type: 'p',
            text: 'Misingi ya kisheria (GDPR): utekelezaji wa mkataba (huduma unayoomba), maslahi yetu halali (usalama, kupambana na udanganyifu), wajibu wetu wa kisheria na, kwa uchambuzi wa selfie ya uthibitisho, idhini yako, unayoitoa kwa kutuma selfie.',
          },
        ],
      },
      {
        title: '4. Kile wanachama wengine wanaona',
        blocks: [
          {
            type: 'p',
            text: 'Jina lako la kwanza, picha zako, umri wako ikiwa umeuandika, nchi yako, hali yako (mtandaoni, nje ya mtandao, kwenye simu) na beji zako. Kwa wanawake: bei yao kwa dakika na, baada ya kufikia idadi ya chini ya ukadiriaji, wastani wa ukadiriaji wao na beji zao zinazotolewa mara nyingi zaidi. Unapofungua wasifu wa mwanachama, anaweza kuona kwamba umemtembelea. Ukadiriaji ni wa siri: mwanamke haoni kamwe nani alimkadiria.',
          },
        ],
      },
      {
        title: '5. Huduma zinazoshughulikia data yako',
        blocks: [
          {
            type: 'p',
            text: 'Karea haiuzi kamwe data yako na haionyeshi matangazo. Data yako inashirikiwa tu na huduma zinazohitajika ili Karea ifanye kazi:',
          },
          {
            type: 'table',
            headers: ['Huduma', 'Jukumu'],
            rows: [
              ['Supabase', 'Kuhifadhi (hosting) hifadhidata, akaunti, picha, selfie na ujumbe'],
              ['Vercel', 'Kuhifadhi (hosting) tovuti na programu'],
              ['Face++ (Megvii)', 'Uchambuzi wa kiotomatiki wa selfie ya uthibitisho: kulinganisha na picha ya wasifu na kukadiria jinsia; bonasi ya kukaribishwa: orodha binafsi ya nyuso za wanawake walioipokea'],
              ['SasPay', 'Malipo ya ununuzi wa tokeni (pesa kwa simu au kadi): inapokea anwani yako ya barua pepe, jina lako la kwanza, kifurushi ulichochagua na bei yake'],
              ['Agora', 'Kusafirisha moja kwa moja picha na sauti za simu za video (bila kurekodi)'],
              ['DeepL', 'Tafsiri ya kiotomatiki ya ujumbe uliopokelewa kwa lugha ya programu'],
              ['Google', 'Kuingia kwa akaunti ya Google, ukichagua njia hii'],
              ['flagcdn.com', 'Kuonyesha picha za bendera (inapokea tu anwani ya IP ya kifaa chako)'],
            ],
          },
          {
            type: 'p',
            text: 'Ukiwasiliana na huduma kwa wateja kupitia WhatsApp, mawasiliano yenu pia yanapita kupitia WhatsApp. Huduma hizi zinaweza kushughulikia data yako nje ya nchi yako, hasa Marekani. Tunaweza pia kuwasilisha data kwa mamlaka pale sheria inapohitaji.',
          },
        ],
      },
      {
        title: '6. Tunaihifadhi kwa muda gani',
        blocks: [
          {
            type: 'list',
            items: [
              'Ujumbe (ikiwemo ule uliotumwa wakati wa simu na tafsiri zake): unafutwa kiotomatiki baada ya {{messageDays}}. Isipokuwa: mazungumzo yaliyoripotiwa huhifadhiwa hadi ripoti ishughulikiwe.',
              'Simu za video: hazirekodiwi kamwe.',
              'Selfie ya uthibitisho: inahifadhiwa hadi selfie mpya itakapochukua nafasi yake au hadi akaunti ifutwe.',
              'Alama ya uso kwa ajili ya bonasi ya kukaribishwa: inahifadhiwa katika orodha binafsi ya Face++, hata baada ya akaunti kufutwa, ili tu mtu yule yule asipokee bonasi hii mara mbili.',
              'Wasifu, picha, historia ya simu, tokeni, krediti na ukadiriaji: vinahifadhiwa maadamu akaunti ipo.',
              'Baada ya akaunti kufutwa, data yako inafutwa. Vinabaki tu, kwa ajili ya wajibu wetu wa kisheria na kupambana na udanganyifu: ununuzi na utoaji wa pesa uliofanyika, ripoti ulizotoa, vitambulisho vilivyozuiwa wakati wa kufungiwa, alama ya uso iliyohifadhiwa kwa ajili ya bonasi ya kukaribishwa na kumbukumbu za vitendo vya timu (zinahifadhiwa kwa miaka 5).',
            ],
          },
        ],
      },
      {
        title: '7. Usalama na ufikiaji',
        blocks: [
          {
            type: 'p',
            text: 'Mawasiliano na Karea yamesimbwa (HTTPS). Selfie za uthibitisho zinahifadhiwa katika sehemu ya faragha. Ni timu ya Karea pekee inayofikia data za wanachama, pale inapohitajika: uthibitishaji, ripoti, utoaji wa pesa au ombi la msaada. Wakati wa ripoti, inaweza kusoma mazungumzo yanayohusika.',
          },
        ],
      },
      {
        title: '8. Haki zako',
        blocks: [
          {
            type: 'p',
            text: 'Unaweza kuomba kuona data yako, kuirekebisha, kuifuta au kupokea nakala yake, na kupinga baadhi ya matumizi yake, kwa kuandika kwa {{email}}. Tunajibu ndani ya siku 30. Ikiwa unaishi katika Umoja wa Ulaya, unaweza pia kuwasiliana na mamlaka ya ulinzi wa data ya nchi yako.',
          },
        ],
      },
      {
        title: '9. Kufuta akaunti kwa ombi',
        blocks: [
          {
            type: 'p',
            text: 'Tuandikie kwa {{email}} kutoka kwa anwani ya barua pepe ya akaunti yako ili kuomba ifutwe. Inafutwa ndani ya muda usiozidi siku 30. Kisha data yako inafutwa, isipokuwa ile iliyotajwa katika kifungu cha 6. Kumbuka kutoa krediti zako kabla: tokeni na krediti zilizobaki zinapotea.',
          },
        ],
      },
      {
        title: '10. Vidakuzi na uhifadhi kwenye kifaa chako',
        blocks: [
          {
            type: 'p',
            text: 'Karea inatumia tu kile kinachohitajika ili ifanye kazi: kipindi cha kuingia, lugha uliyochagua, kitambulisho cha kifaa (usalama na utekelezaji wa kufungiwa, kinahifadhiwa hadi siku 400), mandhari ya rangi na, wakati wa kujisajili tu, jinsia uliyochagua, msimbo wa mwaliko na kukubali kwako maandishi haya. Karea haitumii vidakuzi vya matangazo wala zana za kupima idadi ya wageni.',
          },
        ],
      },
      {
        title: '11. Watu wenye umri mdogo',
        blocks: [
          {
            type: 'p',
            text: 'Karea ni marufuku kwa watu walio chini ya miaka 18. Tukigundua kwamba akaunti ni ya mtu mwenye umri mdogo, tunaifunga na kufuta data yake.',
          },
        ],
      },
      {
        title: '12. Mabadiliko',
        blocks: [
          {
            type: 'p',
            text: 'Tunaweza kubadilisha sera hii. Tarehe ya kusasishwa inaonyeshwa juu ya ukurasa. Kukiwa na mabadiliko muhimu, utajulishwa kwenye programu.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Usalama',
    summary: 'Uthibitishaji wa wasifu, ukaguzi wa picha, kitufe cha Ripoti na ushauri wa tahadhari.',
    intro:
      'Karea inataka kila mtu aweze kuzungumza kwa kuaminiana. Haya ndiyo tunayofanya kwa ajili ya usalama wako, na unachoweza kufanya ili kujilinda.',
    articles: [
      {
        title: 'Wasifu uliothibitishwa',
        blocks: [
          {
            type: 'p',
            text: 'Kila mwanamke lazima athibitishe wasifu wake kabla ya kuonekana kwenye galeri na kupokea simu. Anapiga selfie moja kwa moja, inayolinganishwa kiotomatiki na picha yake ya wasifu; kukiwa na shaka, timu ya Karea huikagua. Beji ya “Wasifu umethibitishwa” inaonyesha kwamba mtu huyo anafanana na picha yake. Akibadilisha picha yake ya wasifu, beji inatoweka hadi uthibitishaji mpya ufanyike.',
          },
          {
            type: 'p',
            text: 'Tahadhari: beji haihakikishi nia ya mtu. Kuwa mwangalifu na kila mtu.',
          },
        ],
      },
      {
        title: 'Picha zinazokaguliwa',
        blocks: [
          {
            type: 'list',
            items: [
              'Picha lazima zikuonyeshe wewe mwenyewe, kwa heshima: bila uchi, bila nguo za ndani, bila maudhui ya ngono.',
              'Timu ya Karea hukagua picha zinazochapishwa na kufuta zile zisizofuata sheria.',
              'Kuchapisha picha zilizokatazwa, au picha za mtu mwingine, kunaweza kusababisha akaunti kusimamishwa au kufungwa.',
            ],
          },
        ],
      },
      {
        title: 'Kitufe cha Ripoti',
        blocks: [
          {
            type: 'p',
            text: 'Mtu akikufanya ujisikie vibaya, akikutukana, akikuonyesha uchi, akikuomba pesa, akionekana kuwa na umri mdogo au akitumia wasifu bandia, mripoti:',
          },
          {
            type: 'list',
            items: [
              'wakati wa simu, kwa kitufe cha “Ripoti” kwenye skrini ya simu;',
              'mara tu baada ya simu, kwenye dirisha linalojitokeza;',
              'wakati wowote, kutoka kwenye wasifu wake.',
            ],
          },
          {
            type: 'p',
            text: 'Chagua sababu na ueleze kilichotokea. Ripoti yako ni ya siri: mtu huyo hajui kuwa ni wewe. Timu ya Karea inakagua kila ripoti na inaweza kusimamisha au kufungia akaunti. Mazungumzo yaliyoripotiwa huhifadhiwa hadi ripoti ishughulikiwe. Ukiwa hatarini, wasiliana kwanza na polisi wa nchi yako.',
          },
        ],
      },
      {
        title: 'Ushauri wa tahadhari',
        blocks: [
          {
            type: 'list',
            items: [
              'Usimtumie kamwe mwanachama pesa: wala kwa Mobile Money, wala kwa uhamisho wa benki, wala kwa sarafu za kidijitali (crypto), wala kwa kadi ya zawadi, hadithi iwe yoyote (ugonjwa, tiketi ya usafiri, viza, kifurushi kilichokwama, uwekezaji).',
              'Usishiriki taarifa zako binafsi: anwani, mahali pa kazi, namba ya simu, mitandao ya kijamii, taarifa za benki, kitambulisho, misimbo inayopokelewa kwa SMS.',
              'Baki kwenye Karea kwa simu zako na ujumbe wako. Kuwa mwangalifu na mtu anayetaka kuhamia haraka mahali pengine.',
              'Kuwa mwangalifu na matamko ya mapenzi ya haraka sana na hadithi za dharura: hizi ni mbinu za kawaida za utapeli.',
              'Usifanye chochote mbele ya kamera ambacho unaweza kujutia: kurekodi simu ni marufuku, lakini mtu asiye mwaminifu anaweza kufanya hivyo.',
              'Ukitishiwa ili utoe pesa (blackmail), usilipe, hifadhi ushahidi, mripoti mtu huyo na uwasiliane na polisi.',
              'Karea haitakuomba kamwe nenosiri lako, wala pesa nje ya programu.',
            ],
          },
        ],
      },
      {
        title: 'Wasiliana nasi',
        blocks: [
          {
            type: 'p',
            text: 'Kwa swali lolote kuhusu usalama, tuandikie kwa {{email}}. Unaweza pia kuwasiliana na huduma kwa wateja kutoka kwenye Wasifu wako.',
          },
        ],
      },
    ],
  },
}

export default sw
