'use client'

/**
 * Event templates (batch 2, S1223–S1267): the list with completeness + numbers, «help me choose», the editor (pieces on a
 * timeline with age copies, safety, plan B, costs → suggested price, tool bag, preparation) and «make it and announce it».
 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { cairoToday } from '@/lib/dates/cairo'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import type { Advice } from '@/lib/events/best-time'
import { costing, missingOf, type Piece, type TemplateInput } from '@/lib/events/template-rules'
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Copy, LayoutTemplate, Loader2, Plus, Printer, Rocket, Sparkles, Trash2, Wand2 } from 'lucide-react'
import {
  BAND_TEXT, GOAL_TEXT, KIND_ICON, KIND_TEXT, MISSING_TEXT, PIECE_ICON, PIECE_TEXT, PLACE_TEXT, PLANB_TEXT, PREP_ROLE_TEXT, SEASON_TEXT, TEMPLATE_STATUS_TEXT, WHO_TEXT, money,
} from './labels'

interface Stats { events: number; rating: number | null; joinedAfter: number; came: number; bookings: number; income: number }
interface Row {
  partnerOk: boolean; id: string; key: string; kind: string; status: string; version: number; builtIn: boolean; title: { en: string; ar: string }; summary: { en: string | null; ar: string | null }
  goal: string; season: string; ageFrom: number | null; ageTo: number | null; seats: number | null; minutes: number; bands: string[]
  costing: ReturnType<typeof costing>; completeness: number; missing: string[]; stats: Stats; score?: number
}
interface Detail extends Row { input: TemplateInput; lessons: { at: string; text: string }[]; votes: Record<string, number> }

const lab = 'mb-1 block text-xs font-medium text-slate-600'
const sel = 'h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
const box = 'space-y-2 rounded-xl border border-slate-200 p-3'
const ages = (r: { ageFrom: number | null; ageTo: number | null }) => r.ageFrom == null && r.ageTo == null ? L('All ages', 'كل الأعمار') : L(`${r.ageFrom ?? '…'}–${r.ageTo ?? '…'} years`, `${r.ageFrom ?? '…'}–${r.ageTo ?? '…'} سنة`)
const numOrNull = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.floor(Number(s) || 0)))
const pid = () => `p${Math.random().toString(36).slice(2, 8)}`

export function TemplatesTab({ onMade }: { onMade: (eventId: string) => void }) {
  useI18n()
  const { can } = useMyPermissions()
  const [open, setOpen] = useState<string | 'new' | null>(null)
  const [making, setMaking] = useState<Row | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [q, setQ] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['event-templates'], queryFn: () => fetchApi<Row[]>('/api/event-templates') })
  const rows = (data ?? []).filter((r) => !q || r.title.ar.includes(q) || r.title.en.toLowerCase().includes(q.toLowerCase()))
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search templates', 'دوّر في القوالب')} className="h-9 max-w-xs" />
        <Button size="sm" variant="outline" onClick={() => setChoosing(true)}><Wand2 className="me-1 h-4 w-4" /> {L('Help me choose', 'ساعدني أختار')}</Button>
        {can('events', 'create') && <Button size="sm" variant="outline" onClick={() => setOpen('new')}><Plus className="me-1 h-4 w-4" /> {L('New template', 'قالب جديد')}</Button>}
      </div>
      {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
      {!isLoading && !rows.length && <ListEmpty icon={LayoutTemplate} title={L('No templates', 'مفيش قوالب')} hint={L('A template = an event you can make again in one step.', 'القالب = فعالية تقدر تعملها تاني بخطوة واحدة.')} />}
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((r) => <TemplateCard key={r.id} r={r} onOpen={() => setOpen(r.id)} onMake={can('events', 'create') ? () => setMaking(r) : undefined} />)}
      </div>
      {open && <TemplateEditor id={open === 'new' ? null : open} onClose={() => setOpen(null)} onMake={(r) => { setOpen(null); setMaking(r) }} />}
      {making && <MakeDialog t={making} onClose={() => setMaking(null)} onMade={(id) => { setMaking(null); onMade(id) }} />}
      {choosing && <ChooseDialog onClose={() => setChoosing(false)} onPick={(r) => { setChoosing(false); setMaking(r) }} />}
    </section>
  )
}

function TemplateCard({ r, onOpen, onMake }: { r: Row; onOpen: () => void; onMake?: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3">
      <button type="button" onClick={onOpen} className="space-y-1 text-start">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs text-slate-500">{KIND_ICON[r.kind]} {KIND_TEXT()[r.kind]} · {GOAL_TEXT()[r.goal]}{r.season !== 'ANY' ? ` · ${SEASON_TEXT()[r.season]}` : ''}</span>
          <StatusPill status={r.status === 'APPROVED' ? 'ACTIVE' : r.status === 'DRAFT' ? 'PENDING' : 'CANCELLED'}>{TEMPLATE_STATUS_TEXT()[r.status]}</StatusPill>
        </div>
        <b className="block text-slate-900">{L(r.title.en, r.title.ar)}</b>
        <span className="block text-xs text-slate-600">{ages(r)} · {L(`${r.minutes} min`, `${r.minutes} دقيقة`)}{r.seats ? L(` · ${r.seats} seats`, ` · ${r.seats} مكان`) : ''} · {r.costing.price ? money(r.costing.price) : L('Free', 'مجاني')}</span>
        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><span className={`block h-full ${r.completeness === 100 ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${r.completeness}%` }} /></span>
        {!!r.missing.length && <span className="block text-[11px] text-amber-700">{L('Missing: ', 'ناقص: ')}{r.missing.map((m) => MISSING_TEXT()[m]).join('، ')}</span>}
        {r.stats.events > 0 && <span className="block text-[11px] text-slate-500">{L(`Made ${r.stats.events} times · ${r.stats.came} children came · ${r.stats.joinedAfter} joined a group after`, `اتعملت ${r.stats.events} مرة · حضر ${r.stats.came} طفل · ${r.stats.joinedAfter} اشتركوا في مجموعة بعدها`)}{r.stats.rating != null ? ` · ★ ${r.stats.rating}` : ''}</span>}
      </button>
      {onMake && <Button size="sm" onClick={onMake}><Rocket className="me-1 h-4 w-4" /> {L('Make it and announce it', 'اعمل وأعلن')}</Button>}
    </div>
  )
}

function ChooseDialog({ onClose, onPick }: { onClose: () => void; onPick: (r: Row) => void }) {
  const [goal, setGoal] = useState('NEW_STUDENTS')
  const [age, setAge] = useState('')
  const [budget, setBudget] = useState('')
  const qs = new URLSearchParams({ goal, ...(age ? { age } : {}), ...(budget ? { budget } : {}) })
  const { data, isFetching } = useQuery({ queryKey: ['event-templates-choose', qs.toString()], queryFn: () => fetchApi<Row[]>(`/api/event-templates/choose?${qs}`) })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{L('Help me choose', 'ساعدني أختار')}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          <div><span className={lab}>{L('Your goal', 'هدفك')}</span><select className={sel} value={goal} onChange={(e) => setGoal(e.target.value)}>{Object.entries(GOAL_TEXT()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><span className={lab}>{L('Child age', 'سن الطفل')}</span><Input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} /></div>
          <div><span className={lab}>{L('Cost per child up to', 'تكلفة الطفل لحد')}</span><Input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ''))} /></div>
        </div>
        {isFetching && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        <div className="space-y-2">
          {(data ?? []).map((r, i) => (
            <button key={r.id} type="button" onClick={() => onPick(r)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 p-2 text-start hover:border-indigo-300">
              <span><b className="text-sm text-slate-900">{i === 0 ? '⭐ ' : ''}{L(r.title.en, r.title.ar)}</b><span className="block text-xs text-slate-500">{ages(r)} · {L('cost/child', 'تكلفة الطفل')} {money(r.costing.costPerChild)}{r.stats.rating != null ? ` · ★ ${r.stats.rating}` : ''}</span></span>
              <Rocket className="h-4 w-4 shrink-0 text-indigo-600" />
            </button>
          ))}
          {!isFetching && !(data ?? []).length && <p className="text-sm text-slate-500">{L('No template fits; try another age.', 'مفيش قالب مناسب؛ جرّب سن تاني.')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── the editor ────────────────────────────────────────────────────────────────────────────────────────────────────

const emptyTemplate = (): TemplateInput => ({
  kind: 'WORKSHOP', titleEn: '', titleAr: '', summaryEn: '', summaryAr: '', goal: 'NEW_STUDENTS', season: 'ANY', ageFrom: 6, ageTo: 12, seats: 15, price: null,
  pieces: [], planB: [], safety: [], costs: { perChild: [], fixed: [], marginPct: 40 }, kit: [], prep: [], certificate: false, stamp: true, days: 1, dayGoals: [],
})

function TemplateEditor({ id, onClose, onMake }: { id: string | null; onClose: () => void; onMake: (r: Row) => void }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const { data, isLoading } = useQuery({ queryKey: ['event-template', id], queryFn: () => fetchApi<Detail>(`/api/event-templates/${id}`), enabled: !!id })
  const [v, setV] = useState<TemplateInput | null>(null)
  const cur = v ?? (id ? data?.input ?? null : emptyTemplate())
  const set = (p: Partial<TemplateInput>) => setV({ ...(cur as TemplateInput), ...p })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['event-templates'] }); qc.invalidateQueries({ queryKey: ['event-template', id] }) }
  const save = useMutation({
    mutationFn: () => fetchApi<{ id: string }>(id ? `/api/event-templates/${id}` : '/api/event-templates', { method: id ? 'PUT' : 'POST', body: JSON.stringify(cur) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setV(null); refresh(); if (!id) onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const act = useMutation({
    mutationFn: (a: { url: string; body?: unknown }) => fetchApi<{ id?: string }>(a.url, { method: 'POST', body: JSON.stringify(a.body ?? {}) }),
    onSuccess: () => { notify.success(L('Done', 'تمام')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const c = useMemo(() => (cur ? costing(cur.costs, cur.seats, cur.price) : null), [cur])
  if (!cur || !c) return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>{isLoading && <Loader2 className="h-5 w-5 animate-spin" />}</DialogContent></Dialog>
  const missing = missingOf(cur)
  const editable = can('events', id ? 'update' : 'create')
  const total = cur.pieces.reduce((s, p) => s + (p.band === 'ALL' ? p.minutes : 0), 0)
  const movePiece = (i: number, d: -1 | 1) => { const p = [...cur.pieces]; const j = i + d; if (j < 0 || j >= p.length) return; [p[i], p[j]] = [p[j], p[i]]; set({ pieces: p }) }
  const piece = (i: number, p: Partial<Piece>) => set({ pieces: cur.pieces.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] sm:max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{id ? L(cur.titleEn, cur.titleAr) : L('New template', 'قالب جديد')}{data ? <span className="ms-2 text-xs font-normal text-slate-500">v{data.version} · {TEMPLATE_STATUS_TEXT()[data.status]}</span> : null}</DialogTitle></DialogHeader>

        {!!missing.length && <p className="flex items-center gap-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800"><AlertTriangle className="h-4 w-4" /> {L('Missing: ', 'ناقص: ')}{missing.map((m) => MISSING_TEXT()[m]).join('، ')}</p>}

        <div className={box}>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><span className={lab}>{L('Title (Arabic)', 'الاسم (عربي)')}</span><Input dir="rtl" value={cur.titleAr} onChange={(e) => set({ titleAr: e.target.value })} /></div>
            <div><span className={lab}>{L('Title (English)', 'الاسم (إنجليزي)')}</span><Input dir="ltr" value={cur.titleEn} onChange={(e) => set({ titleEn: e.target.value })} /></div>
            <div><span className={lab}>{L('About (Arabic)', 'عنها (عربي)')}</span><Textarea dir="rtl" rows={2} value={cur.summaryAr ?? ''} onChange={(e) => set({ summaryAr: e.target.value })} /></div>
            <div><span className={lab}>{L('About (English)', 'عنها (إنجليزي)')}</span><Textarea dir="ltr" rows={2} value={cur.summaryEn ?? ''} onChange={(e) => set({ summaryEn: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <div className="col-span-2 sm:col-span-1"><span className={lab}>{L('Kind', 'النوع')}</span><select className={sel} value={cur.kind} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(KIND_TEXT()).map(([k, t]) => <option key={k} value={k}>{KIND_ICON[k]} {t}</option>)}</select></div>
            <div><span className={lab}>{L('Goal', 'الهدف')}</span><select className={sel} value={cur.goal} onChange={(e) => set({ goal: e.target.value as TemplateInput['goal'] })}>{Object.entries(GOAL_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div><span className={lab}>{L('Season', 'الموسم')}</span><select className={sel} value={cur.season} onChange={(e) => set({ season: e.target.value as TemplateInput['season'] })}>{Object.entries(SEASON_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div><span className={lab}>{L('Age from', 'السن من')}</span><Input inputMode="numeric" value={cur.ageFrom ?? ''} onChange={(e) => set({ ageFrom: numOrNull(e.target.value) })} /></div>
            <div><span className={lab}>{L('Age to', 'السن لحد')}</span><Input inputMode="numeric" value={cur.ageTo ?? ''} onChange={(e) => set({ ageTo: numOrNull(e.target.value) })} /></div>
            <div><span className={lab}>{L('Seats', 'الأماكن')}</span><Input inputMode="numeric" value={cur.seats ?? ''} onChange={(e) => set({ seats: numOrNull(e.target.value) })} /></div>
            <div><span className={lab}>{L('Days in a row', 'كام يوم ورا بعض')}</span><Input inputMode="numeric" value={cur.days ?? 1} onChange={(e) => set({ days: Math.min(30, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) })} /></div>
          </div>
          {(cur.days ?? 1) > 1 && (
            <div className="space-y-1">
              <span className={lab}>{L('The goal of each day (optional; a camp\'s last day is the families\' show)', 'هدف كل يوم (اختياري؛ آخر يوم في المعسكر بيبقى عرض للأهالي)')}</span>
              {Array.from({ length: cur.days ?? 1 }, (_, i) => (
                <Input key={i} aria-label={L(`Day ${i + 1}`, `اليوم ${i + 1}`)} placeholder={L(`Day ${i + 1}`, `اليوم ${i + 1}`)} value={cur.dayGoals?.[i]?.ar ?? ''} maxLength={300}
                  onChange={(e) => { const g = [...(cur.dayGoals ?? [])]; while (g.length <= i) g.push({ en: '', ar: '' }); g[i] = { en: g[i].en, ar: e.target.value }; set({ dayGoals: g.slice(0, cur.days ?? 1) }) }} />
              ))}
            </div>
          )}
        </div>

        <div className={box}>
          <div className="flex items-center justify-between"><b className="text-sm">{L('Pieces of the day', 'فقرات اليوم')}</b><span className="text-xs text-slate-500">{L(`${total} min for all ages`, `${total} دقيقة لكل الأعمار`)}</span></div>
          {cur.pieces.map((p, i) => (
            <div key={p.id} className="grid grid-cols-12 items-end gap-1.5 rounded-lg bg-slate-50 p-2">
              <div className="col-span-6 sm:col-span-3"><span className={lab}>{L('Piece', 'الفقرة')}</span><select className={sel} value={p.kind} onChange={(e) => piece(i, { kind: e.target.value as Piece['kind'] })}>{Object.entries(PIECE_TEXT()).map(([k, t]) => <option key={k} value={k}>{PIECE_ICON[k]} {t}</option>)}</select></div>
              <div className="col-span-6 sm:col-span-3"><span className={lab}>{L('Name (Arabic)', 'الاسم (عربي)')}</span><Input dir="rtl" value={p.title.ar} onChange={(e) => piece(i, { title: { ...p.title, ar: e.target.value } })} /></div>
              <div className="col-span-3 sm:col-span-2"><span className={lab}>{L('Min', 'دقيقة')}</span><Input inputMode="numeric" value={p.minutes} onChange={(e) => piece(i, { minutes: Math.max(1, Number(e.target.value) || 1) })} /></div>
              <div className="col-span-4 sm:col-span-2"><span className={lab}>{L('Ages', 'السن')}</span><select className={sel} value={p.band} onChange={(e) => piece(i, { band: e.target.value as Piece['band'] })}>{Object.entries(BAND_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
              <div className="col-span-5 sm:col-span-2 flex gap-0.5">
                <Button type="button" size="icon" variant="ghost" aria-label={L('Up', 'لفوق')} onClick={() => movePiece(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
                <Button type="button" size="icon" variant="ghost" aria-label={L('Down', 'لتحت')} onClick={() => movePiece(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
                <Button type="button" size="icon" variant="ghost" aria-label={L('Remove', 'شيل')} onClick={() => set({ pieces: cur.pieces.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <div className="col-span-12 sm:col-span-6"><Input dir="ltr" className="h-8 text-xs" value={p.title.en} placeholder={L('Name (English)', 'الاسم (إنجليزي)')} onChange={(e) => piece(i, { title: { ...p.title, en: e.target.value } })} /></div>
              <div className="col-span-12 sm:col-span-6"><select className={sel} value={p.who} onChange={(e) => piece(i, { who: e.target.value as Piece['who'] })}>{Object.entries(WHO_TEXT()).map(([k, t]) => <option key={k} value={k}>{L('Runs it: ', 'بيمسكها: ')}{t}</option>)}</select></div>
              {data?.votes?.[p.id] ? <p className="col-span-12 text-[11px] text-indigo-700">{L(`${data.votes[p.id]} children liked it most`, `${data.votes[p.id]} طفل قالوا دي أكتر فقرة حبوها`)}</p> : null}
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => set({ pieces: [...cur.pieces, { id: pid(), kind: 'ACTIVITY', title: { en: '', ar: '' }, minutes: 15, band: 'ALL', who: 'INSTRUCTOR', note: null }] })}><Plus className="me-1 h-4 w-4" /> {L('Add a piece', 'ضيف فقرة')}</Button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <ListOf title={L('Safety list (ticked before the door opens)', 'قائمة الأمان (بتتعلّم قبل ما الباب يفتح)')} rows={cur.safety} add={() => set({ safety: [...cur.safety, { en: '', ar: '' }] })} remove={(i) => set({ safety: cur.safety.filter((_, j) => j !== i) })}
            render={(s, i) => <Input dir="rtl" value={s.ar} onChange={(e) => set({ safety: cur.safety.map((x, j) => (j === i ? { ...x, ar: e.target.value, en: x.en || e.target.value } : x)) })} />} />
          <ListOf title={L('Plan B', 'الخطة البديلة')} rows={cur.planB} add={() => set({ planB: [...cur.planB, { case: 'INTERNET', action: { en: '', ar: '' } }] })} remove={(i) => set({ planB: cur.planB.filter((_, j) => j !== i) })}
            render={(b, i) => <div className="grid grid-cols-5 gap-1"><select className={`${sel} col-span-2`} value={b.case} onChange={(e) => set({ planB: cur.planB.map((x, j) => (j === i ? { ...x, case: e.target.value as typeof b.case } : x)) })}>{Object.entries(PLANB_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><Input className="col-span-3" dir="rtl" value={b.action.ar} onChange={(e) => set({ planB: cur.planB.map((x, j) => (j === i ? { ...x, action: { ar: e.target.value, en: x.action.en || e.target.value } } : x)) })} /></div>} />
        </div>

        <div className={box}>
          <b className="text-sm">{L('Costs and price', 'التكاليف والسعر')}</b>
          <div className="grid gap-2 sm:grid-cols-2">
            <Costs title={L('Per child', 'لكل طفل')} rows={cur.costs.perChild} onChange={(perChild) => set({ costs: { ...cur.costs, perChild } })} />
            <Costs title={L('Fixed (whole event)', 'ثابتة (للفعالية كلها)')} rows={cur.costs.fixed} onChange={(fixed) => set({ costs: { ...cur.costs, fixed } })} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><span className={lab}>{L('Profit %', 'هامش الربح %')}</span><Input inputMode="numeric" value={cur.costs.marginPct} onChange={(e) => set({ costs: { ...cur.costs, marginPct: Math.max(0, Number(e.target.value) || 0) } })} /></div>
            <div><span className={lab}>{L('Price (empty = suggested)', 'السعر (فاضي = المقترح)')}</span><Input inputMode="numeric" value={cur.price ?? ''} placeholder={String(c.suggested)} onChange={(e) => set({ price: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })} /></div>
          </div>
          <p className="text-xs text-slate-700">{L(`Cost of a child ${money(c.costPerChild)} · suggested ${money(c.suggested)} · price ${money(c.price)}`, `تكلفة الطفل ${money(c.costPerChild)} · المقترح ${money(c.suggested)} · السعر ${money(c.price)}`)}{c.breakEven != null ? L(` · no loss from ${c.breakEven} children`, ` · مفيش خسارة من ${c.breakEven} طفل`) : c.price > 0 ? L(' · the price is under the child\'s cost', ' · السعر أقل من تكلفة الطفل') : ''}{cur.seats ? L(` · profit when full ${money(c.profitAtSeats)}`, ` · الربح لو كملت ${money(c.profitAtSeats)}`) : ''}</p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <ListOf title={L('Tool bag', 'شنطة الأدوات')} rows={cur.kit} add={() => set({ kit: [...cur.kit, { name: '', qty: 1, perChild: false }] })} remove={(i) => set({ kit: cur.kit.filter((_, j) => j !== i) })}
            render={(k, i) => <div className="grid grid-cols-6 gap-1"><Input className="col-span-3" value={k.name} onChange={(e) => set({ kit: cur.kit.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /><Input className="col-span-1" inputMode="numeric" value={k.qty} onChange={(e) => set({ kit: cur.kit.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)) })} /><label className="col-span-2 flex items-center gap-1 text-xs"><input type="checkbox" checked={k.perChild} onChange={(e) => set({ kit: cur.kit.map((x, j) => (j === i ? { ...x, perChild: e.target.checked } : x)) })} /> {L('per child', 'لكل طفل')}</label></div>} />
          <ListOf title={L('Preparation (tasks made with the event)', 'التجهيز (مهام بتتعمل مع الفعالية)')} rows={cur.prep} add={() => set({ prep: [...cur.prep, { title: { en: '', ar: '' }, daysBefore: 3, role: 'MANAGER' }] })} remove={(i) => set({ prep: cur.prep.filter((_, j) => j !== i) })}
            render={(p, i) => <div className="grid grid-cols-6 gap-1"><Input className="col-span-3" dir="rtl" value={p.title.ar} onChange={(e) => set({ prep: cur.prep.map((x, j) => (j === i ? { ...x, title: { ar: e.target.value, en: x.title.en || e.target.value } } : x)) })} /><Input className="col-span-1" inputMode="numeric" aria-label={L('Days before', 'قبلها بكام يوم')} value={p.daysBefore} onChange={(e) => set({ prep: cur.prep.map((x, j) => (j === i ? { ...x, daysBefore: Math.max(0, Number(e.target.value) || 0) } : x)) })} /><select className={`${sel} col-span-2`} value={p.role} onChange={(e) => set({ prep: cur.prep.map((x, j) => (j === i ? { ...x, role: e.target.value as typeof p.role } : x)) })}>{Object.entries(PREP_ROLE_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>} />
        </div>

        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="checkbox" checked={cur.stamp} onChange={(e) => set({ stamp: e.target.checked })} /> {L('Passport stamp', 'ختم الباسبور')}</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={cur.certificate} onChange={(e) => set({ certificate: e.target.checked })} /> {L('Participation certificate', 'شهادة مشاركة')}</label>
          {id && data && can('events', 'approve') && <label className="flex items-center gap-1"><input type="checkbox" checked={data.partnerOk} disabled={act.isPending} onChange={(e) => act.mutate({ url: `/api/event-templates/${id}/partners`, body: { on: e.target.checked } })} /> 🤝 {L('Partners may ask for it (once approved)', 'الشركا يقدروا يطلبوه (بعد اعتماده)')}</label>}
        </div>

        {!!data?.lessons?.length && (
          <div className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900"><b>{L('What we learned before', 'اتعلّمنا إيه قبل كده')}</b>{data.lessons.map((l, i) => <p key={i} className="mt-1">• {l.text}</p>)}</div>
        )}

        <div className="sticky -bottom-4 z-10 -mx-4 flex flex-wrap gap-2 border-t border-slate-100 bg-white px-4 py-3">
          {editable && <Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>}
          {id && data && !v && can('events', 'create') && <Button variant="outline" onClick={() => onMake(data)}><Rocket className="me-1 h-4 w-4" /> {L('Make it and announce it', 'اعمل وأعلن')}</Button>}
          {id && <a href={`/reports/event-template/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Printer className="me-1 h-4 w-4" /> {L('Event guide (PDF)', 'دليل الفعالية (PDF)')}</a>}
          {id && can('events', 'create') && <Button variant="outline" onClick={() => act.mutate({ url: `/api/event-templates/${id}/copy` })}><Copy className="me-1 h-4 w-4" /> {L('Copy', 'نسخة')}</Button>}
          {id && data?.status !== 'APPROVED' && can('events', 'approve') && <Button variant="outline" onClick={() => act.mutate({ url: `/api/event-templates/${id}/status`, body: { status: 'APPROVED' } })}><CheckCircle2 className="me-1 h-4 w-4" /> {L('Approve', 'اعتمد')}</Button>}
          {id && data?.status !== 'ARCHIVED' && can('events', 'update') && <Button variant="ghost" onClick={async () => { if (await ask(L('Archive this template?', 'تأرشف القالب ده؟'))) act.mutate({ url: `/api/event-templates/${id}/status`, body: { status: 'ARCHIVED' } }) }}>{L('Archive', 'أرشف')}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ListOf<T>({ title, rows, add, remove, render }: { title: string; rows: T[]; add: () => void; remove: (i: number) => void; render: (r: T, i: number) => React.ReactNode }) {
  return (
    <div className={box}>
      <b className="text-sm">{title}</b>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1"><div className="min-w-0 flex-1">{render(r, i)}</div><Button type="button" size="icon" variant="ghost" aria-label={L('Remove', 'شيل')} onClick={() => remove(i)}><Trash2 className="h-4 w-4" /></Button></div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={add}><Plus className="me-1 h-4 w-4" /> {L('Add', 'ضيف')}</Button>
    </div>
  )
}

function Costs({ title, rows, onChange }: { title: string; rows: { name?: string; amount?: number }[]; onChange: (r: { name: string; amount: number }[]) => void }) {
  const full = rows.map((r) => ({ name: r.name ?? '', amount: r.amount ?? 0 }))
  return (
    <ListOf title={title} rows={rows} add={() => onChange([...full, { name: '', amount: 0 }])} remove={(i) => onChange(full.filter((_, j) => j !== i))}
      render={(r, i) => <div className="grid grid-cols-3 gap-1"><Input className="col-span-2" value={r.name} onChange={(e) => onChange(full.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /><Input inputMode="decimal" value={r.amount} onChange={(e) => onChange(full.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)))} /></div>} />
  )
}

// ─── «make it and announce it» ─────────────────────────────────────────────────────────────────────────────────────

interface Preview {
  blockers: string[]; warnings: string[]; advice?: (Advice & { scope: 'PLACE' | 'ALL' }) | null
  event: { title: { en: string; ar: string }; date: string; start: string; end: string; days: { date: string; isShow: boolean }[]; seats: number | null; price: number; certificate: boolean; stamp: boolean }
  costing: ReturnType<typeof costing>; pieces: number; safety: number; kit: { name: string; qty: number; perChild: boolean }[]
  prep: { title: { en: string; ar: string }; due: string; late: boolean; assignee: string }[]; posts: boolean; publish: boolean; invite: boolean
}

function MakeDialog({ t, onClose, onMade }: { t: Row; onClose: () => void; onMade: (id: string) => void }) {
  const { data: opt } = useQuery({ queryKey: ['event-options'], queryFn: () => fetchApi<{ campuses: { id: string; name: string; kind: string }[]; people: { id: string; name: string; role: string }[] }>('/api/events/options') })
  const [f, setF] = useState({ date: '', start: '17:00', placeKind: 'BRANCH', campusId: '', address: '', seats: t.seats ? String(t.seats) : '', price: String(t.costing.price), managerUserId: '', publish: true, invite: true })
  const [preview, setPreview] = useState<Preview | null>(null)
  const body = () => ({ ...f, campusId: placeId || null, seats: f.seats ? Number(f.seats) : null, price: Number(f.price) || 0, managerUserId: f.managerUserId || null })
  const look = useMutation({ mutationFn: () => fetchApi<Preview>(`/api/event-templates/${t.id}/make`, { method: 'POST', body: JSON.stringify({ ...body(), preview: true }) }), onSuccess: setPreview, onError: (e: Error) => notify.error(e.message) })
  const make = useMutation({
    mutationFn: () => fetchApi<{ id: string; tasks: number; invited: number }>(`/api/event-templates/${t.id}/make`, { method: 'POST', body: JSON.stringify(body()) }),
    onSuccess: (r) => { notify.success(L(`Made: ${r.tasks} preparation tasks${r.invited ? `, ${r.invited} families told` : ''}`, `اتعملت: ${r.tasks} مهام تجهيز${r.invited ? `، واتبلّغت عيلات ${r.invited} طفل` : ''}`)); onMade(r.id) },
    onError: (e: Error) => notify.error(e.message),
  })
  const upd = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPreview(null) }
  const ac = (opt?.campuses ?? []).filter((c) => (f.placeKind === 'PARTNER' ? c.kind === 'PARTNER' : c.kind !== 'PARTNER'))
  // 20/12: only one place to choose from → it is chosen already
  const placeId = f.campusId || (ac.length === 1 && (f.placeKind === 'BRANCH' || f.placeKind === 'PARTNER') ? ac[0].id : '')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] sm:max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle><Sparkles className="me-1 inline h-4 w-4 text-indigo-600" />{L('Make it and announce it', 'اعمل وأعلن')}: {L(t.title.en, t.title.ar)}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <div><span className={lab}>{L('Day', 'اليوم')}</span><DateInput value={f.date} min={cairoToday()} onChange={(e) => upd({ date: e.target.value })} /></div>
          <div><span className={lab}>{L('Starts at', 'بتبدأ الساعة')}</span><Input type="time" value={f.start} onChange={(e) => upd({ start: e.target.value })} /></div>
          <div><span className={lab}>{L('Place', 'المكان')}</span><select className={sel} value={f.placeKind} onChange={(e) => upd({ placeKind: e.target.value, campusId: '' })}>{Object.entries(PLACE_TEXT()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          {(f.placeKind === 'BRANCH' || f.placeKind === 'PARTNER') && <div><span className={lab}>{L('Which one', 'أنهي واحد')}</span><select className={sel} value={placeId} onChange={(e) => upd({ campusId: e.target.value })}><option value="">—</option>{ac.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
          {f.placeKind === 'OUTSIDE' && <div><span className={lab}>{L('Address', 'العنوان')}</span><Input value={f.address} onChange={(e) => upd({ address: e.target.value })} /></div>}
          <div><span className={lab}>{L('Seats', 'الأماكن')}</span><Input inputMode="numeric" value={f.seats} onChange={(e) => upd({ seats: e.target.value.replace(/\D/g, '') })} /></div>
          <div><span className={lab}>{L('Price per child', 'سعر الطفل')}</span><Input inputMode="numeric" value={f.price} onChange={(e) => upd({ price: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div className="col-span-2"><span className={lab}>{L('Person in charge', 'المسؤول')}</span><select className={sel} value={f.managerUserId} onChange={(e) => upd({ managerUserId: e.target.value })}><option value="">{L('Me', 'أنا')}</option>{(opt?.people ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="checkbox" checked={f.publish} onChange={(e) => upd({ publish: e.target.checked, invite: e.target.checked && f.invite })} /> {L('Publish it (booking opens)', 'انشرها (الحجز يفتح)')}</label>
          <label className="flex items-center gap-1"><input type="checkbox" disabled={!f.publish} checked={f.invite} onChange={(e) => upd({ invite: e.target.checked })} /> {L('Tell the families whose children fit', 'بلّغ العيلات اللي أولادهم مناسبين')}</label>
        </div>

        {preview && (
          <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-sm">
            <b>{L('This is what will be made', 'ده اللي هيتعمل')}</b>
            {preview.blockers.map((b, i) => <p key={i} className="flex items-center gap-1 text-rose-700"><AlertTriangle className="h-4 w-4 shrink-0" /> {localizeMessage(b, browserLang())}</p>)}
            {!preview.blockers.length && <>
              <p>✓ {L(`The event on ${preview.event.date}, ${preview.event.start}–${preview.event.end}`, `الفعالية يوم ${preview.event.date}، ${preview.event.start}–${preview.event.end}`)}{preview.event.seats ? L(`, ${preview.event.seats} seats`, `، ${preview.event.seats} مكان`) : ''} · {preview.event.price ? money(preview.event.price) : L('free', 'مجانية')}</p>
              {preview.event.days.length > 1 && <p>✓ {L(`${preview.event.days.length} days: ${preview.event.days.map((d) => d.date.slice(5)).join(', ')}`, `${preview.event.days.length} أيام: ${preview.event.days.map((d) => d.date.slice(5).split('-').reverse().join('/')).join('، ')}`)}{preview.event.days.some((d) => d.isShow) ? L(' (the last is the show)', ' (آخر يوم العرض)') : ''}</p>}
              <p>✓ {L(`The run sheet: ${preview.pieces} pieces`, `جدول اليوم: ${preview.pieces} فقرة`)}{preview.safety ? L(` · safety list of ${preview.safety} (ticked before the door)`, ` · قائمة أمان ${preview.safety} سطر (قبل ما الباب يفتح)`) : ''}</p>
              {preview.costing.breakEven != null && <p>✓ {L(`No loss from ${preview.costing.breakEven} children`, `مفيش خسارة من ${preview.costing.breakEven} طفل`)}</p>}
              {preview.prep.map((p, i) => <p key={i}>✓ {L('Task', 'مهمة')}: {L(p.title.en, p.title.ar)} → {p.assignee} · {p.due}</p>)}
              {preview.posts && <p>✓ {L('The announcing tasks (with the design and the text ready) are made when it is published', 'مهام الإعلان (بالتصميم والكلام جاهزين) بتتعمل أول ما تتنشر')}</p>}
              {preview.publish && <p>✓ {L('Published, booking link open', 'تتنشر ولينك الحجز يفتح')}{preview.invite ? L(' + the families are told', ' + العيلات تتبلّغ') : ''}</p>}
              {!!preview.kit.length && <p className="text-xs text-slate-600">{L('Tool bag: ', 'الشنطة: ')}{preview.kit.map((k) => `${k.name} ×${k.perChild ? `${k.qty}/${L('child', 'طفل')}` : k.qty}`).join('، ')}</p>}
              {preview.advice && <AdviceLine a={preview.advice} />}
              {preview.warnings.map((w, i) => <p key={i} className="flex items-center gap-1 text-amber-700"><AlertTriangle className="h-4 w-4 shrink-0" /> {localizeMessage(w, browserLang())}</p>)}
            </>}
          </div>
        )}

        <div className="flex gap-2">
          <Button variant="outline" disabled={look.isPending} onClick={() => look.mutate()}>{L('Show what will be made', 'وريني هيتعمل إيه')}</Button>
          <Button disabled={!preview || !!preview.blockers.length || make.isPending} onClick={() => make.mutate()}><Rocket className="me-1 h-4 w-4" /> {L('Make it', 'اعملها')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** S1407: one line from our own past events of this kind (3 finished or more). */
const BAND = { MORNING: ['morning', 'الصبح'], AFTERNOON: ['afternoon', 'بعد الضهر'], EVENING: ['evening', 'بالليل'] } as const
function AdviceLine({ a }: { a: Advice & { scope: 'PLACE' | 'ALL' } }) {
  const pct = (n: number) => `${Math.round(n * 100)}%`
  const bits = [
    a.day && L(`${dayName(a.day.weekday)} filled best (${pct(a.day.fill)})`, `يوم ${dayName(a.day.weekday)} اتملى أكتر (${pct(a.day.fill)})`),
    a.band && L(`the ${BAND[a.band.key][0]} (${pct(a.band.fill)})`, `${BAND[a.band.key][1]} (${pct(a.band.fill)})`),
    a.price && L(`${a.price.amount} EGP still filled ${pct(a.price.fill)}`, `سعر ${a.price.amount} ج اتملى ${pct(a.price.fill)}`),
  ].filter(Boolean)
  return (
    <p className="flex items-start gap-1 rounded-lg bg-indigo-50 p-2 text-xs text-indigo-900"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {L(`From our last ${a.events} events of this kind${a.scope === 'ALL' ? ' (all places)' : ' here'}: about ${a.avgChildren} children; `, `من آخر ${a.events} فعالية من النوع ده${a.scope === 'ALL' ? ' (كل الأماكن)' : ' هنا'}: حوالي ${a.avgChildren} طفل؛ `)}{bits.join(' · ') || L('no clear best day yet', 'لسه مفيش يوم أحسن واضح')}
    </p>
  )
}
