// Couleurs de l'icône Karea : rose (#FE2B72) → corail (#FD6C5D) sur fond nuit (#06050F)
export const BRAND_GRADIENT = 'bg-gradient-to-r from-[#FE2B72] to-[#FD6C5D]'
export const GRADIENT_TEXT = 'bg-gradient-to-r from-[#FE2B72] to-[#FD6C5D] bg-clip-text text-transparent'
// L'espacement des lettres casse la liaison de l'écriture arabe : neutralisé en RTL
export const EYEBROW = 'text-xs font-bold uppercase tracking-[0.2em] text-[#FD6C5D] rtl:tracking-normal'
export const H2 = 'mt-3 text-balance text-3xl font-extrabold tracking-tight text-white sm:text-4xl rtl:tracking-normal'
export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FD6C5D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06050F]'
export const PRIMARY_BTN = `inline-flex w-full items-center justify-center gap-2 rounded-2xl ${BRAND_GRADIENT} px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-[#FE2B72]/30 transition hover:brightness-110 active:scale-[0.98] sm:w-auto ${FOCUS_RING}`
export const SECONDARY_BTN = `inline-flex w-full items-center justify-center rounded-2xl border border-white/15 bg-white/[0.04] px-7 py-3.5 text-base font-semibold text-white/85 transition hover:bg-white/[0.08] hover:text-white active:scale-[0.98] sm:w-auto ${FOCUS_RING}`
