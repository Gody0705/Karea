import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ArrowRight, Heart, Images, Mail, Mic, PhoneOff, Radio, Shuffle, UserPlus, Video } from 'lucide-react'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import {
  BRAND_GRADIENT,
  EYEBROW,
  FOCUS_RING,
  GRADIENT_TEXT,
  H2,
  PRIMARY_BTN,
  SECONDARY_BTN,
} from '@/components/brand/styles'
import { getServerI18n } from '@/lib/i18n/server'
import type { MessageKey } from '@/lib/i18n/translate'

const SIGNUP_PATH = '/register/gender'

type PresenceStatus = 'online' | 'busy' | 'offline'

const STATUS_DOT: Record<PresenceStatus, string> = {
  online: 'bg-emerald-400',
  busy: 'bg-amber-400',
  offline: 'bg-white/40',
}

// Illustrations de démonstration (public/landing/)
const GALLERY_SAMPLE: { name: string; city: string; status: PresenceStatus; photo: string }[] = [
  { name: 'Sophie', city: 'Paris', status: 'online', photo: '/landing/sophie.png' },
  { name: 'Mei', city: 'Séoul', status: 'busy', photo: '/landing/mei.png' },
  { name: 'Valentina', city: 'Bogotá', status: 'online', photo: '/landing/valentina.png' },
  { name: 'Mariam', city: 'Dakar', status: 'offline', photo: '/landing/mariam.png' },
]

const STEPS: { icon: typeof Video; title: MessageKey; text: MessageKey }[] = [
  { icon: UserPlus, title: 'landing.step1Title', text: 'landing.step1Text' },
  { icon: Images, title: 'landing.step2Title', text: 'landing.step2Text' },
  { icon: Video, title: 'landing.step3Title', text: 'landing.step3Text' },
]

function delay(ms: number): CSSProperties {
  return { animationDelay: `${ms}ms` }
}

// ─── Maquettes décoratives (illustrations de démonstration, aucun vrai membre) ─

function CallMockup({ liveLabel }: { liveLabel: string }) {
  return (
    <div aria-hidden="true" className="relative mx-auto w-[250px] sm:w-[272px]">
      <div className="karea-glow absolute -inset-10 rounded-full bg-[#FE2B72]/25 blur-3xl" />

      <div className="relative aspect-[9/19] rounded-[2.6rem] border border-white/10 bg-[#0D0B18] p-2.5 shadow-2xl shadow-black/60">
        <div className="relative h-full w-full overflow-hidden rounded-[2.1rem] bg-gradient-to-b from-[#2A1030] via-[#1A0D22] to-[#0D0B18]">
          {/* Image principale de l'appel, plein cadre */}
          <Image
            src="/landing/awa.png"
            alt=""
            fill
            sizes="(min-width: 640px) 252px, 230px"
            loading="eager"
            className="object-cover object-[50%_30%]"
          />
          {/* Voiles sombres : lisibilité des badges (haut) et du nom / des boutons (bas) */}
          <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/55 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

          <div className="absolute left-1/2 top-2.5 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />

          <div className="absolute inset-x-3 top-10 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FE2B72]" />
              {liveLabel}
            </span>
            <span className="rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-medium tabular-nums text-white/80 backdrop-blur">
              02:14
            </span>
          </div>

          {/* Vignette : la caméra de l'homme qui lui parle */}
          <div className="absolute end-3 top-20 h-24 w-[4.25rem] overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-[#3A2A4A] to-[#1B1426] shadow-lg shadow-black/40">
            <Image
              src="/landing/homme.png"
              alt=""
              fill
              sizes="68px"
              loading="eager"
              className="object-cover object-[50%_30%]"
            />
          </div>

          <div className="absolute inset-x-0 bottom-24 text-center">
            <p className="text-base font-bold text-white">Awa</p>
            <p className="text-[11px] text-white/60">Abidjan</p>
          </div>

          <div className="absolute inset-x-0 bottom-6 flex items-center justify-center gap-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur">
              <Mic className="h-5 w-5 text-white" />
            </span>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500 shadow-lg shadow-red-500/40">
              <PhoneOff className="h-5 w-5 text-white" />
            </span>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 backdrop-blur">
              <Video className="h-5 w-5 text-white" />
            </span>
          </div>
        </div>
      </div>

      <div className={`absolute -end-3 top-1/3 flex h-11 w-11 items-center justify-center rounded-2xl ${BRAND_GRADIENT} shadow-lg shadow-[#FE2B72]/40`}>
        <Heart className="h-5 w-5 fill-white text-white" />
      </div>
    </div>
  )
}

function GalleryMockup({ title, liveLabel, statusLabels }: { title: string; liveLabel: string; statusLabels: Record<PresenceStatus, string> }) {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-md">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-[#FD6C5D]/10 blur-3xl" />
      <div className="relative rounded-[2rem] border border-white/10 bg-[#0D0B18]/90 p-4 shadow-2xl shadow-black/50">
        <div className="mb-4 flex items-center justify-between px-1">
          <span className="text-sm font-bold text-white">{title}</span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            {liveLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {GALLERY_SAMPLE.map((p) => (
            <div
              key={p.name}
              className={`relative aspect-[3/4] overflow-hidden rounded-2xl bg-[#1B1426] ${p.status === 'offline' ? 'opacity-55 grayscale' : ''}`}
            >
              <Image
                src={p.photo}
                alt=""
                fill
                sizes="(min-width: 448px) 200px, 45vw"
                className="object-cover object-[50%_25%]"
              />
              <div className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />

              <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[p.status]}`} />
                {statusLabels[p.status]}
              </span>

              <div className="absolute inset-x-2.5 bottom-2.5">
                <p className="text-sm font-bold text-white">{p.name}</p>
                <p className="text-[11px] text-white/60">{p.city}</p>
              </div>

              {p.status === 'online' && (
                <span className={`absolute bottom-2.5 end-2.5 flex h-8 w-8 items-center justify-center rounded-full ${BRAND_GRADIENT} shadow-md shadow-[#FE2B72]/40`}>
                  <Video className="h-4 w-4 text-white" />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export async function LandingPage() {
  const { t } = await getServerI18n()
  const year = new Date().getFullYear()

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#06050F] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[520px] w-[520px] -translate-x-[85%] rounded-full bg-[#FE2B72]/20 blur-[120px]" />
        <div className="absolute -top-24 left-1/2 h-[440px] w-[440px] translate-x-[5%] rounded-full bg-[#FD6C5D]/15 blur-[120px]" />
      </div>

      {/* ═════════ En-tête ═════════ */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#06050F]/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <Link href="/" className={`flex shrink-0 items-center gap-2.5 rounded-xl ${FOCUS_RING}`}>
            <Image src="/karea-icon.png" alt="" width={36} height={36} className="h-9 w-9" />
            <span className="text-lg font-extrabold tracking-tight">Karea</span>
          </Link>
          <nav className="flex items-center gap-2">
            <LanguageSwitcher />
            <Link
              href="/login"
              className={`hidden rounded-xl px-3.5 py-2 text-sm font-semibold text-white/75 transition hover:text-white sm:inline-flex ${FOCUS_RING}`}
            >
              {t('common.signIn')}
            </Link>
            <Link
              href={SIGNUP_PATH}
              className={`hidden rounded-xl ${BRAND_GRADIENT} px-4 py-2 text-sm font-bold text-white shadow-md shadow-[#FE2B72]/25 transition hover:brightness-110 md:inline-flex ${FOCUS_RING}`}
            >
              {t('common.getStarted')}
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative">
        {/* ═════════ Hero ═════════ */}
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-12 sm:pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:pb-28 lg:pt-20">
          <div className="text-center lg:text-start">
            <div className="karea-rise relative inline-block">
              <div aria-hidden="true" className="absolute inset-3 rounded-[2rem] bg-[#FE2B72]/45 blur-2xl" />
              <Image
                src="/karea-icon.png"
                alt={t('common.logoAlt')}
                width={112}
                height={112}
                loading="eager"
                fetchPriority="high"
                className="relative h-24 w-24 sm:h-28 sm:w-28"
              />
            </div>

            <h1 className="karea-rise mt-6" style={delay(80)}>
              <span className={`block text-5xl font-black tracking-tight sm:text-6xl ${GRADIENT_TEXT}`}>Karea</span>
              <span className="mt-3 block text-balance text-2xl font-bold leading-tight text-white sm:text-3xl lg:text-4xl">
                {t('common.tagline')}
              </span>
            </h1>

            <p
              className="karea-rise mx-auto mt-5 max-w-md text-base leading-relaxed text-white/65 sm:text-lg lg:mx-0"
              style={delay(160)}
            >
              {t('landing.heroText')}
            </p>

            <div
              className="karea-rise mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start"
              style={delay(240)}
            >
              <Link href={SIGNUP_PATH} className={PRIMARY_BTN}>
                {t('common.getStarted')}
                <ArrowRight className="h-5 w-5 rtl:rotate-180" />
              </Link>
              <Link href="/login" className={SECONDARY_BTN}>
                {t('common.signIn')}
              </Link>
            </div>

            <p className="karea-rise mt-5 text-xs font-medium text-white/40" style={delay(320)}>
              {t('landing.heroNote')}
            </p>
          </div>

          <div className="karea-rise" style={delay(200)}>
            <CallMockup liveLabel={t('status.live')} />
          </div>
        </section>

        {/* ═════════ Le concept ═════════ */}
        <section id="concept" className="border-t border-white/[0.06] bg-white/[0.015]">
          <div className="karea-reveal mx-auto grid max-w-6xl items-center gap-14 px-5 py-20 sm:py-24 lg:grid-cols-2 lg:gap-16">
            <div>
              <p className={EYEBROW}>{t('landing.conceptEyebrow')}</p>
              <h2 className={H2}>{t('landing.conceptTitle')}</h2>
              <p className="mt-4 text-base leading-relaxed text-white/65">{t('landing.conceptText')}</p>

              <ul className="mt-8 space-y-6">
                <li className="flex gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#FE2B72]/25 bg-[#FE2B72]/10 text-[#FF6A98]">
                    <Images className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-white">{t('landing.galleryTitle')}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-white/60">{t('landing.galleryText')}</p>
                  </div>
                </li>
                <li className="flex gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#FD6C5D]/25 bg-[#FD6C5D]/10 text-[#FD9A86]">
                    <Radio className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-white">{t('landing.statusTitle')}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-white/60">{t('landing.statusText')}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(['online', 'busy', 'offline'] as const).map((status) => (
                        <span
                          key={status}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-white/75"
                        >
                          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
                          {t(`status.${status}`)}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              </ul>
            </div>

            <GalleryMockup
              title={t('landing.galleryMockup')}
              liveLabel={t('status.live')}
              statusLabels={{ online: t('status.online'), busy: t('status.inCall'), offline: t('status.offline') }}
            />
          </div>
        </section>

        {/* ═════════ Comment ça marche ═════════ */}
        <section id="comment-ca-marche">
          <div className="karea-reveal mx-auto max-w-6xl px-5 pb-24 pt-20 sm:pb-28 sm:pt-24">
            <div className="mx-auto max-w-2xl text-center">
              <p className={EYEBROW}>{t('landing.stepsEyebrow')}</p>
              <h2 className={H2}>{t('landing.stepsTitle')}</h2>
            </div>

            <ol className="mt-12 grid gap-4 md:grid-cols-3 md:gap-6">
              {STEPS.map(({ icon: Icon, title, text }, i) => (
                <li key={title} className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-6">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-full ${BRAND_GRADIENT} text-sm font-black text-white shadow-md shadow-[#FE2B72]/30`}
                    >
                      {i + 1}
                    </span>
                    <Icon className="h-5 w-5 text-[#FD9A86]" />
                  </div>
                  <h3 className="mt-5 text-lg font-bold text-white">{t(title)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/60">{t(text)}</p>
                  {i === STEPS.length - 1 && (
                    <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#FD6C5D]/30 bg-[#FD6C5D]/10 px-3 py-1 text-xs font-semibold text-[#FD9A86]">
                      <Shuffle className="h-3.5 w-3.5" />
                      {t('landing.randomMode')}
                    </span>
                  )}
                </li>
              ))}
            </ol>

            <div className="mt-12 flex justify-center">
              <Link href={SIGNUP_PATH} className={PRIMARY_BTN}>
                {t('common.getStarted')}
                <ArrowRight className="h-5 w-5 rtl:rotate-180" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* ═════════ Pied de page ═════════ */}
      <footer className="relative border-t border-white/[0.06]">
        <div className="mx-auto max-w-6xl px-5 py-12">
          <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <Image src="/karea-icon.png" alt="" width={32} height={32} className="h-8 w-8" />
                <span className="text-base font-extrabold tracking-tight">Karea</span>
              </div>
              <p className="mt-2 text-sm text-white/45">{t('common.tagline')}</p>
            </div>

            <nav aria-label={t('common.legalNav')} className="flex flex-col gap-3 text-sm sm:flex-row sm:gap-6">
              <Link href="/legal#cgu" className="text-white/60 transition hover:text-white">
                {t('common.terms')}
              </Link>
              <Link href="/legal#confidentialite" className="text-white/60 transition hover:text-white">
                {t('common.privacy')}
              </Link>
              <a
                href="mailto:contact@livekarea.app"
                className="inline-flex items-center gap-1.5 text-white/60 transition hover:text-[#FD9A86]"
              >
                <Mail className="h-4 w-4" />
                <span dir="ltr">contact@livekarea.app</span>
              </a>
            </nav>
          </div>

          <div className="mt-10 flex flex-col gap-4 border-t border-white/[0.06] pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-white/60">
              <span dir="ltr" className="rounded-md border border-[#FE2B72]/40 bg-[#FE2B72]/10 px-1.5 py-0.5 text-[11px] font-black text-[#FF6A98]">
                18+
              </span>
              {t('common.adultsOnly')}
            </p>
            <p dir="ltr" className="text-xs text-white/35">© {year} ygogroup LLC — Karea</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
