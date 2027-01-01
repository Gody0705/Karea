'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardList, Clock3, Code2, Crown, Loader2, Lock, Pencil, Plus, ShieldCheck } from 'lucide-react'
import type { PostgrestError } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { FEMALE_TASK_LABELS, adminErrorMessage, formatDateTime, formatUsd, formatUsdRate } from '@/lib/admin/format'
import { CONFIG_GROUPS, HARDCODED_PRICES, configMeta, parseNumberInput } from '@/lib/admin/settings'
import type {
  AdminCountryCurrency,
  AdminGift,
  AdminSettingChange,
  AdminSettings as Settings,
  AdminTokenPack,
  FemaleLevel,
  FemaleTask,
  Json,
  PricingSafety,
  RatingBadge,
  RatingBadgeLabels,
} from '@/types/database'
import { AdminSaspaySettings } from './AdminSaspaySettings'
import { BTN_GHOST, Badge, CARD, ConfirmDialog, ErrorBox, INPUT, PageHeader, Toast } from './ui'

type Client = ReturnType<typeof createClient>
type RpcName = 'admin_set_config' | 'admin_save_token_pack' | 'admin_save_gift' | 'admin_save_country_currency'
type Call = { fn: RpcName; args: Record<string, unknown> }
type ConfigRow = Settings['config'][number]

type Editor =
  | { kind: 'config'; row: ConfigRow }
  | { kind: 'pack'; pack: AdminTokenPack | null }
  | { kind: 'gift'; gift: AdminGift | null }
  | { kind: 'currency'; currency: AdminCountryCurrency | null }
  | { kind: 'level'; level: FemaleLevel }
  | { kind: 'task'; task: FemaleTask }
  | { kind: 'badge'; badge: RatingBadge | null }

/** Clés de app_config qui entrent dans le contrôle anti-perte. */
const SAFETY_KEYS = new Set(['female_share_percentage', 'gift_female_share_percent', 'hasard_female_share_percentage', 'withdrawal_rate_usd'])

/** Appel d'une fonction de réglage par son nom (même client, donc même session). */
function callRpc(supabase: Client, fn: RpcName, args: Record<string, unknown>) {
  const client = supabase as unknown as {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: AdminSettingChange | null; error: PostgrestError | null }>
  }
  return client.rpc(fn, args)
}

/** Aperçu (p_dry_run) recalculé après chaque saisie : ancienne → nouvelle valeur et contrôle anti-perte. */
function useDryRun(supabase: Client, call: Call | null) {
  const key = call ? JSON.stringify(call) : ''
  const [result, setResult] = useState<{ key: string; preview: AdminSettingChange | null; error: string | null } | null>(null)

  useEffect(() => {
    if (!key) return
    const { fn, args } = JSON.parse(key) as Call
    let cancelled = false
    const timer = setTimeout(() => {
      callRpc(supabase, fn, { ...args, p_reason: null, p_dry_run: true }).then(({ data, error }) => {
        if (!cancelled) setResult({ key, preview: error ? null : data, error: error ? adminErrorMessage(error) : null })
      })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, key])

  const current = result && result.key === key ? result : null
  return { preview: current?.preview ?? null, error: current?.error ?? null, checking: key !== '' && current === null }
}

const showValue = (v: unknown) =>
  v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'oui' : 'non') : typeof v === 'object' ? JSON.stringify(v) : String(v)

/** Bloc « contrôle anti-perte » (bannière du haut et aperçu d'une modification). */
function SafetyBox({ safety, compact = false }: { safety: PricingSafety | undefined; compact?: boolean }) {
  if (!safety) return null
  if (!safety.evaluable) {
    return (
      <p className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/60" data-testid="safety-box" data-safe="unknown">
        Contrôle anti-perte impossible : il manque la valeur d’un crédit (withdrawal_rate_usd) ou un pack actif en dollars.
      </p>
    )
  }
  // La plus haute des parts des femmes : appels directs, cadeaux, Hasard
  const pct = Math.max(Number(safety.call_pct ?? 0), Number(safety.gift_pct ?? 0), Number(safety.hasard_pct ?? 0))
  const detail = (
    <span className="block text-white/65">
      Un token coûte au minimum {formatUsdRate(safety.min_price_per_token)} à un homme (pack le moins cher par token). La femme en reçoit au plus{' '}
      {formatUsdRate(safety.woman_usd_per_token)} ({pct} % × {formatUsdRate(safety.rate_usd)}).
    </span>
  )
  if (!safety.safe) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border border-red-500/50 bg-red-500/[0.12] px-3 py-2.5 text-xs" role="alert" data-testid="safety-box" data-safe="false">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
        <div className="space-y-0.5">
          <p className="font-extrabold text-red-200">Refusé : la plateforme perdrait de l’argent sur chaque token.</p>
          {detail}
          <span className="block text-red-200/90">Perte par token : {formatUsdRate(Math.abs(Number(safety.margin_usd_per_token ?? 0)))}.</span>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] px-3 py-2.5 text-xs" data-testid="safety-box" data-safe="true">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
      <div className="space-y-0.5">
        <p className="font-bold text-emerald-200">
          Sans perte : marge d’au moins {formatUsdRate(safety.margin_usd_per_token)} par token ({safety.margin_pct} %).
        </p>
        {!compact && detail}
      </div>
    </div>
  )
}

/** Tableau « champ : ancien → nouveau » d'un aperçu. */
function ChangePreview({ preview, labels }: { preview: AdminSettingChange; labels?: Record<string, string> }) {
  const before = preview.before as Record<string, unknown> | null
  const after = preview.after as Record<string, unknown>
  const isObject = after !== null && typeof after === 'object' && !Array.isArray(after) && labels
  if (!isObject) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-black/25 px-3 py-2.5 text-sm" data-testid="change-preview">
        <p className="text-[11px] font-bold uppercase tracking-wider text-white/40">Modification</p>
        <p className="mt-1 font-mono tabular-nums">
          <span className="text-white/55 line-through decoration-white/30">{showValue(preview.before)}</span>
          <span className="px-2 text-white/40">→</span>
          <span className="font-bold text-white">{showValue(preview.after)}</span>
        </p>
        {preview.platform_after !== undefined && (
          <p className="mt-1 text-xs text-white/55">
            Part de la plateforme (calculée) : {showValue(preview.platform_before)} → <span className="font-bold text-white">{showValue(preview.platform_after)}</span>
          </p>
        )}
      </div>
    )
  }
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-black/25 px-3 py-2.5 text-xs" data-testid="change-preview">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/40">{before ? 'Modification' : 'Création'}</p>
      <dl className="mt-1.5 space-y-1">
        {Object.keys(after).map((k) => {
          const changed = !before || showValue(before[k]) !== showValue(after[k])
          return (
            <div key={k} className={`flex justify-between gap-3 ${changed ? '' : 'text-white/40'}`}>
              <dt>{labels[k] ?? k}</dt>
              <dd className="font-mono tabular-nums">
                {before && changed && (
                  <>
                    <span className="text-white/50 line-through decoration-white/30">{showValue(before[k])}</span>
                    <span className="px-1.5 text-white/40">→</span>
                  </>
                )}
                <span className={changed ? 'font-bold text-white' : ''}>{showValue(after[k])}</span>
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

/** Fenêtre de modification : formulaire, aperçu ancien → nouveau, contrôle anti-perte, motif obligatoire. */
function ChangeDialog({
  title,
  call,
  invalid,
  labels,
  withSafety,
  children,
  onDone,
  onClose,
}: {
  title: string
  /** null tant que le formulaire est incomplet */
  call: Call | null
  invalid?: string | null
  labels?: Record<string, string>
  withSafety: boolean
  children: React.ReactNode
  onDone: (message: string) => void
  onClose: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const { preview, error, checking } = useDryRun(supabase, invalid ? null : call)
  const unsafe = withSafety && preview?.safety?.evaluable === true && preview.safety.safe === false
  const unchanged = preview?.changed === false
  const valid = !invalid && call !== null && !checking && !error && preview !== null && !unchanged && !unsafe

  return (
    <ConfirmDialog
      title={title}
      confirmLabel="Enregistrer"
      reason="required"
      reasonPlaceholder="Motif de la modification (enregistré dans le Journal)"
      valid={valid}
      onConfirm={async (reason) => {
        if (!call) return
        const { error: rpcError } = await callRpc(supabase, call.fn, { ...call.args, p_reason: reason, p_dry_run: false })
        if (rpcError) throw rpcError
        onDone('Modification enregistrée et inscrite au Journal.')
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        {children}
        {invalid ? (
          <p className="text-xs font-semibold text-amber-200" data-testid="change-invalid">{invalid}</p>
        ) : checking ? (
          <p className="flex items-center gap-2 text-xs text-white/50">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Vérification…
          </p>
        ) : error ? (
          <p className="rounded-2xl border border-red-500/40 bg-red-500/[0.1] px-3 py-2 text-xs font-semibold text-red-200" role="alert" data-testid="change-error">
            {error}
          </p>
        ) : (
          preview && (
            <>
              {unchanged ? (
                <p className="text-xs text-white/55" data-testid="change-unchanged">Aucun changement par rapport à la valeur actuelle.</p>
              ) : (
                <ChangePreview preview={preview} labels={labels} />
              )}
              {withSafety && <SafetyBox safety={preview.safety} compact={!unsafe} />}
            </>
          )
        )}
      </div>
    </ConfirmDialog>
  )
}

const LABEL = 'block space-y-1 text-[11px] font-bold text-white/60'

/** Avertissement orange d'un réglage sensible (liste des réglages et fenêtre de modification). */
function SettingWarning({ text, testId, compact = false }: { text: string; testId: string; compact?: boolean }) {
  return (
    <p
      className={`flex items-start gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/[0.10] font-semibold text-amber-200 ${compact ? 'mt-1 px-2 py-1 text-[11px]' : 'px-3 py-2 text-xs'}`}
      role="note"
      data-testid={testId}
    >
      <AlertTriangle aria-hidden="true" className={`shrink-0 text-amber-300 ${compact ? 'mt-px h-3.5 w-3.5' : 'mt-0.5 h-4 w-4'}`} />
      <span>{text}</span>
    </p>
  )
}
const CHECK = 'flex items-center gap-2 text-xs font-semibold text-white/75'

/** Modifier une valeur de app_config (même type de valeur). */
function ConfigEditor({ row, onDone, onClose }: { row: ConfigRow; onDone: (m: string) => void; onClose: () => void }) {
  const meta = configMeta(row.key)
  const type = row.value === null ? 'null' : Array.isArray(row.value) ? 'array' : typeof row.value
  const [text, setText] = useState(type === 'object' || type === 'array' ? JSON.stringify(row.value, null, 2) : type === 'boolean' ? String(row.value) : showValue(row.value))

  let value: Json | undefined
  let invalid: string | null = null
  if (type === 'number') {
    const n = parseNumberInput(text)
    if (Number.isNaN(n)) invalid = 'Saisissez un nombre (ex. 47.5 ou 0.01).'
    else if (meta.integer && !Number.isInteger(n)) invalid = 'Saisissez un nombre entier.'
    else if ((meta.min !== undefined && n < meta.min) || (meta.max !== undefined && n > meta.max))
      invalid = `Valeur autorisée : de ${meta.min ?? '…'} à ${meta.max ?? '…'}${meta.unit ? ` ${meta.unit}` : ''}.`
    else value = n
  } else if (type === 'boolean') value = text === 'true'
  else if (type === 'object' || type === 'array') {
    try {
      value = JSON.parse(text) as Json
    } catch {
      invalid = 'JSON invalide.'
    }
  } else value = text

  return (
    <ChangeDialog
      title={`Modifier : ${meta.label}`}
      call={value === undefined ? null : { fn: 'admin_set_config', args: { p_key: row.key, p_value: value } }}
      invalid={invalid}
      withSafety={SAFETY_KEYS.has(row.key)}
      onDone={onDone}
      onClose={onClose}
    >
      <p className="font-mono text-[11px] text-white/40">app_config · {row.key}</p>
      {meta.hint && <p className="text-xs text-white/55">{meta.hint}</p>}
      {meta.warning && <SettingWarning text={meta.warning} testId="setting-editor-warning" />}
      <label className={LABEL}>
        <span>Nouvelle valeur{meta.unit ? ` (${meta.unit})` : ''}</span>
        {type === 'boolean' ? (
          <select value={text} onChange={(e) => setText(e.target.value)} className={INPUT} data-testid="setting-input">
            <option value="true" className="bg-[#120E1D]">oui</option>
            <option value="false" className="bg-[#120E1D]">non</option>
          </select>
        ) : type === 'object' || type === 'array' ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={`${INPUT} font-mono text-xs`} data-testid="setting-input" />
        ) : (
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode={type === 'number' ? 'decimal' : undefined} className={INPUT} data-testid="setting-input" autoFocus />
        )}
      </label>
    </ChangeDialog>
  )
}

const PACK_LABELS = { tokens: 'Tokens', price: 'Prix ($)', is_popular: 'Populaire', display_order: 'Ordre', is_active: 'Actif' }

function PackEditor({ pack, onDone, onClose }: { pack: AdminTokenPack | null; onDone: (m: string) => void; onClose: () => void }) {
  const [tokens, setTokens] = useState(pack ? String(pack.tokens) : '')
  const [price, setPrice] = useState(pack ? String(pack.price) : '')
  const [popular, setPopular] = useState(pack?.is_popular ?? false)
  const [order, setOrder] = useState(String(pack?.display_order ?? 0))
  const [active, setActive] = useState(pack?.is_active ?? true)

  const t = parseNumberInput(tokens)
  const p = parseNumberInput(price)
  const o = parseNumberInput(order)
  const invalid =
    !Number.isInteger(t) || t < 1 ? 'Nombre de tokens : entier d’au moins 1.' : !(p > 0) ? 'Prix en dollars supérieur à 0.' : !Number.isInteger(o) ? 'Ordre : nombre entier.' : null

  return (
    <ChangeDialog
      title={pack ? `Modifier le pack de ${pack.tokens} tokens` : 'Ajouter un pack'}
      call={{ fn: 'admin_save_token_pack', args: { p_id: pack?.id ?? null, p_tokens: t, p_price: p, p_is_popular: popular, p_display_order: o, p_is_active: active } }}
      invalid={invalid}
      labels={PACK_LABELS}
      withSafety
      onDone={onDone}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          <span>Tokens</span>
          <input value={tokens} onChange={(e) => setTokens(e.target.value)} inputMode="numeric" className={INPUT} data-testid="pack-tokens" />
        </label>
        <label className={LABEL}>
          <span>Prix en dollars</span>
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className={INPUT} data-testid="pack-price" />
        </label>
        <label className={LABEL}>
          <span>Ordre d’affichage</span>
          <input value={order} onChange={(e) => setOrder(e.target.value)} inputMode="numeric" className={INPUT} />
        </label>
        <div className="space-y-2 pt-5">
          <label className={CHECK}>
            <input type="checkbox" checked={popular} onChange={(e) => setPopular(e.target.checked)} />
            Populaire
          </label>
          <label className={CHECK}>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} data-testid="pack-active" />
            Actif (en vente)
          </label>
        </div>
      </div>
      {t > 0 && p > 0 && <p className="text-[11px] text-white/45">Soit {formatUsdRate(p / t)} par token.</p>}
    </ChangeDialog>
  )
}

const GIFT_LABELS = { name: 'Nom', emoji: 'Emoji', price: 'Prix (tokens)', sort_order: 'Ordre', is_active: 'Actif' }

function GiftEditor({ gift, onDone, onClose }: { gift: AdminGift | null; onDone: (m: string) => void; onClose: () => void }) {
  const [name, setName] = useState(gift?.name ?? '')
  const [emoji, setEmoji] = useState(gift?.emoji ?? '')
  const [price, setPrice] = useState(gift ? String(gift.price) : '')
  const [order, setOrder] = useState(String(gift?.sort_order ?? 0))
  const [active, setActive] = useState(gift?.is_active ?? true)

  const p = parseNumberInput(price)
  const o = parseNumberInput(order)
  const invalid = !name.trim()
    ? 'Le nom est obligatoire.'
    : !emoji.trim()
      ? 'L’emoji est obligatoire.'
      : !Number.isInteger(p) || p < 1
        ? 'Prix : nombre entier de tokens, au moins 1.'
        : !Number.isInteger(o)
          ? 'Ordre : nombre entier.'
          : null

  return (
    <ChangeDialog
      title={gift ? `Modifier le cadeau ${gift.emoji} ${gift.name}` : 'Ajouter un cadeau'}
      call={{ fn: 'admin_save_gift', args: { p_id: gift?.id ?? null, p_name: name, p_emoji: emoji, p_price: p, p_sort_order: o, p_is_active: active } }}
      invalid={invalid}
      labels={GIFT_LABELS}
      withSafety={false}
      onDone={onDone}
      onClose={onClose}
    >
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <label className={LABEL}>
          <span>Nom</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={INPUT} />
        </label>
        <label className={LABEL}>
          <span>Emoji</span>
          <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={16} className={`${INPUT} text-center`} />
        </label>
        <label className={LABEL}>
          <span>Prix en tokens</span>
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" className={INPUT} data-testid="gift-price" />
        </label>
        <label className={LABEL}>
          <span>Ordre</span>
          <input value={order} onChange={(e) => setOrder(e.target.value)} inputMode="numeric" className={INPUT} />
        </label>
      </div>
      <label className={CHECK}>
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Actif (proposé aux hommes)
      </label>
    </ChangeDialog>
  )
}

const CURRENCY_LABELS = { country_name: 'Pays', currency_code: 'Monnaie', currency_symbol: 'Symbole', usd_rate: 'Pour 1 $', rounding_step: 'Arrondi' }

function CurrencyEditor({ currency, onDone, onClose }: { currency: AdminCountryCurrency | null; onDone: (m: string) => void; onClose: () => void }) {
  const [code, setCode] = useState(currency?.country_code ?? '')
  const [name, setName] = useState(currency?.country_name ?? '')
  const [currencyCode, setCurrencyCode] = useState(currency?.currency_code ?? '')
  const [symbol, setSymbol] = useState(currency?.currency_symbol ?? '')
  const [rate, setRate] = useState(currency ? String(currency.usd_rate) : '')
  const [rounding, setRounding] = useState(String(currency?.rounding_step ?? 0))

  const r = parseNumberInput(rate)
  const step = parseNumberInput(rounding)
  const invalid = !/^[A-Za-z]{2}$/.test(code.trim())
    ? 'Code pays : 2 lettres (ex. CI).'
    : !name.trim()
      ? 'Le nom du pays est obligatoire.'
      : !/^[A-Za-z]{3}$/.test(currencyCode.trim())
        ? 'Code de monnaie : 3 lettres (ex. XOF).'
        : !symbol.trim()
          ? 'Le symbole est obligatoire.'
          : !(r > 0)
            ? 'Taux : nombre d’unités locales pour 1 dollar, supérieur à 0.'
            : !(step >= 0)
              ? 'Arrondi : 0 ou plus.'
              : null

  return (
    <ChangeDialog
      title={currency ? `Modifier la monnaie : ${currency.country_name}` : 'Ajouter un pays'}
      call={{
        fn: 'admin_save_country_currency',
        args: { p_country_code: code, p_country_name: name, p_currency_code: currencyCode, p_currency_symbol: symbol, p_usd_rate: r, p_rounding_step: step },
      }}
      invalid={invalid}
      labels={CURRENCY_LABELS}
      withSafety={false}
      onDone={onDone}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          <span>Code pays</span>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={2} disabled={currency !== null} className={`${INPUT} uppercase disabled:opacity-60`} />
        </label>
        <label className={LABEL}>
          <span>Nom du pays</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
        </label>
        <label className={LABEL}>
          <span>Monnaie</span>
          <input value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())} maxLength={3} className={`${INPUT} uppercase`} />
        </label>
        <label className={LABEL}>
          <span>Symbole</span>
          <input value={symbol} onChange={(e) => setSymbol(e.target.value)} maxLength={8} className={INPUT} />
        </label>
        <label className={LABEL}>
          <span>Unités pour 1 dollar</span>
          <input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" className={INPUT} data-testid="currency-rate" />
        </label>
        <label className={LABEL}>
          <span>Arrondi (0 = aucun)</span>
          <input value={rounding} onChange={(e) => setRounding(e.target.value)} inputMode="decimal" className={INPUT} />
        </label>
      </div>
    </ChangeDialog>
  )
}

/**
 * Modifier un niveau des femmes (table female_levels) : gains de la semaine requis et prix maximum débloqué.
 * Les mêmes règles que la base sont vérifiées dès la saisie ; la base les revérifie (admin_save_female_level).
 */
function LevelEditor({ level, levels, onDone, onClose }: { level: FemaleLevel; levels: FemaleLevel[]; onDone: (m: string) => void; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [credits, setCredits] = useState(String(level.min_weekly_credits))
  const [price, setPrice] = useState(String(level.max_price_per_minute))

  const isFirst = levels.length > 0 && level.level === Math.min(...levels.map((l) => l.level))
  const prev = [...levels].filter((l) => l.level < level.level).sort((a, b) => b.level - a.level)[0]
  const next = [...levels].filter((l) => l.level > level.level).sort((a, b) => a.level - b.level)[0]
  const c = parseNumberInput(credits)
  const p = parseNumberInput(price)
  const unchanged = c === Number(level.min_weekly_credits) && p === Number(level.max_price_per_minute)

  const invalid = !Number.isInteger(c) || c < 0
    ? 'Crédits : nombre entier, 0 ou plus.'
    : !Number.isInteger(p) || p < 1
      ? 'Prix : nombre entier de tokens, au moins 1.'
      : isFirst && c !== 0
        ? 'Le premier niveau commence toujours à 0 crédit.'
        : prev && (c <= Number(prev.min_weekly_credits) || p <= Number(prev.max_price_per_minute))
          ? `Le niveau ${level.level} doit demander plus de ${formatNumber(prev.min_weekly_credits)} crédits et débloquer plus de ${prev.max_price_per_minute} tokens/min (niveau ${prev.level}).`
          : next && (c >= Number(next.min_weekly_credits) || p >= Number(next.max_price_per_minute))
            ? `Le niveau ${level.level} doit demander moins de ${formatNumber(next.min_weekly_credits)} crédits et débloquer moins de ${next.max_price_per_minute} tokens/min (niveau ${next.level}).`
            : null

  return (
    <ConfirmDialog
      title={`Modifier le niveau ${level.level}`}
      confirmLabel="Enregistrer"
      reason="required"
      reasonPlaceholder="Motif de la modification (enregistré dans le Journal)"
      valid={!invalid && !unchanged}
      onConfirm={async (reason) => {
        const { data, error } = await supabase.rpc('admin_save_female_level', {
          p_level: level.level,
          p_min_weekly_credits: c,
          p_max_price_per_minute: p,
          p_reason: reason,
        })
        if (error) throw error
        const adjusted = Number(data?.prices_adjusted ?? 0)
        onDone(
          adjusted > 0
            ? `Niveau ${level.level} enregistré et inscrit au Journal. Prix baissé automatiquement pour ${formatNumber(adjusted)} femme(s).`
            : `Niveau ${level.level} enregistré et inscrit au Journal.`
        )
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="font-mono text-[11px] text-white/40">female_levels · niveau {level.level}</p>
        <p className="text-xs text-white/55">
          Toutes les femmes sont recalculées avec les nouvelles valeurs. Si son prix dépasse le maximum de son niveau, il baisse tout seul.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            <span>Dès (crédits par semaine)</span>
            <input
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              inputMode="numeric"
              disabled={isFirst}
              className={`${INPUT} disabled:opacity-60`}
              data-testid="level-credits-input"
            />
          </label>
          <label className={LABEL}>
            <span>Prix maximum (tokens/min)</span>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" className={INPUT} data-testid="level-price-input" autoFocus />
          </label>
        </div>
        {invalid ? (
          <p className="text-xs font-semibold text-amber-200" data-testid="change-invalid">{invalid}</p>
        ) : unchanged ? (
          <p className="text-xs text-white/55" data-testid="change-unchanged">Aucun changement par rapport à la valeur actuelle.</p>
        ) : (
          <ChangePreview
            preview={{
              before: { min_weekly_credits: Number(level.min_weekly_credits), max_price_per_minute: Number(level.max_price_per_minute) },
              after: { min_weekly_credits: c, max_price_per_minute: p },
            }}
            labels={LEVEL_LABELS}
          />
        )}
      </div>
    </ConfirmDialog>
  )
}

const LEVEL_LABELS = { min_weekly_credits: 'Dès (crédits / semaine)', max_price_per_minute: 'Prix maximum (tokens/min)' }

/** Unité de l'objectif de chaque tâche. */
const TASK_UNITS: Record<string, string> = {
  daily_online: 'minutes en ligne',
  daily_calls: 'appels',
  daily_replies: 'réponses',
  weekly_credits: 'crédits gagnés',
}
const TASK_LABELS = { target: 'Objectif', reward_credits: 'Récompense (crédits)', min_call_seconds: 'Durée min. d’un appel (s)', is_active: 'Active' }

/**
 * Modifier une tâche des femmes (table female_tasks) : objectif, récompense, durée minimale d'un appel, active ou non.
 * Les mêmes règles que la base sont vérifiées dès la saisie ; la base les revérifie (admin_save_female_task).
 */
function TaskEditor({ task, onDone, onClose }: { task: FemaleTask; onDone: (m: string) => void; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const isCalls = task.task_key === 'daily_calls'
  const [target, setTarget] = useState(String(task.target))
  const [reward, setReward] = useState(String(task.reward_credits))
  const [minCall, setMinCall] = useState(String(task.min_call_seconds ?? 60))
  const [active, setActive] = useState(task.is_active)

  const tg = parseNumberInput(target)
  const rw = parseNumberInput(reward)
  const mc = isCalls ? parseNumberInput(minCall) : null
  const unchanged = tg === Number(task.target) && rw === Number(task.reward_credits) && active === task.is_active && (!isCalls || mc === Number(task.min_call_seconds))

  const invalid = !Number.isInteger(tg) || tg < 1 || tg > 1_000_000_000
    ? 'Objectif : nombre entier, au moins 1.'
    : task.task_key === 'daily_online' && tg > 1440
      ? 'Une journée compte 1 440 minutes au plus.'
      : !Number.isInteger(rw) || rw < 1 || rw > 1_000_000
        ? 'Récompense : nombre entier de crédits, au moins 1.'
        : isCalls && (!Number.isInteger(mc) || (mc ?? 0) < 1 || (mc ?? 0) > 86400)
          ? 'Durée minimale d’un appel : nombre entier de secondes, au moins 1.'
          : null

  const name = FEMALE_TASK_LABELS[task.task_key] ?? task.task_key
  const before: { [key: string]: Json } = { target: Number(task.target), reward_credits: Number(task.reward_credits), is_active: task.is_active }
  const after: { [key: string]: Json } = { target: tg, reward_credits: rw, is_active: active }
  if (isCalls) {
    before.min_call_seconds = task.min_call_seconds
    after.min_call_seconds = mc
  }

  return (
    <ConfirmDialog
      title={`Modifier la tâche « ${name} »`}
      confirmLabel="Enregistrer"
      reason="required"
      reasonPlaceholder="Motif de la modification (enregistré dans le Journal)"
      valid={!invalid && !unchanged}
      onConfirm={async (reason) => {
        const { error } = await supabase.rpc('admin_save_female_task', {
          p_task_key: task.task_key,
          p_target: tg,
          p_reward_credits: rw,
          p_is_active: active,
          p_min_call_seconds: isCalls ? mc : null,
          p_reason: reason,
        })
        if (error) throw error
        onDone(`Tâche « ${name} » enregistrée et inscrite au Journal.`)
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="font-mono text-[11px] text-white/40">female_tasks · {task.task_key}</p>
        <p className="text-xs text-white/55">
          La nouvelle valeur s’applique tout de suite. Une tâche déjà réclamée aujourd’hui (ou cette semaine) reste réclamée.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            <span>Objectif ({TASK_UNITS[task.task_key] ?? 'nombre'})</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="numeric" className={INPUT} data-testid="task-target-input" autoFocus />
          </label>
          <label className={LABEL}>
            <span>Récompense (crédits)</span>
            <input value={reward} onChange={(e) => setReward(e.target.value)} inputMode="numeric" className={INPUT} data-testid="task-reward-input" />
          </label>
          {isCalls && (
            <label className={LABEL}>
              <span>Durée min. d’un appel (secondes)</span>
              <input value={minCall} onChange={(e) => setMinCall(e.target.value)} inputMode="numeric" className={INPUT} data-testid="task-min-call-input" />
            </label>
          )}
        </div>
        <label className={CHECK}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} data-testid="task-active" />
          Tâche active (visible par les femmes)
        </label>
        {invalid ? (
          <p className="text-xs font-semibold text-amber-200" data-testid="change-invalid">{invalid}</p>
        ) : unchanged ? (
          <p className="text-xs text-white/55" data-testid="change-unchanged">Aucun changement par rapport à la valeur actuelle.</p>
        ) : (
          <ChangePreview preview={{ before, after }} labels={TASK_LABELS} />
        )}
      </div>
    </ConfirmDialog>
  )
}
/** Langues des noms de badges (le français est obligatoire, les autres reprennent le français si vides). */
const BADGE_LANGS: { code: keyof RatingBadgeLabels; label: string }[] = [
  { code: 'fr', label: 'Français (obligatoire)' },
  { code: 'en', label: 'Anglais' },
  { code: 'ar', label: 'Arabe' },
  { code: 'es', label: 'Espagnol' },
  { code: 'mg', label: 'Malgache' },
  { code: 'pt', label: 'Portugais' },
  { code: 'sw', label: 'Swahili' },
]
const BADGE_LABELS: Record<string, string> = {
  name: 'Nom (français)',
  emoji: 'Emoji',
  sort_order: 'Ordre',
  is_active: 'Actif',
  label_en: 'Anglais',
  label_ar: 'Arabe',
  label_es: 'Espagnol',
  label_mg: 'Malgache',
  label_pt: 'Portugais',
  label_sw: 'Swahili',
}

/**
 * Créer ou modifier un badge de notation (table rating_badges) : nom dans les 7 langues, emoji, ordre, actif.
 * Un badge ne se supprime pas : on le désactive (les badges déjà reçus restent comptés).
 */
function BadgeEditor({ badge, nextOrder, onDone, onClose }: { badge: RatingBadge | null; nextOrder: number; onDone: (m: string) => void; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const [labels, setLabels] = useState<Record<string, string>>(() => Object.fromEntries(BADGE_LANGS.map(({ code }) => [code, badge?.labels[code] ?? ''])))
  const [emoji, setEmoji] = useState(badge?.emoji ?? '')
  const [order, setOrder] = useState(String(badge?.sort_order ?? nextOrder))
  const [active, setActive] = useState(badge?.is_active ?? true)

  const clean = Object.fromEntries(BADGE_LANGS.map(({ code }) => [code, (labels[code] ?? '').trim()]))
  const so = parseNumberInput(order)
  const em = emoji.trim()
  const describe = (l: Record<string, string>, e: string, s: number, a: boolean): { [key: string]: Json } => ({
    name: l.fr ?? '',
    emoji: e || null,
    sort_order: s,
    is_active: a,
    ...Object.fromEntries(BADGE_LANGS.filter(({ code }) => code !== 'fr').map(({ code }) => [`label_${code}`, l[code] || null])),
  })
  const before = badge
    ? describe(Object.fromEntries(BADGE_LANGS.map(({ code }) => [code, badge.labels[code] ?? ''])), badge.emoji ?? '', badge.sort_order, badge.is_active)
    : null
  const after = describe(clean, em, so, active)
  const unchanged = before !== null && JSON.stringify(before) === JSON.stringify(after)

  const invalid = !clean.fr
    ? 'Le nom en français est obligatoire.'
    : BADGE_LANGS.some(({ code }) => clean[code].length > 40)
      ? 'Chaque nom : 40 caractères au plus.'
      : [...em].length > 16
        ? 'Emoji trop long.'
        : !Number.isInteger(so) || so < 0 || so > 1000
          ? 'Ordre : nombre entier de 0 à 1000.'
          : null

  return (
    <ConfirmDialog
      title={badge ? `Modifier le badge « ${badge.labels.fr} »` : 'Ajouter un badge'}
      confirmLabel="Enregistrer"
      reason="required"
      reasonPlaceholder="Motif de la modification (enregistré dans le Journal)"
      valid={!invalid && !unchanged}
      onConfirm={async (reason) => {
        const payload = Object.fromEntries(Object.entries(clean).filter(([, v]) => v)) as RatingBadgeLabels
        const { error } = await supabase.rpc('admin_save_rating_badge', {
          p_badge_key: badge?.badge_key ?? null,
          p_labels: payload,
          p_emoji: em || null,
          p_is_active: active,
          p_sort_order: so,
          p_reason: reason,
        })
        if (error) throw error
        onDone(`Badge « ${clean.fr} » ${badge ? 'enregistré' : 'ajouté'} et inscrit au Journal.`)
      }}
      onClose={onClose}
    >
      <div className="space-y-3">
        <p className="font-mono text-[11px] text-white/40">rating_badges · {badge?.badge_key ?? 'nouveau (clé créée par le serveur)'}</p>
        <p className="text-xs text-white/55">
          Uniquement des badges positifs. Un nom vide dans une langue affiche le nom français. Un badge désactivé n’est plus proposé aux hommes, mais ceux déjà reçus restent comptés.
        </p>
        <div className="grid grid-cols-2 gap-3">
          {BADGE_LANGS.map(({ code, label }) => (
            <label key={code} className={`${LABEL} ${code === 'fr' ? 'col-span-2' : ''}`}>
              <span>{label}</span>
              <input
                value={labels[code] ?? ''}
                onChange={(e) => setLabels((prev) => ({ ...prev, [code]: e.target.value }))}
                maxLength={40}
                dir={code === 'ar' ? 'rtl' : undefined}
                className={INPUT}
                data-testid={`badge-label-${code}`}
                autoFocus={code === 'fr'}
              />
            </label>
          ))}
          <label className={LABEL}>
            <span>Emoji</span>
            <input value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={16} className={INPUT} data-testid="badge-emoji" />
          </label>
          <label className={LABEL}>
            <span>Ordre d’affichage</span>
            <input value={order} onChange={(e) => setOrder(e.target.value)} inputMode="numeric" className={INPUT} data-testid="badge-order" />
          </label>
        </div>
        <label className={CHECK}>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} data-testid="badge-active" />
          Badge actif (proposé aux hommes après un appel)
        </label>
        {invalid ? (
          <p className="text-xs font-semibold text-amber-200" data-testid="change-invalid">{invalid}</p>
        ) : unchanged ? (
          <p className="text-xs text-white/55" data-testid="change-unchanged">Aucun changement par rapport à la valeur actuelle.</p>
        ) : (
          <ChangePreview preview={{ before, after }} labels={BADGE_LABELS} />
        )}
      </div>
    </ConfirmDialog>
  )
}

const formatNumber = (n: number) => Number(n).toLocaleString('fr-FR')

function Section({ title, description, action, children, testId }: { title: string; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">{title}</h2>
          {description && <p className="mt-0.5 text-[11px] text-white/45">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

const EditButton = ({ onClick, testId, label = 'Modifier' }: { onClick: () => void; testId?: string; label?: string }) => (
  <button type="button" onClick={onClick} className={`${BTN_GHOST} px-2.5 py-1.5 text-xs`} data-testid={testId}>
    {label === 'Modifier' ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
    {label}
  </button>
)

const TH = 'py-1.5 pe-3 text-[10px] font-bold uppercase tracking-wider text-white/40'
const TD = 'py-2 pe-3 tabular-nums'

/** Réglages : app_config, packs, cadeaux et monnaies, modifiables sans toucher au code (rôle admin uniquement). */
export function AdminSettings() {
  const supabase = useMemo(() => createClient(), [])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [levels, setLevels] = useState<FemaleLevel[] | null>(null)
  const [levelsError, setLevelsError] = useState<string | null>(null)
  const [tasks, setTasks] = useState<FemaleTask[] | null>(null)
  const [tasksError, setTasksError] = useState<string | null>(null)
  const [badges, setBadges] = useState<RatingBadge[] | null>(null)
  const [badgesError, setBadgesError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      Promise.all([
        supabase.rpc('admin_get_settings'),
        supabase.from('female_levels').select('level, min_weekly_credits, max_price_per_minute').order('level'),
        supabase.from('female_tasks').select('task_key, period, target, reward_credits, min_call_seconds, is_active, sort_order').order('sort_order'),
        supabase.from('rating_badges').select('badge_key, emoji, labels, is_active, sort_order').order('sort_order').order('badge_key'),
      ]).then(([{ data, error: rpcError }, levelsResult, tasksResult, badgesResult]) => {
        if (badgesResult.error) {
          console.error('[réglages] Badges de notation indisponibles :', badgesResult.error)
          setBadgesError(adminErrorMessage(badgesResult.error))
        } else {
          setBadges(badgesResult.data as RatingBadge[])
          setBadgesError(null)
        }
        if (rpcError) {
          if (rpcError.message?.includes('KAREA_ADMIN_ONLY')) setForbidden(true)
          else setError(adminErrorMessage(rpcError))
        } else {
          setSettings(data)
          setError(null)
        }
        if (levelsResult.error) {
          console.error('[réglages] Niveaux des femmes indisponibles :', levelsResult.error)
          setLevelsError(adminErrorMessage(levelsResult.error))
        } else {
          setLevels(levelsResult.data as FemaleLevel[])
          setLevelsError(null)
        }
        if (tasksResult.error) {
          console.error('[réglages] Tâches des femmes indisponibles :', tasksResult.error)
          setTasksError(adminErrorMessage(tasksResult.error))
        } else {
          setTasks(tasksResult.data as FemaleTask[])
          setTasksError(null)
        }
        setIsLoading(false)
      }),
    [supabase]
  )

  useEffect(() => {
    void load()
  }, [load])

  const done = (message: string) => {
    setEditor(null)
    setToast(message)
    setTimeout(() => setToast((t) => (t === message ? null : t)), 3500)
    setIsLoading(true)
    void load()
  }

  if (forbidden) {
    return (
      <div data-testid="admin-settings-forbidden">
        <PageHeader title="Réglages" />
        <div className={`${CARD} flex flex-col items-center px-6 py-14 text-center`}>
          <Lock className="h-8 w-8 text-white/40" />
          <p className="mt-3 text-sm font-bold">Réservé au rôle administrateur</p>
          <p className="mt-1 max-w-sm text-xs text-white/50">Les prix, les pourcentages et la valeur d’un crédit ne peuvent être vus et modifiés que par un administrateur, jamais par un modérateur.</p>
        </div>
      </div>
    )
  }

  const byGroup = CONFIG_GROUPS.map((g) => ({ ...g, rows: (settings?.config ?? []).filter((c) => configMeta(c.key).group === g.key) })).filter((g) => g.rows.length > 0)
  const closeEditor = () => setEditor(null)

  return (
    <div className="space-y-5" data-testid="admin-settings">
      <PageHeader title="Réglages" subtitle="Valeurs lues par l’application dans app_config, female_levels, female_tasks, rating_badges, token_packs, gifts et country_currencies. Chaque modification demande un motif et va au Journal." />

      <ErrorBox message={error} />

      {!settings && isLoading && (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-white/40" />
        </div>
      )}

      {settings && (
        <div className={`space-y-5 ${isLoading ? 'opacity-60' : ''}`}>
          {/* Contrôle anti-perte et suppression des messages */}
          <div className="grid gap-3 lg:grid-cols-2">
            <Section title="Contrôle anti-perte" description="Vérifié à chaque modification d’une part, de la valeur d’un crédit ou d’un pack." testId="settings-safety">
              <SafetyBox safety={settings.safety} />
            </Section>
            <Section title="Suppression automatique des messages" testId="settings-purge">
              {settings.message_purge.scheduled ? (
                <p className="flex items-start gap-2 text-xs text-emerald-200">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  Planifiée chaque nuit : messages de plus de {settings.message_purge.retention_days ?? '?'} jours supprimés, sauf les conversations signalées non traitées.
                </p>
              ) : (
                <p className="flex items-start gap-2 text-xs text-amber-200" role="alert">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
                  Non planifiée : activez l’extension pg_cron (Supabase › Database › Extensions) puis ré-exécutez le SQL de l’étape 3.
                </p>
              )}
            </Section>
          </div>

          {/* SasPay : configuration du paiement des tokens (vérifiée côté serveur) */}
          <AdminSaspaySettings />

          {/* app_config */}
          {byGroup.map((g) => (
            <Section key={g.key} title={g.title} description={g.description} testId={`settings-group-${g.key}`}>
              <ul className="divide-y divide-white/[0.05]">
                {g.rows.map((row) => {
                  const meta = configMeta(row.key)
                  const hint = meta.hint ?? row.description
                  return (
                    <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-testid={`setting-${row.key}`}>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                          {meta.label}
                          {meta.unused && <Badge tone="neutral">pas encore utilisé</Badge>}
                        </p>
                        <p className="font-mono text-[10px] text-white/35">{row.key}</p>
                        {hint && <p className="text-[11px] text-white/45">{hint}</p>}
                        {meta.warning && <SettingWarning text={meta.warning} testId={`setting-warning-${row.key}`} compact />}
                      </div>
                      <p className="font-mono text-sm font-bold tabular-nums" data-testid="setting-value">
                        {meta.datetime && typeof row.value === 'string' ? formatDateTime(row.value) : showValue(row.value)}
                        {meta.unit && <span className="ms-1 font-sans text-[11px] font-normal text-white/45">{meta.unit}</span>}
                      </p>
                      {meta.derived ? (
                        <span className="text-[11px] text-white/40">{meta.readOnlyLabel ?? 'calculée'}</span>
                      ) : (
                        <EditButton onClick={() => setEditor({ kind: 'config', row })} testId={`edit-${row.key}`} />
                      )}
                    </li>
                  )
                })}
              </ul>
            </Section>
          ))}

          {/* Niveaux des femmes */}
          <Section
            title="Niveaux des femmes"
            description="Le niveau dépend des crédits gagnés dans la semaine (appels et cadeaux, meilleure des deux dernières semaines) et débloque un prix maximum par minute pour les appels directs. Le Hasard garde son propre tarif."
            testId="settings-levels"
          >
            {levelsError ? (
              <ErrorBox message={levelsError} />
            ) : !levels || levels.length === 0 ? (
              <p className="text-xs text-white/50">Aucun niveau trouvé dans la table female_levels.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr>
                      <th className={TH}>Niveau</th>
                      <th className={`${TH} text-end`}>Dès (crédits / semaine)</th>
                      <th className={`${TH} text-end`}>Prix maximum</th>
                      <th className={TH} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {levels.map((l) => (
                      <tr key={l.level} data-testid={`level-admin-row-${l.level}`}>
                        <td className={`${TD} font-bold`}>
                          <span className="inline-flex items-center gap-1.5">
                            <Crown className="h-3.5 w-3.5 text-[#FF7AA8]" />
                            Niveau {l.level}
                          </span>
                        </td>
                        <td className={`${TD} text-end`} data-testid="level-admin-credits">{formatNumber(l.min_weekly_credits)}</td>
                        <td className={`${TD} text-end`} data-testid="level-admin-price">{formatNumber(l.max_price_per_minute)} tokens/min</td>
                        <td className="py-2 text-end">
                          <EditButton onClick={() => setEditor({ kind: 'level', level: l })} testId={`edit-level-${l.level}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* Tâches des femmes */}
          <Section
            title="Tâches des femmes"
            description="Tâches du jour (remises à zéro à minuit, heure de Kinshasa) et de la semaine (du lundi au dimanche). Réservées aux femmes vérifiées, une réclamation par jour ou par semaine. Les récompenses s’ajoutent à leurs crédits retirables, à part des gains d’appels (« Bonus tâches » dans Finances), et ne comptent pas pour les niveaux."
            testId="settings-tasks"
          >
            {tasksError ? (
              <ErrorBox message={tasksError} />
            ) : !tasks || tasks.length === 0 ? (
              <p className="text-xs text-white/50">Aucune tâche trouvée dans la table female_tasks.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead>
                    <tr>
                      <th className={TH}>Tâche</th>
                      <th className={`${TH} text-end`}>Objectif</th>
                      <th className={`${TH} text-end`}>Récompense</th>
                      <th className={TH}>État</th>
                      <th className={TH} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {tasks.map((task) => (
                      <tr key={task.task_key} className={task.is_active ? '' : 'text-white/40'} data-testid={`task-admin-row-${task.task_key}`}>
                        <td className={`${TD} font-bold`}>
                          <span className="inline-flex items-center gap-1.5">
                            <ClipboardList className="h-3.5 w-3.5 text-[#FF7AA8]" />
                            {FEMALE_TASK_LABELS[task.task_key] ?? task.task_key}
                          </span>
                          <span className="block font-mono text-[10px] font-normal text-white/35">
                            {task.task_key} · {task.period === 'week' ? 'chaque semaine' : 'chaque jour'}
                          </span>
                        </td>
                        <td className={`${TD} text-end`} data-testid="task-admin-target">
                          {formatNumber(task.target)} {TASK_UNITS[task.task_key] ?? ''}
                          {task.task_key === 'daily_calls' && task.min_call_seconds !== null && (
                            <span className="block text-[10px] text-white/45">d’au moins {formatNumber(task.min_call_seconds)} s</span>
                          )}
                        </td>
                        <td className={`${TD} text-end`} data-testid="task-admin-reward">+{formatNumber(task.reward_credits)} crédits</td>
                        <td className={TD}>{task.is_active ? <Badge tone="green">active</Badge> : <Badge tone="neutral">désactivée</Badge>}</td>
                        <td className="py-2 text-end">
                          <EditButton onClick={() => setEditor({ kind: 'task', task })} testId={`edit-task-${task.task_key}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* Badges de notation */}
          <Section
            title="Badges de notation"
            description="Badges positifs que l’homme peut donner à la femme après un appel vidéo (3 au plus par note). Un badge ne se supprime pas : désactivez-le."
            action={<EditButton label="Ajouter" onClick={() => setEditor({ kind: 'badge', badge: null })} testId="add-badge" />}
            testId="settings-badges"
          >
            {badgesError ? (
              <ErrorBox message={badgesError} />
            ) : !badges || badges.length === 0 ? (
              <p className="text-xs text-white/50">Aucun badge trouvé dans la table rating_badges.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr>
                      <th className={TH}>Badge</th>
                      <th className={`${TH} text-end`}>Ordre</th>
                      <th className={TH}>État</th>
                      <th className={TH} />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {badges.map((b) => (
                      <tr key={b.badge_key} className={b.is_active ? '' : 'text-white/40'} data-testid={`badge-admin-row-${b.badge_key}`}>
                        <td className={`${TD} font-bold`}>
                          <span className="inline-flex items-center gap-1.5">
                            {b.emoji && <span aria-hidden="true">{b.emoji}</span>}
                            {b.labels.fr}
                          </span>
                          <span className="block font-mono text-[10px] font-normal text-white/35">
                            {b.badge_key} · {BADGE_LANGS.filter(({ code }) => b.labels[code]).length}/7 langues
                          </span>
                        </td>
                        <td className={`${TD} text-end`}>{b.sort_order}</td>
                        <td className={TD}>{b.is_active ? <Badge tone="green">actif</Badge> : <Badge tone="neutral">désactivé</Badge>}</td>
                        <td className="py-2 text-end">
                          <EditButton onClick={() => setEditor({ kind: 'badge', badge: b })} testId={`edit-badge-${b.badge_key}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* Packs */}
          <Section
            title="Packs de tokens"
            description="Prix en dollars US (convertis dans la monnaie locale avec le tableau des pays). Un pack ne se supprime pas : désactivez-le."
            action={<EditButton label="Ajouter" onClick={() => setEditor({ kind: 'pack', pack: null })} testId="add-pack" />}
            testId="settings-packs"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr>
                    <th className={TH}>Tokens</th>
                    <th className={`${TH} text-end`}>Prix</th>
                    <th className={`${TH} text-end`}>Par token</th>
                    <th className={TH}>État</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {settings.packs.map((p) => (
                    <tr key={p.id} className={p.is_active ? '' : 'text-white/40'} data-testid="pack-row">
                      <td className={`${TD} font-bold`}>{p.tokens.toLocaleString('fr-FR')}</td>
                      <td className={`${TD} text-end`}>{p.currency === 'USD' ? formatUsd(p.price) : `${p.price} ${p.currency}`}</td>
                      <td className={`${TD} text-end text-white/60`}>{p.tokens > 0 ? formatUsdRate(Number(p.price) / p.tokens) : '—'}</td>
                      <td className={`${TD} space-x-1`}>
                        {p.is_active ? <Badge tone="green">actif</Badge> : <Badge tone="neutral">désactivé</Badge>}
                        {p.is_popular && <Badge tone="pink">populaire</Badge>}
                      </td>
                      <td className="py-2 text-end">
                        <EditButton onClick={() => setEditor({ kind: 'pack', pack: p })} testId={`edit-pack-${p.tokens}`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {/* Cadeaux */}
          <Section
            title="Cadeaux"
            description="Prix en tokens. Un cadeau ne se supprime pas : désactivez-le."
            action={<EditButton label="Ajouter" onClick={() => setEditor({ kind: 'gift', gift: null })} testId="add-gift" />}
            testId="settings-gifts"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead>
                  <tr>
                    <th className={TH}>Cadeau</th>
                    <th className={`${TH} text-end`}>Prix</th>
                    <th className={TH}>État</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {settings.gifts.map((g) => (
                    <tr key={g.id} className={g.is_active ? '' : 'text-white/40'} data-testid="gift-row">
                      <td className={`${TD} font-semibold`}>
                        <span className="me-1.5">{g.emoji}</span>
                        {g.name}
                      </td>
                      <td className={`${TD} text-end`}>{Number(g.price).toLocaleString('fr-FR')} tokens</td>
                      <td className={TD}>{g.is_active ? <Badge tone="green">actif</Badge> : <Badge tone="neutral">désactivé</Badge>}</td>
                      <td className="py-2 text-end">
                        <EditButton onClick={() => setEditor({ kind: 'gift', gift: g })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {/* Monnaies */}
          <Section
            title="Monnaies par pays"
            description="Nombre d’unités locales pour 1 dollar : sert à afficher les prix des packs et les retraits dans la monnaie du pays."
            action={<EditButton label="Ajouter" onClick={() => setEditor({ kind: 'currency', currency: null })} testId="add-currency" />}
            testId="settings-currencies"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr>
                    <th className={TH}>Pays</th>
                    <th className={TH}>Monnaie</th>
                    <th className={`${TH} text-end`}>Pour 1 $</th>
                    <th className={`${TH} text-end`}>Arrondi</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {settings.currencies.map((c) => (
                    <tr key={c.country_code} data-testid="currency-row">
                      <td className={`${TD} font-semibold`}>
                        <span className="me-1.5 font-mono text-white/40">{c.country_code}</span>
                        {c.country_name}
                      </td>
                      <td className={TD}>
                        {c.currency_code} <span className="text-white/45">({c.currency_symbol})</span>
                      </td>
                      <td className={`${TD} text-end`}>{Number(c.usd_rate).toLocaleString('fr-FR')}</td>
                      <td className={`${TD} text-end text-white/60`}>{Number(c.rounding_step) > 0 ? Number(c.rounding_step).toLocaleString('fr-FR') : '—'}</td>
                      <td className="py-2 text-end">
                        <EditButton onClick={() => setEditor({ kind: 'currency', currency: c })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {/* Tarifs encore dans le code */}
          <Section
            title="Tarifs fixés dans le code (lecture seule)"
            description="Ces valeurs ne sont pas encore dans la base : elles deviendront modifiables lors d’une étape « facturation » à part."
            testId="settings-hardcoded"
          >
            <ul className="divide-y divide-white/[0.05]">
              {HARDCODED_PRICES.map((h) => (
                <li key={h.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{h.label}</p>
                    <p className="text-[11px] text-white/45">{h.where}</p>
                  </div>
                  <p className="font-mono text-sm font-bold">{h.value}</p>
                  <Badge tone="neutral">
                    <Code2 className="h-3 w-3" />
                    fixé dans le code
                  </Badge>
                </li>
              ))}
            </ul>
          </Section>

          {settings.config.some((c) => c.updated_at) && (
            <p className="text-[11px] text-white/35">
              Dernière modification de app_config : {formatDateTime(settings.config.map((c) => c.updated_at ?? '').sort().at(-1) ?? null)}.
            </p>
          )}
        </div>
      )}

      {editor?.kind === 'config' && <ConfigEditor row={editor.row} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'pack' && <PackEditor pack={editor.pack} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'gift' && <GiftEditor gift={editor.gift} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'currency' && <CurrencyEditor currency={editor.currency} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'level' && <LevelEditor level={editor.level} levels={levels ?? []} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'task' && <TaskEditor task={editor.task} onDone={done} onClose={closeEditor} />}
      {editor?.kind === 'badge' && (
        <BadgeEditor
          badge={editor.badge}
          nextOrder={Math.max(0, ...(badges ?? []).map((b) => b.sort_order)) + 1}
          onDone={done}
          onClose={closeEditor}
        />
      )}

      <Toast message={toast} />
    </div>
  )
}
