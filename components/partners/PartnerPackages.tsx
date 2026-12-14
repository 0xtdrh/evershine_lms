'use client'

/**
 * Packages batch (S580) — the packages of one partner body, on its page: build a package from the catalog (or a ready
 * template) in one screen with the numbers computed as you type, see OUR cost / profit / sessions (never shown to the
 * body), send 1–3 packages as one offer link, record an acceptance, make a new version or next year's renewal.
 * API /api/partners/[id]/packages. Maths = lib/packages/rules.ts (the server computes again on save).
 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Loader2, Plus, Printer, Send, Trash2 } from 'lucide-react'
import { formatDateL } from '@/lib/i18n/money'
import { Button } from '@/components/ui/button'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import {
  computePackage, DEFAULT_DISCOUNT_RULES, ITEM_KIND_LABELS, lineTotal, PACKAGE_STATE_LABELS, packageEditable, UNIT_LABELS, unitHasPeriods, upgradeDifference,
  type DiscountRules, type Instalment, type PackageChoices, type PackageLine, type PackageState,
} from '@/lib/packages/rules'

interface Pkg {
  id: string; number: string; title: string; version: number; previousId: string | null; status: PackageState; lines: PackageLine[]; choices: PackageChoices
  subtotal: number; discount: number; total: number; floor: number | null; belowFloor: boolean; floorOk: boolean; cost: number | null; profit: number | null; marginPct: number | null; sessions: number
  schedule: Instalment[]; startDate: string | null; endDate: string | null; note: string | null; templateKey: string | null
}
interface Offer { id: string; packageIds: string[]; status: string; validUntil: string | null; viewedAt: string | null; viewCount: number; decidedName: string | null; decidedNote: string | null; chosenId: string | null; createdAt: string }
interface Data { packages: Pkg[]; offers: Offer[]; capacity: { instructors: number; weeklySessionsNow: number } }
interface Item { id: string; kind: PackageLine['kind']; name: string; nameAr: string | null; unit: PackageLine['unit']; price: number }
interface Template { id: string; key: string | null; name: string; nameAr: string | null; hintAr: string | null }
interface Draft { id: string | null; title: string; lines: PackageLine[]; choices: PackageChoices; parts: { pct: string; dueDate: string }[]; startDate: string; endDate: string; note: string; templateKey: string | null }

const egp = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`)
const tone = (s: PackageState) => (s === 'ACCEPTED' ? 'good' : s === 'NEEDS_OK' ? 'bad' : s === 'SENT' ? 'new' : s === 'DRAFT' ? 'wait' : 'off')
const OFFER_AR: Record<string, [string, string]> = { SENT: ['Sent', 'اتبعت'], VIEWED: ['Opened', 'اتفتح'], ACCEPTED: ['Accepted', 'اتوافق عليه'], NOTES: ['Sent notes', 'بعتوا ملاحظات'], DECLINED: ['Declined', 'اترفض'], EXPIRED: ['Expired', 'انتهى'], WITHDRAWN: ['Withdrawn', 'اتسحب'] }
const blank = (): Draft => ({ id: null, title: '', lines: [], choices: { fullYear: false, early: false, extra: 0 }, parts: [], startDate: '', endDate: '', note: '', templateKey: null })

export function PartnerPackages({ partnerId, canEdit, canMoney, canApprove }: { partnerId: string; canEdit: boolean; canMoney: boolean; canApprove: boolean }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const key = ['partner-packages', partnerId]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/partners/${partnerId}/packages`) })
  const catalog = useQuery({ queryKey: ['packages-catalog'], queryFn: () => fetchApi<Item[]>('/api/packages/catalog'), enabled: canEdit })
  const templates = useQuery({ queryKey: ['packages-templates'], queryFn: () => fetchApi<Template[]>('/api/packages/templates'), enabled: canEdit })
  const rules = useQuery({ queryKey: ['packages-rules'], queryFn: () => fetchApi<DiscountRules>('/api/packages/rules') })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [validUntil, setValidUntil] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const post = (body: Record<string, unknown>) => fetchApi<Record<string, unknown> | PackageLine[] | null>(`/api/partners/${partnerId}/packages`, { method: 'POST', body: JSON.stringify(body) })
  const act = useMutation({ mutationFn: post, onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: (e: Error) => notify.error(e.message) })
  const nm = (l: { name: string; nameAr: string | null }) => (locale === 'ar' && l.nameAr ? l.nameAr : l.name)
  const maths = useMemo(() => (draft ? computePackage(draft.lines, rules.data ?? DEFAULT_DISCOUNT_RULES, draft.choices) : null), [draft, rules.data])

  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  if (error || !data) return <p className="text-sm text-rose-600">{(error as Error)?.message}</p>

  const addLines = async (body: Record<string, unknown>, templateKey?: string | null) => {
    try {
      const lines = (await post({ action: 'lines', ...body })) as PackageLine[]
      if (!lines.length) return notify.error(L('Nothing to add — check the catalog', 'مفيش حاجة تتضاف — راجع الكتالوج'))
      setDraft((d) => ({ ...(d ?? blank()), lines: [...(d?.lines ?? []), ...lines], ...(templateKey !== undefined && { templateKey }) }))
    } catch (e) { notify.error((e as Error).message) }
  }
  const setLine = (i: number, patch: Partial<PackageLine>) => setDraft((d) => d && { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const save = () => draft && act.mutate(
    { action: 'save', packageId: draft.id, title: draft.title, lines: draft.lines, choices: draft.choices, schedule: draft.parts.filter((p) => p.pct && p.dueDate).map((p) => ({ pct: Number(p.pct), dueDate: p.dueDate })), startDate: draft.startDate, endDate: draft.endDate, note: draft.note, templateKey: draft.templateKey },
    { onSuccess: (r) => { const s = (r as { status?: string })?.status; notify.success(s === 'NEEDS_OK' ? L('Saved — below the lowest price, waiting for the manager', 'اتحفظت — تحت أقل سعر، مستنية موافقة المدير') : L('Saved', 'اتحفظت')); setDraft(null) } },
  )
  const edit = (p: Pkg) => setDraft({ id: p.id, title: p.title, lines: p.lines, choices: p.choices, parts: p.schedule.map((s) => ({ pct: String(s.pct), dueDate: s.dueDate })), startDate: p.startDate ?? '', endDate: p.endDate ?? '', note: p.note ?? '', templateKey: p.templateKey })
  const send = () => act.mutate({ action: 'offer', packageIds: picked, validUntil }, { onSuccess: (r) => { setLink(`${window.location.origin}${(r as { path: string }).path}`); setPicked([]) } })
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); notify.success(L('Copied', 'اتنسخ')) } catch { /* on screen */ } }
  const live = data.packages.find((p) => p.status === 'ACCEPTED')

  return (
    <div className="space-y-4">
      {!draft && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">{live ? L(`Live package: ${live.title} (${egp(live.total)})`, `الباقة الشغالة: ${live.title} (${egp(live.total)})`) : L('No live package yet.', 'لسه مفيش باقة شغالة.')}</p>
            {canEdit && <Button size="sm" onClick={() => setDraft(blank())}><Plus className="me-1 h-4 w-4" />{L('Build a package', 'ابني باقة')}</Button>}
          </div>

          {data.packages.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('Build the first package from a ready template or from the catalog.', 'ابني أول باقة من قالب جاهز أو من الكتالوج.')}</p> : (
            <ul className="space-y-2">
              {data.packages.map((p) => {
                const sendable = (p.status === 'DRAFT' || p.status === 'SENT') && (!p.belowFloor || p.floorOk)
                const prev = p.previousId ? data.packages.find((x) => x.id === p.previousId) : null
                return (
                  <li key={p.id} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">{canEdit && sendable && <input type="checkbox" className="me-2 align-middle" aria-label={L('Put in the offer', 'حطها في العرض')} checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id].slice(0, 3) : picked.filter((x) => x !== p.id))} />}{p.title} <span className="text-xs font-normal text-slate-500" dir="ltr">{p.number}{p.version > 1 ? ` · v${p.version}` : ''}</span></p>
                        <p className="text-xs text-slate-500">{p.lines.map(nm).join(' · ')}</p>
                      </div>
                      <StatusPill tone={tone(p.status)}>{L(PACKAGE_STATE_LABELS[p.status]?.en ?? p.status, PACKAGE_STATE_LABELS[p.status]?.ar ?? p.status)}</StatusPill>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span>{L('Total', 'الإجمالي')}: <b className="tabular-nums">{egp(p.total)}</b>{p.discount > 0 && <span className="text-xs text-slate-500"> ({L('discount', 'خصم')} {egp(p.discount)})</span>}</span>
                      {canMoney && <span className="text-slate-600">{L('Our profit', 'ربحنا')}: <b className={`tabular-nums ${(p.profit ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{egp(p.profit)}</b>{p.marginPct != null && ` (${p.marginPct}%)`}</span>}
                      {p.sessions > 0 && <span className="text-slate-600">{L(`${p.sessions} session(s)`, arCount(p.sessions, AR_NOUN.session))}</span>}
                      {prev && <span className="text-xs text-slate-500">{L('difference from the old one', 'الفرق عن القديمة')}: {egp(upgradeDifference(prev.total, p.total))}</span>}
                    </div>
                    {p.belowFloor && !p.floorOk && <p className="mt-1 text-xs font-semibold text-rose-700">{L('Below the lowest price of the catalog — the manager must approve before it is sent.', 'تحت أقل سعر في الكتالوج — لازم موافقة المدير قبل ما تتبعت.')}</p>}
                    {canEdit && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {packageEditable(p.status) && <Button size="sm" variant="outline" className="h-8" onClick={() => edit(p)}>{L('Edit', 'عدّل')}</Button>}
                        {p.status === 'NEEDS_OK' && canApprove && <Button size="sm" className="h-8" disabled={act.isPending} onClick={() => act.mutate({ action: 'floorOk', packageId: p.id })}>{L('Approve below the lowest price', 'وافق على السعر الأقل')}</Button>}
                        {(p.status === 'DRAFT' || p.status === 'SENT') && sendable && <Button size="sm" variant="outline" className="h-8" disabled={act.isPending} onClick={async () => { if (await ask(L('Record that the body accepted this package? It will be locked.', 'تسجّل إن الجهة وافقت على الباقة دي؟ هتتقفل.'))) act.mutate({ action: 'accept', packageId: p.id }) }}>{L('They accepted (by phone / paper)', 'وافقوا (تليفون / ورق)')}</Button>}
                        {(p.status === 'ACCEPTED' || p.status === 'ENDED') && <Button size="sm" variant="outline" className="h-8" disabled={act.isPending} onClick={() => act.mutate({ action: 'version', packageId: p.id })}>{L('Change it (new version)', 'عدّلها (إصدار جديد)')}</Button>}
                        {(p.status === 'ACCEPTED' || p.status === 'ENDED') && <Button size="sm" variant="outline" className="h-8" disabled={act.isPending} onClick={async () => { const v = await askText(L('Raise the prices by how many % for next year?', 'تزوّد الأسعار كام % للسنة الجاية؟'), { value: '10' }); if (v != null) act.mutate({ action: 'version', packageId: p.id, raisePct: Number(v) || 0 }) }}>{L('Renew for next year', 'جدّد للسنة الجاية')}</Button>}
                        <a href={`/reports/package/${p.id}`} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Printer className="h-3.5 w-3.5" />{L('Print / PDF', 'اطبع / PDF')}</a>
                        {!['CANCELLED', 'REPLACED', 'ENDED'].includes(p.status) && <Button size="sm" variant="outline" className="h-8 text-rose-700" disabled={act.isPending} onClick={async () => { if (await ask(p.status === 'ACCEPTED' ? L('End this live package?', 'تنهي الباقة الشغالة دي؟') : L('Cancel this package?', 'تلغي الباقة دي؟'))) act.mutate({ action: 'cancel', packageId: p.id }) }}>{p.status === 'ACCEPTED' ? L('End', 'انهيها') : L('Cancel', 'الغيها')}</Button>}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {canEdit && picked.length > 0 && (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
              <p className="w-full text-sm font-semibold text-indigo-900">{L(`Send ${picked.length} package(s) as one offer — the body sees them side by side and picks one`, `ابعت ${picked.length} باقة في عرض واحد — الجهة تشوفهم جنب بعض وتختار`)}</p>
              <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Valid until (optional)', 'صالح لحد (اختياري)')}</span><Input type="date" className="h-9" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></label>
              <Button size="sm" className="h-9" disabled={act.isPending} onClick={send}><Send className="me-1 h-4 w-4" />{L('Make the link', 'اعمل اللينك')}</Button>
            </div>
          )}
          {link && (
            <div className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
              <p className="font-semibold text-emerald-900">{L('Send this link to the body (shown once — a new link replaces it):', 'ابعت اللينك ده للجهة (بيظهر مرة واحدة — لينك جديد بيلغيه):')}</p>
              <p className="break-all text-xs" dir="ltr">{link}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-8" onClick={() => copy(link)}><Copy className="me-1 h-3.5 w-3.5" />{L('Copy', 'انسخ')}</Button>
                <a className="inline-flex h-8 items-center rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(L(`TechNova offer: ${link}`, `عرض TechNova: ${link}`))}`}>{L('WhatsApp', 'واتساب')}</a>
              </div>
            </div>
          )}

          {data.offers.length > 0 && (
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">{L('Offers sent', 'العروض اللي اتبعتت')}</h3>
              <ul className="space-y-1">{data.offers.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
                  <span>{formatDateL(o.createdAt)} · {o.packageIds.map((id) => data.packages.find((p) => p.id === id)?.title ?? '—').join(' / ')}{o.viewCount > 0 && ` · ${L('opened', 'اتفتح')} ${o.viewCount}×`}{o.decidedName && ` · ${o.decidedName}`}</span>
                  <StatusPill tone={o.status === 'ACCEPTED' ? 'good' : o.status === 'NOTES' ? 'wait' : o.status === 'DECLINED' || o.status === 'EXPIRED' ? 'bad' : o.status === 'WITHDRAWN' ? 'off' : 'new'}>{L(OFFER_AR[o.status]?.[0] ?? o.status, OFFER_AR[o.status]?.[1] ?? o.status)}</StatusPill>
                  {o.decidedNote && <span className="w-full text-slate-600">«{o.decidedNote}»</span>}
                </li>
              ))}</ul>
            </div>
          )}
        </>
      )}

      {draft && maths && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Package name', 'اسم الباقة')}</span><Input className="h-10" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('From', 'من')}</span><Input type="date" className="h-10" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('To', 'لحد')}</span><Input type="date" className="h-10" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} /></label>
          </div>

          {!draft.id && draft.lines.length === 0 && (templates.data?.length ?? 0) > 0 && (
            <div><p className="mb-1.5 text-sm font-bold text-slate-900">{L('Start from a ready package', 'ابدأ من باقة جاهزة')}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{templates.data!.map((t) => (
                <button key={t.id} type="button" onClick={() => { void addLines({ templateId: t.id }, t.key); if (!draft.title) setDraft((d) => d && { ...d, title: locale === 'ar' && t.nameAr ? t.nameAr : t.name }) }} className="rounded-xl border border-slate-200 bg-white p-2.5 text-start text-sm hover:border-indigo-400">
                  <b className="block">{locale === 'ar' && t.nameAr ? t.nameAr : t.name}</b><span className="text-xs text-slate-500">{t.hintAr}</span>
                </button>
              ))}</div></div>
          )}

          <div><p className="mb-1.5 text-sm font-bold text-slate-900">{L('Add a piece from the catalog', 'ضيف قطعة من الكتالوج')}</p>
            <div className="flex flex-wrap gap-1.5">{(catalog.data ?? []).map((i) => (
              <button key={i.id} type="button" onClick={() => addLines({ picks: [{ itemId: i.id }] })} className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-400" title={L(ITEM_KIND_LABELS[i.kind].en, ITEM_KIND_LABELS[i.kind].ar)}><Plus className="me-0.5 inline h-3 w-3" />{nm(i)}</button>
            ))}</div></div>

          {draft.lines.length > 0 && (
            <ul className="space-y-2">{draft.lines.map((l, i) => (
              <li key={i} className="rounded-xl border border-slate-200 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{nm(l)} <span className="text-xs font-normal text-slate-500">{L(UNIT_LABELS[l.unit].en, UNIT_LABELS[l.unit].ar)}</span></p>
                  <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="mt-1.5 flex flex-wrap items-end gap-2">
                  <label className="w-24 space-y-0.5 text-[11px] text-slate-600"><span>{L(UNIT_LABELS[l.unit].qtyEn, UNIT_LABELS[l.unit].qtyAr)}</span><Input type="number" min={1} className="h-9" value={l.qty} onChange={(e) => setLine(i, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })} /></label>
                  {unitHasPeriods(l.unit) && <label className="w-24 space-y-0.5 text-[11px] text-slate-600"><span>{L(UNIT_LABELS[l.unit].periodEn ?? '', UNIT_LABELS[l.unit].periodAr ?? '')}</span><Input type="number" min={1} max={60} className="h-9" value={l.periods} onChange={(e) => setLine(i, { periods: Math.max(1, Math.round(Number(e.target.value) || 1)) })} /></label>}
                  <label className="w-28 space-y-0.5 text-[11px] text-slate-600"><span>{L('Price', 'السعر')}</span><Input type="number" min={0} className="h-9" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: Math.max(0, Number(e.target.value) || 0) })} /></label>
                  <p className="pb-2 text-sm font-bold tabular-nums text-slate-900">= {egp(lineTotal(l))}</p>
                  {canMoney && l.minPrice > 0 && l.unitPrice < l.minPrice && <p className="pb-2 text-xs font-semibold text-rose-700">{L(`lowest ${l.minPrice}`, `أقل سعر ${l.minPrice}`)}</p>}
                </div>
              </li>
            ))}</ul>
          )}

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.choices.fullYear} onChange={(e) => setDraft({ ...draft, choices: { ...draft.choices, fullYear: e.target.checked } })} />{L('Full year', 'سنة كاملة')} ({(rules.data ?? DEFAULT_DISCOUNT_RULES).fullYearPct}%)</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.choices.early} onChange={(e) => setDraft({ ...draft, choices: { ...draft.choices, early: e.target.checked } })} />{L('Early signing', 'توقيع مبكر')} ({(rules.data ?? DEFAULT_DISCOUNT_RULES).earlyPct}%)</label>
            <label className="flex items-center gap-1.5">{L('Extra discount', 'خصم إضافي')}<Input type="number" min={0} className="h-8 w-28" value={draft.choices.extra || ''} onChange={(e) => setDraft({ ...draft, choices: { ...draft.choices, extra: Math.max(0, Number(e.target.value) || 0) } })} /></label>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
              <p className="flex justify-between"><span>{L('Before discount', 'قبل الخصم')}</span><b className="tabular-nums">{egp(maths.subtotal)}</b></p>
              {maths.discounts.map((d) => <p key={d.key} className="flex justify-between text-slate-600"><span>{L(d.en, d.ar)}{d.pct != null && ` ${d.pct}%`}</span><span className="tabular-nums">− {egp(d.amount)}</span></p>)}
              <p className="flex justify-between border-t border-slate-200 pt-1 text-base"><b>{L('Total', 'الإجمالي')}</b><b className="tabular-nums">{egp(maths.total)}</b></p>
            </div>
            {canMoney && (
              <div className={`space-y-1 rounded-xl border p-3 text-sm ${maths.belowFloor ? 'border-rose-300 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}>
                <p className="text-xs font-bold text-amber-900">{L('For us only — the body never sees this', 'لينا بس — الجهة مابتشوفش ده')}</p>
                <p className="flex justify-between"><span>{L('Our cost', 'التكلفة علينا')}</span><span className="tabular-nums">{egp(maths.cost)}</span></p>
                <p className="flex justify-between"><span>{L('Profit', 'الربح')}</span><b className={`tabular-nums ${maths.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{egp(maths.profit)}{maths.marginPct != null && ` (${maths.marginPct}%)`}</b></p>
                <p className="flex justify-between"><span>{L('Lowest total allowed', 'أقل إجمالي مسموح')}</span><span className="tabular-nums">{egp(maths.floor)}</span></p>
                <p className="flex justify-between"><span>{L('Sessions our instructors give', 'حصص على مدربينا')}</span><span className="tabular-nums">{maths.sessions}</span></p>
                <p className="text-xs text-slate-600">{L(`Now: ${data.capacity.instructors} instructors give ${data.capacity.weeklySessionsNow} sessions a week.`, `دلوقتي: عدد المدربين ${data.capacity.instructors}، وبيدّوا ${arCount(data.capacity.weeklySessionsNow, AR_NOUN.session)} في الأسبوع.`)}</p>
                {maths.belowFloor && <p className="text-xs font-bold text-rose-700">{L('Below the lowest price: it will wait for the manager.', 'تحت أقل سعر: هتستنى موافقة المدير.')}</p>}
              </div>
            )}
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-bold text-slate-900">{L('Payment schedule', 'جدول الدفعات')} <span className="text-xs font-normal text-slate-500">{L('(must add up to 100%)', '(لازم يبقى 100%)')}</span></p>
            {draft.parts.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <Input type="number" min={1} max={100} aria-label="%" className="h-9 w-20" value={p.pct} onChange={(e) => setDraft({ ...draft, parts: draft.parts.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)) })} /><span>%</span>
                <Input type="date" aria-label={L('Due', 'الاستحقاق')} className="h-9 w-40" value={p.dueDate} onChange={(e) => setDraft({ ...draft, parts: draft.parts.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)) })} />
                <span className="tabular-nums text-slate-600">{egp(Math.round(maths.total * (Number(p.pct) || 0)) / 100)}</span>
                <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setDraft({ ...draft, parts: draft.parts.filter((_, j) => j !== i) })} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-8" onClick={() => setDraft({ ...draft, parts: [...draft.parts, { pct: draft.parts.length ? '' : '100', dueDate: draft.startDate }] })}><Plus className="me-1 h-3.5 w-3.5" />{L('Instalment', 'دفعة')}</Button>
              <Button size="sm" variant="outline" className="h-8" onClick={() => setDraft({ ...draft, parts: [{ pct: '50', dueDate: draft.startDate }, { pct: '50', dueDate: draft.endDate || draft.startDate }] })}>50% + 50%</Button>
            </div>
          </div>

          <label className="block space-y-1 text-xs text-slate-600"><span>{L('Note for us (not shown to the body)', 'ملاحظة لينا (مابتظهرش للجهة)')}</span><Input className="h-9" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></label>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
            <Button size="sm" variant="outline" onClick={() => setDraft(null)}>{L('Cancel', 'إلغاء')}</Button>
            <Button size="sm" disabled={act.isPending || draft.title.trim().length < 2 || !draft.lines.length} onClick={save}>{act.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save the package', 'احفظ الباقة')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
