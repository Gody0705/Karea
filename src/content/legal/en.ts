/**
 * Textes légaux en anglais : traduction de fr.ts (la version française fait foi).
 * Même structure que fr.ts ; {{name}}, {{email}}, {{date}} et {{messageDays}} sont remplacés à l'affichage.
 */
import type { LegalContent } from './types'

const en: LegalContent = {
  ui: {
    back: 'Back',
    lastUpdated: 'Last updated: {{date}}',
    date: 'December 23, 2026',
    publisher: 'Publisher: {{name}}, a company registered in the United States. Contact: {{email}}. Website: livekarea.app',
    hubTitle: 'Legal information',
    otherPages: 'See also',
    translationNote: 'This is a translation. If there is any difference, the French version prevails.',
    days: { one: '{{n}} day', other: '{{n}} days' },
    messageDaysUnknown: 'a short period set by Karea',
    supportWhatsappUnknown: 'the number shown in the app',
    credits: { one: '{{n}} credit', other: '{{n}} credits' },
    withdrawalMinNone: 'none',
    withdrawalMinUnknown: 'the amount shown on the Credits page',
    shareUnknown: 'the share shown in the app',
    termsCharterPart: 'Part one: Creator Charter',
    termsGeneralPart: 'Part two: General terms',
  },

  terms: {
    title: 'Terms of use',
    summary: 'Karea’s rules: Creator Charter, minimum age, conduct, tokens, credits, levels, tasks, referrals, refunds and sanctions.',
    intro:
      'By creating an account or using Karea, you accept these terms. Read them carefully. If you do not agree, do not use Karea. They have two parts: the Creator Charter (part one), for women who receive calls, and the general terms (part two), for all members.',
    articles: [
      {
        title: '1. The service',
        blocks: [
          {
            type: 'p',
            text: 'Karea is a dating and chat app for adults, built around video calls. It is published by {{name}}. It lets you see a gallery of profiles, make video calls (by choosing a person or at random), exchange messages and give virtual gifts. Women whose profile is verified can earn credits and withdraw them.',
          },
        ],
      },
      {
        title: '2. For people aged 18 and over only',
        blocks: [
          {
            type: 'p',
            text: 'Karea is strictly for people aged 18 or over. When you sign up, you confirm this by ticking the box “I accept the Terms of use and the Creator Charter”. Karea may ask you for proof of age at any time. The account of a minor is closed permanently. Also check that using Karea is allowed in your country.',
          },
        ],
      },
      {
        title: '3. Your account',
        blocks: [
          {
            type: 'list',
            items: [
              'You sign up with an email address and a password, or with your Google account.',
              'Only one account per person. You are responsible for what is done with your account: keep your password secret.',
              'The gender you choose when you sign up is final, because it determines how Karea works. Giving a false gender is fraud.',
              'Your first name and your photos must be your own and must be accurate. The photos must show you, yourself.',
            ],
          },
        ],
      },
      {
        title: '4. Verification of women’s profiles',
        blocks: [
          {
            type: 'p',
            text: 'To appear in the gallery, receive calls and earn credits, a woman must have her profile verified. She takes a live selfie with the camera. This selfie is automatically compared with her profile photo; if there is any doubt, the Karea team checks it. If the verification succeeds, a “Verified” badge is shown on her profile. Changing her profile photo removes the badge until a new verification. The badge only confirms that the person looks like her photo: it does not guarantee her intentions.',
          },
        ],
      },
      {
        title: '5. Rules of conduct',
        blocks: [
          { type: 'p', text: 'On Karea, it is strictly forbidden to:' },
          {
            type: 'list',
            items: [
              'show nudity, in photos, messages or calls;',
              'post, show or ask for sexual content, or offer sexual services;',
              'offer or look for escort or prostitution services;',
              'scam: ask for money, blackmail, promise a profit or an investment, make up an emergency;',
              'harass: insult, threaten, humiliate, make hateful remarks, insist after a refusal;',
              'involve a person under 18, even in the background;',
              'record, film or capture a call or a conversation, or share it;',
              'create a fake profile, use another person’s photos or pretend to be someone else;',
              'advertise, send spam or draw members to other paid services;',
              'cheat to get tokens, credits, task rewards or referral bonuses (fake accounts, fake calls, arranged calls…);',
              'get around a sanction, for example by creating a new account.',
            ],
          },
          {
            type: 'p',
            text: 'These rules also apply during video calls, even though they are not recorded.',
          },
        ],
      },
      {
        title: '6. Tokens',
        blocks: [
          {
            type: 'p',
            text: 'Tokens are Karea’s virtual currency. They are used to pay for video calls and gifts. They can be bought in packs, at the prices and with the payment methods shown in the app at the time of purchase, or be given by Karea (bonuses, gestures from the team). Karea never keeps any bank card number.',
          },
          {
            type: 'list',
            items: [
              'Call with a person you choose: the price per minute is shown on that person’s profile before the call. It is set at the start of the call.',
              'Random call (Random): the price is shown on the Random page. It is paid by the man, whoever starts the call.',
              'Tokens are deducted during the call. The call stops when the balance is no longer enough.',
              'Gifts: men can give gifts to women, in messages or during a call. A gift that has been sent is final.',
            ],
          },
          {
            type: 'p',
            text: 'Tokens have no value outside Karea. They cannot be resold, transferred to another person or exchanged for money.',
          },
        ],
      },
      {
        title: '7. Women’s credits and withdrawals',
        blocks: [
          {
            type: 'p',
            text: 'A verified woman receives credits when someone calls her and when someone gives her gifts. The share she receives and the value of credits at the time of withdrawal are shown in the app.',
          },
          {
            type: 'list',
            items: [
              'Withdrawals are made to the methods offered in the app (for example Mobile Money). A minimum amount may apply.',
              'The credits requested are removed from the balance as soon as the request is made. The Karea team checks the request and then makes the payment.',
              'If a request is refused, the credits are given back.',
              'Karea may block or refuse a withdrawal if fraud is suspected, and cancel credits obtained by cheating.',
              'Women are not employees of Karea. Each woman is responsible for declaring her income if the law of her country requires it.',
            ],
          },
        ],
      },
      {
        title: '8. Levels',
        blocks: [
          {
            type: 'list',
            items: [
              'A woman’s level is calculated automatically from the credits earned during the current week or the previous week (Monday to Sunday, Kinshasa time).',
              'Each level unlocks a maximum price per minute. She chooses her own price from the prices of the levels she has reached and can change it whenever she wants.',
              'The level cannot drop by more than one level per week.',
              'Karea may, as an exception, guarantee a woman a minimum level for a limited period.',
              'The levels, the credits needed and the prices are shown on the Level page of the app and may change.',
            ],
          },
        ],
      },
      {
        title: '9. Tasks',
        blocks: [
          {
            type: 'p',
            text: 'Verified women can complete daily or weekly tasks (time online, calls, replies to messages, credits earned in the week). The goals and rewards are shown on the Tasks page. A reward can be claimed only once per day or per week and is added to the credits. It counts neither for the level nor for the other tasks. Karea may cancel a reward obtained by cheating.',
          },
        ],
      },
      {
        title: '10. Referrals',
        blocks: [
          {
            type: 'list',
            items: [
              'Each verified woman has an invite code and an invite link, on the Invite page.',
              'The code can only be entered when signing up. A person can have only one referrer (the woman who invited her) and cannot refer herself.',
              'The invitation counts once the new member (the referral) has had her profile verified.',
              'For a limited time, the referrer receives a bonus equal to a percentage of her referral’s earnings. This bonus is paid by Karea: it does not reduce the referral’s earnings. The duration and the percentage are shown on the Invite page.',
              'No bonus is paid if the referrer is banned or is no longer verified. Bonuses obtained by cheating (fake accounts, arranged accounts) are cancelled.',
            ],
          },
        ],
      },
      {
        title: '11. Ratings and badges',
        blocks: [
          {
            type: 'p',
            text: 'After a video call, the man can rate the woman and give her badges. A rating cannot be changed afterwards. The woman never sees who rated her, and nothing is shown before a minimum number of ratings. The “Karea’s pick” badge is a selection made by the team: it is not a rating and it does not count in the average.',
          },
        ],
      },
      {
        title: '12. Refunds',
        blocks: [
          {
            type: 'list',
            items: [
              'Tokens already used (calls, gifts) are not refundable.',
              'Tokens bought and not used are not refundable, unless the law of your country requires it.',
              'In case of a technical error (payment taken without receiving the tokens, double payment, tokens deducted because of a Karea outage), write to {{email}} within 30 days with the details. After checking, Karea gives the tokens back or refunds the payment.',
              'If you are the victim of a proven scam on Karea, the team may decide to give you back your tokens.',
              'Tokens given by Karea are never refundable and can never be exchanged for money.',
            ],
          },
        ],
      },
      {
        title: '13. Reports',
        blocks: [
          {
            type: 'p',
            text: 'You can report a person during a call, right after a call or from their profile, with the “Report” button. Your report is confidential: the person does not know who reported them. The Karea team reviews every report and may read the conversation concerned. A reported conversation is kept until the report has been handled. False reports made to cause harm are forbidden.',
          },
        ],
      },
      {
        title: '14. Suspension and closure of accounts',
        blocks: [
          {
            type: 'list',
            items: [
              'If you do not respect these terms, Karea may, depending on how serious it is: remove content or a photo, remove a badge, suspend the account for a limited time, or ban it permanently.',
              'Serious acts (involving a minor, sexual content, scams, threats) may lead to an immediate ban, without warning.',
              'A ban may also block the devices and the phone number used, to prevent a new account from being created.',
              'A suspended or banned account is shown the reason and, for a suspension, its end date. The account holder can challenge it by writing to {{email}}.',
              'During a suspension or after a ban, withdrawals are not possible. Tokens and credits obtained through fraud may be cancelled.',
            ],
          },
        ],
      },
      {
        title: '15. Deleting your account',
        blocks: [
          {
            type: 'p',
            text: 'You can ask for your account to be deleted at any time by writing to {{email}} from your account’s email address. The team deletes it within 30 days at most. Withdraw your credits first: any remaining tokens and credits are lost when the account is deleted, and deletion is final.',
          },
        ],
      },
      {
        title: '16. Your content',
        blocks: [
          {
            type: 'p',
            text: 'You remain the owner of your photos and your messages. You allow Karea to host them and display them in the app, free of charge, for as long as your account exists. Karea may remove any content that goes against these terms.',
          },
        ],
      },
      {
        title: '17. Liability',
        blocks: [
          {
            type: 'p',
            text: 'Karea is provided as is, with no guarantee that the service will always be available or free of outages. Karea does not guarantee that a given person will be available, or the quality of the connection. Karea is not responsible for what members say to each other or do with each other, nor for money sent to a member outside the app. To the extent permitted by law, Karea’s liability is limited to the amounts you paid to Karea during the last three months.',
          },
        ],
      },
      {
        title: '18. Intellectual property',
        blocks: [{ type: 'p', text: 'The Karea name, its logo, its design and its code belong to {{name}}.' }],
      },
      {
        title: '19. Changes',
        blocks: [
          {
            type: 'p',
            text: 'Karea may change these terms. The date of the last update is shown at the top of the page. If there is an important change, you will be informed in the app. Continuing to use Karea after the change means that you accept it.',
          },
        ],
      },
      {
        title: '20. Applicable law and contact',
        blocks: [
          {
            type: 'p',
            text: 'These terms are governed by the law of the State of New Mexico (United States), without depriving you of the mandatory protections of the law of your country of residence. If there is a problem, first write to {{email}}: we will look for a solution with you.',
          },
        ],
      },
    ],
  },

  privacy: {
    title: 'Privacy policy',
    summary: 'What data Karea collects, why, which services it is shared with and how long it is kept.',
    intro:
      'This policy explains what data Karea collects, why, who it is shared with and how long it is kept. It applies to all members, in all countries, including in the European Union (GDPR).',
    articles: [
      {
        title: '1. Who is responsible for your data',
        blocks: [
          {
            type: 'p',
            text: '{{name}}, a company registered in the United States, publisher of Karea. For any question about your data: {{email}}.',
          },
          {
            type: 'p',
            text: 'Customer service (help, a question about a purchase, a withdrawal or your account): on WhatsApp at {{supportWhatsapp}}, or with the “Customer service” button in the app. To exercise your rights over your data (article 11), write to {{email}}.',
          },
        ],
      },
      {
        title: '2. The data collected',
        blocks: [
          {
            type: 'list',
            items: [
              'Account: email address, password (stored encrypted, never readable by the team) or the information from your Google account (name, email address), gender, country (suggested from the country of your connection, without storing your IP address; you can change it), date of birth if you give it, the date on which you accepted these texts.',
              'Profile: first name, photos, and the information you add to your profile.',
              'Verification selfie (women): the selfie taken live and the result of its automatic analysis (number of faces, how much it looks like the main profile photo, estimated gender). For women who receive the welcome bonus: a faceprint, kept in a private list at Face++. Details in articles 6 and 7.',
              'Messages: the written messages, including those sent during a call, gifts and translations of messages.',
              'Calls: who called whom, when, for how long and at what price. The video and sound of calls are never recorded.',
              'Activity: tokens, credits, gifts, level, tasks, referrals, ratings given or received, profile visits, online status, last login and, for women, time spent online.',
              'Withdrawals (women): chosen method, country, network, full name, phone number or payment account ID.',
              'Token purchases (men): pack, price, currency, date and status of the payment, SasPay transaction number and network used. The phone or card number entered on the payment page is handled by SasPay: Karea does not keep it. Details in article 8.',
              'Security: device ID, type of browser and device, reports and sanctions, phone number if it is linked to the account.',
            ],
          },
          {
            type: 'p',
            text: 'Karea never keeps any bank card number.',
          },
        ],
      },
      {
        title: '3. Why we use it',
        blocks: [
          {
            type: 'list',
            items: [
              'To make Karea work: account, gallery, calls, messages, gifts, levels, tasks, referrals.',
              'To verify women’s profiles and fight fake profiles (article 6).',
              'To give the welcome bonus only once per person: the face, the device and the withdrawal number are compared with those of the accounts that have already received it (article 7).',
              'To collect token purchases (article 8), deduct tokens, calculate credits and pay withdrawals.',
              'To keep Karea safe: moderation, reports, sanctions, fighting fraud and stopping banned accounts from coming back.',
              'To translate messages into the language of the app.',
              'To answer your requests and meet our legal obligations.',
            ],
          },
          {
            type: 'p',
            text: 'Legal bases (GDPR): performance of the contract (the service you ask for), our legitimate interest (security, fighting fraud), our legal obligations and, for the analysis of the verification selfie, your consent, which you give by sending the selfie.',
          },
        ],
      },
      {
        title: '4. What other members see',
        blocks: [
          {
            type: 'p',
            text: 'Your first name, your photos, your age if you give it, your country, your status (online, offline, on a call) and your badges. For women: their price per minute and, once they have a minimum number of ratings, their average rating and their most frequent badges. When you open a member’s profile, that member may see that you visited it. Ratings are anonymous: a woman never sees who rated her.',
          },
        ],
      },
      {
        title: '5. The services that process your data',
        blocks: [
          {
            type: 'p',
            text: 'Karea never sells your data and does not show ads. Your data is shared only with the services needed for Karea to work:',
          },
          {
            type: 'table',
            headers: ['Service', 'Role'],
            rows: [
              ['Supabase', 'Hosting of the database, accounts, photos, selfies and messages'],
              ['Vercel', 'Hosting of the website and the app'],
              ['Face++ (Megvii)', 'Verification of women’s selfies (article 6) and private list for the welcome bonus (article 7)'],
              ['SasPay', 'Payment page for token purchases, by mobile money or card (article 8): receives your email address, your first name, the chosen pack and its price'],
              ['Agora', 'Live transmission of the video and sound of video calls (no recording)'],
              ['DeepL', 'Automatic translation of received messages into the language of the app'],
              ['Google', 'Sign-in with a Google account, if you choose it'],
              ['flagcdn.com', 'Display of flag images (only receives your device’s IP address)'],
            ],
          },
          {
            type: 'p',
            text: 'If you contact customer service on WhatsApp, your exchanges also go through WhatsApp (Meta). These services may process your data outside your country, in particular in the United States and, for Face++, in China and Canada (according to its privacy policy). We may also give data to the authorities when the law requires it.',
          },
        ],
      },
      {
        title: '6. Face verification (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'To fight fake profiles, every woman verifies her profile with a selfie taken live in the app. This selfie is analysed automatically by Face++, a service of the company Megvii. The analysis is used only to check that the person is real: a single face on the selfie, the same one as on the main profile photo, and a woman.',
          },
          {
            type: 'list',
            items: [
              'Sent to Face++: the selfie and the main profile photo, by Karea’s servers. No other information is sent: no name, no email address, no phone number.',
              'Returned by Face++: the number of faces, the estimated gender and how much the two faces look alike. Karea decides based on these results; if they are not enough, the Karea team looks at the selfie and decides.',
              'Kept by Karea: the selfie, in a private space, until a new selfie replaces it or until the account is deleted; the results of the analysis, as long as the account exists. The selfie is never shown to other members.',
              'Kept by Face++: according to its privacy policy, Face++ deletes or anonymises the photos it receives as soon as possible after the analysis.',
            ],
          },
          {
            type: 'p',
            text: 'Karea uses this selfie and these results for nothing other than this verification and, for women who receive the welcome bonus, the check described in article 7: no advertising, no profiling, no resale. Face++’s terms do, however, allow it to use the data it receives for its internal research, to improve its algorithms.',
          },
        ],
      },
      {
        title: '7. Welcome bonus (Face++)',
        blocks: [
          {
            type: 'p',
            text: 'The welcome bonus is given only once per person. To do this, Karea keeps at Face++ a private list of the faces of the women who have received it. This list is used only to prevent the same person from receiving the bonus twice, for example with a second account. No member has access to it.',
          },
          {
            type: 'list',
            items: [
              'When a woman’s selfie is approved, it is sent to Face++ and compared with the faces in this list.',
              'If her face does not look like any other, her faceprint is added to the list, linked only to the identifier of her Karea account (no name, no email address, no phone number). The bonus is then paid.',
              'If her face looks like that of another account in the list, the bonus is blocked and her face is not added. The Karea team can check and decide.',
              'Karea also compares the device used and, at the time of a withdrawal, the Mobile Money number with those of the accounts that have already received the bonus.',
              'The faceprint stays in the list, even after the account is deleted: otherwise, the same person could receive the bonus a second time with a new account. Karea uses it for nothing else.',
            ],
          },
        ],
      },
      {
        title: '8. Payments (SasPay)',
        blocks: [
          {
            type: 'p',
            text: 'Token purchases are paid on SasPay’s payment page, by mobile money or bank card. The phone or card number you enter there is handled by SasPay, never by Karea: Karea never sees or keeps card numbers.',
          },
          {
            type: 'list',
            items: [
              'Sent by Karea to SasPay: your email address, your first name, the number of tokens, the price, the currency and a payment reference.',
              'Kept by Karea: the pack, the price, the currency, the date and status of the payment, the SasPay transaction number and the network used. This information is kept even after the account is deleted, for our legal and accounting obligations.',
              'SasPay processes your payment data according to its own privacy policy.',
            ],
          },
        ],
      },
      {
        title: '9. How long we keep it',
        blocks: [
          {
            type: 'list',
            items: [
              'Messages (including those sent during a call and their translations): deleted automatically after {{messageDays}}. Exception: a reported conversation is kept until the report has been handled.',
              'Video calls: never recorded.',
              'Verification selfie: kept until a new selfie replaces it or until the account is deleted.',
              'Faceprint for the welcome bonus: kept in Face++’s private list, even after the account is deleted, only so that the same person does not receive this bonus twice.',
              'Profile, photos, call history, tokens, credits and ratings: kept as long as the account exists.',
              'After the account is deleted, your data is erased. Only the following are kept, for our legal obligations and to fight fraud: purchases and withdrawals already made, reports you made, identifiers blocked during a ban, the faceprint kept for the welcome bonus and the log of the team’s actions (kept for 5 years).',
            ],
          },
        ],
      },
      {
        title: '10. Security and access',
        blocks: [
          {
            type: 'p',
            text: 'Exchanges with Karea are encrypted (HTTPS). Verification selfies are stored in a private space. Only the Karea team accesses members’ data, when it is necessary: verification, report, withdrawal or request for help. When handling a report, the team may read the conversation concerned.',
          },
        ],
      },
      {
        title: '11. Your rights',
        blocks: [
          {
            type: 'p',
            text: 'You can ask to see your data, correct it, delete it or receive a copy of it, and object to some uses of it, by writing to {{email}}. We reply within 30 days. If you live in the European Union, you can also contact the data protection authority of your country.',
          },
        ],
      },
      {
        title: '12. Deleting your account on request',
        blocks: [
          {
            type: 'p',
            text: 'Write to {{email}} from your account’s email address to ask for it to be deleted. This is done within 30 days at most. Your data is then erased, except the data listed in article 9. Remember to withdraw your credits first: any remaining tokens and credits are lost.',
          },
        ],
      },
      {
        title: '13. Cookies and storage on your device',
        blocks: [
          {
            type: 'p',
            text: 'Karea only uses what it needs to work: the login session, the chosen language, a device ID (security and enforcing bans, kept for up to 400 days), the color theme and, during sign-up only, the chosen gender, the invite code and your acceptance of these texts. Karea uses no advertising cookies and no audience measurement tools.',
          },
        ],
      },
      {
        title: '14. Minors',
        blocks: [
          {
            type: 'p',
            text: 'Karea is forbidden to anyone under 18. If we learn that an account belongs to a minor, we close it and delete its data.',
          },
        ],
      },
      {
        title: '15. Changes',
        blocks: [
          {
            type: 'p',
            text: 'We may change this policy. The date of the last update is shown at the top of the page. If there is an important change, you will be informed in the app.',
          },
        ],
      },
    ],
  },

  safety: {
    title: 'Safety',
    summary: 'Profile verification, photo moderation, the Report button and safety tips.',
    intro:
      'Karea wants everyone to be able to chat with confidence. Here is what we do for your safety, and what you can do to protect yourself.',
    articles: [
      {
        title: 'Verified profiles',
        blocks: [
          {
            type: 'p',
            text: 'Every woman must have her profile verified before she can appear in the gallery and receive calls. She takes a live selfie, which is automatically compared with her profile photo; if there is any doubt, the Karea team checks it. The “Verified” badge shows that the person looks like her photo. If she changes her profile photo, the badge disappears until a new verification.',
          },
          {
            type: 'p',
            text: 'Warning: the badge does not guarantee a person’s intentions. Stay cautious with everyone.',
          },
        ],
      },
      {
        title: 'Checked photos',
        blocks: [
          {
            type: 'list',
            items: [
              'Photos must show you, yourself, in a decent way: no nudity, no lingerie, no sexual content.',
              'The Karea team checks the photos that are posted and deletes those that break the rules.',
              'Posting forbidden photos, or photos of another person, can lead to the suspension or closure of the account.',
            ],
          },
        ],
      },
      {
        title: 'The Report button',
        blocks: [
          {
            type: 'p',
            text: 'If someone makes you feel uncomfortable, insults you, shows you nudity, asks you for money, seems to be a minor or uses a fake profile, report them:',
          },
          {
            type: 'list',
            items: [
              'during a call, with the “Report” button on the call screen;',
              'right after a call, in the window that appears;',
              'at any time, from their profile.',
            ],
          },
          {
            type: 'p',
            text: 'Choose the reason and describe what happened. Your report is confidential: the person does not know it was you. The Karea team reviews every report and may suspend or ban the account. The reported conversation is kept until the report has been handled. If you are in danger, contact the police in your country first.',
          },
        ],
      },
      {
        title: 'Safety tips',
        blocks: [
          {
            type: 'list',
            items: [
              'Never send money to a member: no Mobile Money, no bank transfer, no crypto, no gift card, whatever the story (illness, travel ticket, visa, blocked parcel, investment).',
              'Do not share your personal information: address, workplace, phone number, social media, bank details, ID document, codes received by SMS.',
              'Stay on Karea for your calls and your messages. Be careful with anyone who quickly wants to continue somewhere else.',
              'Be careful with very quick declarations of love and with urgent stories: these are common scam techniques.',
              'Do not do anything on camera that you might regret: recording a call is forbidden, but a dishonest person could still do it.',
              'In case of blackmail, do not pay, keep the evidence, report the person and contact the police.',
              'Karea will never ask you for your password, or for money outside the app.',
            ],
          },
        ],
      },
      {
        title: 'Contact us',
        blocks: [
          {
            type: 'p',
            text: 'For any safety question, write to {{email}}. You can also reach customer service from your Profile.',
          },
        ],
      },
    ],
  },

  charter: {
    title: 'Creator Charter',
    summary: 'The rules for women who receive calls: what they earn, what is forbidden and the sanctions. It is part one of the Terms of use.',
    date: 'December 23, 2026',
    intro: 'This charter is for the women who receive calls on Karea (the “creators”). It is part one of the Terms of use: the general terms (part two) also apply.',
    articles: [
      {
        title: '1. What you earn',
        blocks: [
          {
            type: 'p',
            text: 'You earn credits for every call and every gift you receive. Your share of the tokens paid by the man:',
          },
          {
            type: 'list',
            items: [
              'call with a man who chose you: {{callShare}} of the call’s tokens;',
              'random call (Random mode): {{hasardShare}} of the call’s tokens;',
              'gift: {{giftShare}} of the gift’s value.',
            ],
          },
          {
            type: 'p',
            text: 'These shares may change: this page always shows the current ones. You choose your price per minute from those unlocked by your level (Chat settings page). Tasks and referrals can earn you extra credits.',
          },
        ],
      },
      {
        title: '2. Withdrawing your earnings',
        blocks: [
          {
            type: 'list',
            items: [
              'Your credits are added to your balance, shown on the Credits page with their value at the time of withdrawal.',
              'Minimum withdrawal: {{withdrawalMin}}.',
              'Withdrawals are made to the methods offered in the app (for example Mobile Money). The Karea team checks every request before paying.',
              'Credits obtained by cheating (fake accounts, fake calls, arranged calls) are cancelled.',
              'You are not an employee of Karea: you are responsible for declaring your income if the law of your country requires it.',
            ],
          },
        ],
      },
      {
        title: '3. The welcome bonus',
        blocks: [
          {
            type: 'p',
            text: 'After your face has been verified, you may receive a welcome bonus in credits, while places remain. Its amount is shown to you when it is paid.',
          },
          {
            type: 'list',
            items: [
              'One bonus per person: your face is compared with those of the women who have already received it (Privacy policy, article 7).',
              'It is not paid, or it may be cancelled, if the same device or the same withdrawal number has already been used by another account that received it.',
              'It is withdrawn like your other earnings, from the minimum withdrawal amount.',
            ],
          },
        ],
      },
      {
        title: '4. What is forbidden',
        blocks: [
          {
            type: 'p',
            text: 'On Karea, it is strictly forbidden to:',
          },
          {
            type: 'list',
            items: [
              'show nudity or sexual content during calls (and also in photos and messages);',
              'give or ask for a phone number, a social network or any other contact details, or suggest meeting outside Karea;',
              'create a fake profile or use another person’s photos;',
              'sign up before the age of 18, or let a person under 18 appear in a call, even in the background;',
              'ask for money or gifts outside Karea (Mobile Money, transfers, top-ups, gift cards…);',
              'record, film or capture a call (screenshot, another phone…), or share it;',
              'insult, threaten or harass anyone;',
              'show, offer or promote drugs, weapons or violence;',
              'have more than one account.',
            ],
          },
          {
            type: 'p',
            text: 'These rules also apply during calls that are not recorded. The rules of conduct in the general terms (part two of the Terms of use, article 5) also apply.',
          },
        ],
      },
      {
        title: '5. Sanctions',
        blocks: [
          {
            type: 'p',
            text: 'If you do not follow this charter, the Karea team may, depending on how serious it is:',
          },
          {
            type: 'list',
            items: [
              'send you a warning explaining the rule you broke;',
              'suspend your account for a limited time: during the suspension, you can neither receive calls nor withdraw your credits;',
              'ban your account permanently.',
            ],
          },
          {
            type: 'p',
            text: 'Serious offences (a person under 18, nudity or sexual content, asking for money or scams, threats, drugs, weapons or violence) may lead to an immediate ban, without warning, with loss of earnings: credits not yet withdrawn are cancelled and are not paid.',
          },
          {
            type: 'list',
            items: [
              'A ban may also block your devices and your phone number, to prevent a new account from being created.',
              'You can see the reason for the sanction and, for a suspension, its end date. You can contest it by writing to {{email}}.',
            ],
          },
        ],
      },
      {
        title: '6. Accepting the charter',
        blocks: [
          {
            type: 'list',
            items: [
              'You accept this charter together with the Terms of use, by ticking the box “I accept the Terms of use and the Creator Charter” when you sign up.',
              'If you had already signed up, you had accepted the Terms of use: this charter is now part of them and applies to you, like any change to the terms (part two, article 19). The app informs you once; you have nothing to do and your calls continue as usual.',
              'Karea keeps the date and the version of the charter you accepted. If it changes, the app informs you.',
            ],
          },
        ],
      },
    ],
  },
}

export default en
