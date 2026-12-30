'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Bell, Eye, Loader2, Megaphone, Pencil, Plus, RefreshCw, Send, Undo2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/components/i18n/I18nProvider'
import { AnnouncementCard } from '@/components/announcements/AnnouncementNotice'
import { adminErrorMessage, formatDateTime, formatNumber } from '@/lib/admin/format'
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LOCALES, ANNOUNCEMENT_MAX_LENGTH, missingAnnouncementLocales, pickAnnouncementText } from '@/lib/announcements'
import { LOCALES, getDirection, type Locale } from '@/lib/i18n/config'
import type { AdminAnnouncement, AdminAnnouncementList, AnnouncementAudience, AnnouncementAudienceCount, AnnouncementBody, AnnouncementStatus } from '@/types/database'
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, Badge, CARD, ConfirmDialog, EmptyState, ErrorBox, INPUT, PageHeader, Toast } from './ui'

const AUDIENCE_LABELS: Record<AnnouncementAudience, string> = { female: 'Femmes', male: 'Hommes', all: 'Tout le monde' }
/** Dans une phrase : « pour 233 femmes » */
const AUDIENCE_PEOPLE: Record<AnnouncementAudience, [string, string]> = {
  female: ['femme', 'femmes'],
  male: ['homme', 'hommes'],
  all: ['personne', 'personnes'],
}
const STATUS_LABELS: Record<AnnouncementStatus, string> = { draft: 'Brouillon', sent: 'Envoyée', withdrawn: 'Retirée' }
const STATUS_TONES: Record<AnnouncementStatus, 'sky' | 'green' | 'neutral'> = { draft: 'sky', sent: 'green', withdrawn: 'neutral' }

type Texts = Record<Locale, string>
interface Draft {
  id: string | null
  audience: AnnouncementAudience | null
  texts: Texts
}

const emptyTexts = (): Texts => Object.fromEntries(ANNOUNCEMENT_LOCALES.map((code) => [code, ''])) as Texts
const textsOf = (body: AnnouncementBody): Texts => ({ ...emptyTexts(), ...body })
const plural = (n: number, [one, many]: [string, string]) => `${formatNumber(n)} ${n > 1 ? many : one}`
const langNames = (codes: Locale[]) => codes.map((code) => LOCALES[code].name).join(', ')

function audienceSentence(audience: AnnouncementAudience, count: AnnouncementAudienceCount | undefined) {
  if (!count) return 'Nombre de personnes inconnu.'
  return `${plural(count.people, AUDIENCE_PEOPLE[audience])}, dont ${formatNumber(count.with_push)} avec les notifications (${plural(count.devices, ['appareil', 'appareils'])})`
}

/**
 * Admin › Annonces (supabase/sql/annonces.sql) : messages de l'équipe Karea aux femmes, aux hommes ou à tous.
 * Brouillon (modifiable, rien n'est envoyé) → « Envoyer » (motif obligatoire) : une fenêtre une seule fois dans l'appli
 * et une notification sur le téléphone → « Retirer » (motif obligatoire). Tout est décidé et compté par la base.
 */
export function AdminAnnouncements() {
  const supabase = useMemo(() => createClient(), [])
  const [data, setData] = useState<AdminAnnouncementList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [sending, setSending] = useState<AdminAnnouncement | null>(null)
  const [withdrawing, setWithdrawing] = useState<AdminAnnouncement | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(
    () =>
      supabase.rpc('admin_list_announcements').then(({ data: result, error: rpcError }) => {
        if (rpcError) setError(adminErrorMessage(rpcError))
        else {
          setData(result)
          setError(null)
        }
        setIsLoading(false)
      }),
    [supabase]
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const refresh = () => {
    setIsLoading(true)
    void load()
  }

  const send = async (reason: string) => {
    if (!sending) return
    const { data: result, error: rpcError } = await supabase.rpc('admin_send_announcement', { p_id: sending.id, p_reason: reason })
    if (rpcError) throw rpcError
    setSending(null)
    setToast(`Annonce envoyée : ${plural(result?.recipient_count ?? 0, ['personne', 'personnes'])}, ${plural(result?.push_count ?? 0, ['notification', 'notifications'])}.`)
    refresh()
  }

  const withdraw = async (reason: string) => {
    if (!withdrawing) return
    const { error: rpcError } = await supabase.rpc('admin_withdraw_announcement', { p_id: withdrawing.id, p_reason: reason })
    if (rpcError) throw rpcError
    setWithdrawing(null)
    setToast('Annonce retirée.')
    refresh()
  }

  const items = data?.announcements ?? []
  const now = data?.audience_now

  return (
    <div>
      <PageHeader
        title="Annonces"
        subtitle="Message de l’équipe Karea : une fenêtre dans l’appli, une seule fois par personne, et une notification sur le téléphone."
        actions={
          <>
            <button type="button" className={BTN_GHOST} onClick={refresh} disabled={isLoading} data-testid="announcements-refresh">
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={() => setDraft({ id: null, audience: null, texts: emptyTexts() })} disabled={!!draft} data-testid="announcement-new">
              <Plus className="h-3.5 w-3.5" />
              Nouvelle annonce
            </button>
          </>
        }
      />

      <div className="space-y-4">
        <ErrorBox message={error} />

        {draft && (
          <AnnouncementEditor
            key={draft.id ?? 'new'}
            initial={draft}
            audienceNow={now}
            onCancel={() => setDraft(null)}
            onSaved={(saved, created) => {
              setDraft(null)
              setToast(created ? 'Brouillon créé : rien n’est envoyé.' : 'Brouillon enregistré : rien n’est envoyé.')
              setData((current) =>
                current ? { ...current, announcements: created ? [saved, ...current.announcements] : current.announcements.map((a) => (a.id === saved.id ? saved : a)) } : current
              )
            }}
          />
        )}

        {isLoading && !data ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-white/40" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState>Aucune annonce pour l’instant.</EmptyState>
        ) : (
          <ul className="space-y-3" data-testid="announcements-list">
            {items.map((a) => (
              <AnnouncementItem
                key={a.id}
                announcement={a}
                audienceNow={now?.[a.audience]}
                editing={draft?.id === a.id}
                onEdit={() => setDraft({ id: a.id, audience: a.audience, texts: textsOf(a.body) })}
                onSend={() => setSending(a)}
                onWithdraw={() => setWithdrawing(a)}
              />
            ))}
          </ul>
        )}
      </div>

      {sending && (
        <ConfirmDialog
          title="Envoyer cette annonce ?"
          confirmLabel="Envoyer"
          reason="required"
          reasonMinLength={3}
          description={<SendSummary announcement={sending} count={now?.[sending.audience]} />}
          onConfirm={send}
          onClose={() => setSending(null)}
        />
      )}

      {withdrawing && (
        <ConfirmDialog
          title="Retirer cette annonce ?"
          confirmLabel="Retirer"
          tone="danger"
          reason="required"
          reasonMinLength={3}
          description={
            <div className="space-y-2" data-testid="announcement-withdraw-summary">
              <p>
                La fenêtre ne s’affichera plus pour les personnes qui ne l’ont pas encore vue (vue par {formatNumber(withdrawing.seen_count)} sur{' '}
                {formatNumber(withdrawing.recipient_count ?? 0)}).
              </p>
              <p>Les notifications pas encore parties sont annulées ; celles déjà arrivées restent sur les téléphones (les toucher ouvre le Profil, sans fenêtre).</p>
            </div>
          }
          onConfirm={withdraw}
          onClose={() => setWithdrawing(null)}
        />
      )}

      <Toast message={toast} />
    </div>
  )
}

function SendSummary({ announcement, count }: { announcement: AdminAnnouncement; count: AnnouncementAudienceCount | undefined }) {
  const missing = missingAnnouncementLocales(announcement.body)
  return (
    <div className="space-y-2" data-testid="announcement-send-summary">
      <p>
        Une fenêtre s’affichera une seule fois, à la prochaine ouverture de l’appli, pour{' '}
        <strong className="text-white">{count ? plural(count.people, AUDIENCE_PEOPLE[announcement.audience]) : '—'}</strong> (comptes créés avant l’envoi, sans les comptes bannis ou
        suspendus).
      </p>
      <p>
        Une notification partira vers <strong className="text-white">{formatNumber(count?.with_push ?? 0)}</strong> d’entre {announcement.audience === 'male' ? 'eux' : 'elles'} (
        {plural(count?.devices ?? 0, ['appareil', 'appareils'])}).
        La toucher ouvre le Profil.
      </p>
      {missing.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200" role="note">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          Sans traduction en {langNames(missing)} : le texte français s’affichera.
        </p>
      )}
      <p>Après l’envoi, le texte ne peut plus être modifié.</p>
    </div>
  )
}

function AnnouncementItem({
  announcement: a,
  audienceNow,
  editing,
  onEdit,
  onSend,
  onWithdraw,
}: {
  announcement: AdminAnnouncement
  audienceNow: AnnouncementAudienceCount | undefined
  editing: boolean
  onEdit: () => void
  onSend: () => void
  onWithdraw: () => void
}) {
  const missing = missingAnnouncementLocales(a.body)
  const recipients = a.recipient_count ?? 0
  const percent = recipients > 0 ? Math.round((a.seen_count / recipients) * 100) : 0
  const push = a.push_status

  return (
    <li className={`${CARD} space-y-3 p-4 sm:p-5`} data-testid="announcement-item" data-id={a.id} data-status={a.status}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
        <Badge tone="pink">{AUDIENCE_LABELS[a.audience]}</Badge>
        <span className="text-[11px] text-white/45" data-testid="announcement-dates">
          {a.status === 'draft'
            ? `Créée le ${formatDateTime(a.created_at)}${a.updated_at !== a.created_at ? ` · modifiée le ${formatDateTime(a.updated_at)}` : ''}`
            : `Envoyée le ${formatDateTime(a.sent_at)}${a.sent_by ? ` par ${a.sent_by}` : ''}`}
          {a.status === 'withdrawn' && ` · retirée le ${formatDateTime(a.withdrawn_at)}${a.withdrawn_by ? ` par ${a.withdrawn_by}` : ''}`}
        </span>
      </div>

      <p className="line-clamp-4 whitespace-pre-line break-words text-sm leading-relaxed text-white/85" lang="fr" data-testid="announcement-item-text">
        {a.body.fr}
      </p>

      {missing.length > 0 ? (
        <p className="flex items-start gap-1.5 text-[11px] font-semibold text-amber-300" data-testid="announcement-missing">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Sans traduction en {langNames(missing)} : le texte français s’affichera.
        </p>
      ) : (
        <p className="text-[11px] text-white/45">Traduite dans les {ANNOUNCEMENT_LOCALES.length} langues de l’appli.</p>
      )}

      <details className="group text-xs text-white/60">
        <summary className="cursor-pointer select-none font-bold text-white/55 hover:text-white">Voir les textes de toutes les langues</summary>
        <dl className="mt-2 space-y-2">
          {ANNOUNCEMENT_LOCALES.filter((code) => a.body[code]).map((code) => (
            <div key={code} className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
              <dt className="text-[10px] font-bold uppercase tracking-wide text-white/40">{LOCALES[code].name}</dt>
              <dd lang={code} dir={getDirection(code)} className="mt-0.5 whitespace-pre-line break-words text-white/75">
                {a.body[code]}
              </dd>
            </div>
          ))}
        </dl>
      </details>

      {a.status === 'draft' ? (
        <p className="flex items-start gap-1.5 text-xs text-white/60" data-testid="announcement-reach">
          <Bell aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/40" />
          Recevrait maintenant : {audienceSentence(a.audience, audienceNow)}.
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/65">
          <span className="flex items-center gap-1.5" data-testid="announcement-seen">
            <Eye aria-hidden="true" className="h-3.5 w-3.5 text-white/40" />
            Vue par {formatNumber(a.seen_count)} sur {formatNumber(recipients)} ({percent} %)
          </span>
          <span className="flex items-center gap-1.5" data-testid="announcement-push">
            <Bell aria-hidden="true" className="h-3.5 w-3.5 text-white/40" />
            {plural(a.push_count ?? 0, ['notification', 'notifications'])}
            {push && (
              <>
                {' '}
                · {formatNumber(push.sent)} arrivée{push.sent > 1 ? 's' : ''}
                {push.waiting > 0 && ` · ${formatNumber(push.waiting)} en cours`}
                {push.failed > 0 && ` · ${formatNumber(push.failed)} en échec`}
                {push.expired > 0 && ` · ${formatNumber(push.expired)} annulée${push.expired > 1 ? 's' : ''} ou expirée${push.expired > 1 ? 's' : ''}`}
              </>
            )}
          </span>
        </div>
      )}

      {a.status !== 'withdrawn' && (
        <div className="flex flex-wrap gap-2 pt-1">
          {a.status === 'draft' ? (
            <>
              <button type="button" className={BTN_GHOST} onClick={onEdit} disabled={editing} data-testid="announcement-edit">
                <Pencil className="h-3.5 w-3.5" />
                Modifier
              </button>
              <button type="button" className={BTN_PRIMARY} onClick={onSend} disabled={editing} data-testid="announcement-send">
                <Send className="h-3.5 w-3.5" />
                Envoyer
              </button>
            </>
          ) : (
            <button type="button" className={BTN_DANGER} onClick={onWithdraw} data-testid="announcement-withdraw">
              <Undo2 className="h-3.5 w-3.5" />
              Retirer
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function AnnouncementEditor({
  initial,
  audienceNow,
  onCancel,
  onSaved,
}: {
  initial: Draft
  audienceNow: Record<AnnouncementAudience, AnnouncementAudienceCount> | undefined
  onCancel: () => void
  onSaved: (saved: AdminAnnouncement, created: boolean) => void
}) {
  const { t } = useI18n()
  const supabase = useMemo(() => createClient(), [])
  const [audience, setAudience] = useState<AnnouncementAudience | null>(initial.audience)
  const [texts, setTexts] = useState<Texts>(initial.texts)
  const [previewLang, setPreviewLang] = useState<Locale>('fr')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tooLong = ANNOUNCEMENT_LOCALES.filter((code) => texts[code].trim().length > ANNOUNCEMENT_MAX_LENGTH)
  const canSave = !!audience && texts.fr.trim().length > 0 && tooLong.length === 0 && !isSaving
  const preview = pickAnnouncementText(texts, previewLang)

  const save = async () => {
    if (!audience || !canSave) return
    setIsSaving(true)
    setError(null)
    const body = Object.fromEntries(ANNOUNCEMENT_LOCALES.map((code) => [code, texts[code].trim()]).filter(([, text]) => text)) as AnnouncementBody
    const { data, error: rpcError } = await supabase.rpc('admin_save_announcement', { p_id: initial.id, p_audience: audience, p_body: body })
    setIsSaving(false)
    if (rpcError || !data) {
      setError(adminErrorMessage(rpcError ?? 'Enregistrement impossible.'))
      return
    }
    onSaved(data, initial.id === null)
  }

  return (
    <section className={`${CARD} space-y-5 p-4 sm:p-5`} aria-labelledby="announcement-editor-title" data-testid="announcement-editor">
      <div className="flex items-center gap-2">
        <Megaphone aria-hidden="true" className="h-4 w-4 text-[#FF7AA8]" />
        <h2 id="announcement-editor-title" className="text-base font-extrabold">
          {initial.id ? 'Modifier le brouillon' : 'Nouvelle annonce'}
        </h2>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-[11px] font-bold text-white/60">Qui la reçoit ?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ANNOUNCEMENT_AUDIENCES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={audience === value}
              onClick={() => setAudience(value)}
              className={`min-h-12 rounded-2xl border px-3 py-2 text-start text-sm font-bold cursor-pointer transition-colors ${
                audience === value ? 'border-transparent bg-white text-stone-950' : 'border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.1]'
              }`}
              data-testid={`announcement-audience-${value}`}
            >
              {AUDIENCE_LABELS[value]}
              <span className={`block text-[11px] font-semibold ${audience === value ? 'text-stone-600' : 'text-white/45'}`}>
                {audienceNow ? plural(audienceNow[value].people, AUDIENCE_PEOPLE[value]) : '—'}
              </span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-white/45">Les comptes créés après l’envoi ne la voient pas. Les comptes bannis ou suspendus ne la reçoivent pas.</p>
      </fieldset>

      <div className="space-y-3">
        {ANNOUNCEMENT_LOCALES.map((code) => {
          const length = texts[code].trim().length
          return (
            <label key={code} className="block space-y-1.5">
              <span className="flex items-baseline justify-between gap-2 text-[11px] font-bold text-white/60">
                <span>
                  {LOCALES[code].name}
                  {code === 'fr' ? ' (obligatoire)' : ' (facultatif : sinon le texte français)'}
                </span>
                <span className={`tabular-nums ${length > ANNOUNCEMENT_MAX_LENGTH ? 'text-red-300' : 'text-white/35'}`}>
                  {length} / {ANNOUNCEMENT_MAX_LENGTH}
                </span>
              </span>
              <textarea
                value={texts[code]}
                onChange={(e) => setTexts((current) => ({ ...current, [code]: e.target.value }))}
                onFocus={() => setPreviewLang(code)}
                rows={code === 'fr' ? 5 : 3}
                lang={code}
                dir={getDirection(code)}
                className={`${INPUT} resize-y leading-relaxed`}
                data-testid={`announcement-text-${code}`}
              />
            </label>
          )
        })}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-white/60">Aperçu :</span>
          {ANNOUNCEMENT_LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={previewLang === code}
              onClick={() => setPreviewLang(code)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase cursor-pointer ${
                previewLang === code ? 'border-white/30 bg-white/[0.12] text-white' : 'border-white/10 text-white/55 hover:text-white'
              }`}
              data-testid={`announcement-preview-${code}`}
            >
              {code}
            </button>
          ))}
        </div>
        {preview && preview.locale !== previewLang && (
          <p className="text-[11px] font-semibold text-amber-300">Pas de texte en {LOCALES[previewLang].name} : le texte français s’affichera.</p>
        )}
        <div className="flex justify-center rounded-3xl bg-black/40 p-3 sm:p-5" data-testid="announcement-preview">
          {preview ? (
            <AnnouncementCard
              header={t('announcement.header')}
              signature={t('announcement.signature')}
              okLabel={t('announcement.ok')}
              text={preview.text}
              textLocale={preview.locale}
              textDir={preview.dir}
            />
          ) : (
            <p className="py-8 text-sm text-white/40">Écrivez le texte en français pour voir l’aperçu.</p>
          )}
        </div>
      </div>

      <ErrorBox message={error} />
      {tooLong.length > 0 && <ErrorBox message={`Texte trop long en ${langNames(tooLong)} : ${ANNOUNCEMENT_MAX_LENGTH} caractères au plus.`} />}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={`${BTN_GHOST} min-h-11 px-4 text-sm`} onClick={onCancel} disabled={isSaving} data-testid="announcement-cancel">
          Annuler
        </button>
        <button type="button" className={`${BTN_PRIMARY} min-h-11 px-4 text-sm`} onClick={() => void save()} disabled={!canSave} data-testid="announcement-save">
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          Enregistrer le brouillon
        </button>
      </div>
      <p className="text-end text-[11px] text-white/40">Enregistrer n’envoie rien : l’envoi se fait ensuite avec « Envoyer ».</p>
    </section>
  )
}
