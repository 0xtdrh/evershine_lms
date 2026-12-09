'use client'

/**
 * 6-3 «المهم دلوقتي» (owner 1/12): any message — a strip on the website / dashboard, a «needed from you» card, a popup —
 * to whom (role × branch / track / level / group / age), from when to when, how it goes away, a button or a form; the
 * numbers (seen, clicked, closed, answered / not yet) and «remind them». RBAC spotlight.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import { Countdown, TONE } from '@/components/spotlight/SpotlightView'
import { checkSpotlight, HIDE_MODES, PLACEMENTS, ROLES, TONES, type Audience, type HideMode, type Placement } from '@/lib/spotlight/rules'

type Row = {
  id: string; titleEn: string; titleAr: string; textEn: string; textAr: string; emoji: string | null; imageUrl: string | null; buttonEn: string | null; buttonAr: string | null
  buttonHref: string | null; formId: string | null; countdownTo: string | null; tone: string; placements: Placement[]; audience: Audience; startsAt: string | null; endsAt: string | null
  priority: number; hideMode: HideMode; maxViews: number | null; isActive: boolean
}
type Opt = { id: string; name: string; nameEn?: string }
type Options = { campuses: Opt[]; tracks: Opt[]; levels: Opt[]; groups: Opt[]; forms: Opt[] }
const EMPTY: Row = { id: '', titleEn: '', titleAr: '', textEn: '', textAr: '', emoji: '📣', imageUrl: null, buttonEn: null, buttonAr: null, buttonHref: null, formId: null, countdownTo: null, tone: 'INDIGO', placements: ['CARD'], audience: { roles: ['PARENT'] }, startsAt: null, endsAt: null, priority: 0, hideMode: 'CLICK', maxViews: null, isActive: true }
const PL: Record<Placement, [string, string]> = { SITE_BAR: ['Website strip', 'شريط في الموقع'], DASH_BAR: ['Dashboard strip', 'شريط في الداشبورد'], CARD: ['«Needed from you» card', 'كارت «مطلوب منك»'], POPUP: ['Popup', 'نافذة بتظهر'] }
const RL: Record<string, [string, string]> = { PUBLIC: ['Anyone (visitors)', 'أي حد (زوار)'], PARENT: ['Parents', 'الأهالي'], STUDENT: ['Students', 'الطلاب'], TEACHER: ['Instructors', 'المدربين'], STAFF: ['Staff', 'الموظفين'] }
const HM: Record<HideMode, [string, string]> = { CLICK: ['Closes with ✕', 'يتقفل بـ ✕'], MANDATORY: ['Mandatory until the form is filled', 'إجباري لحد ما الفورم يتملى'], NEVER: ['Never disappears', 'مايختفيش خالص'], AT_TIME: ['Disappears at the end time', 'يختفي في ميعاد النهاية'], AFTER_VIEWS: ['After N views', 'بعد عدد مرات'] }
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null)

export default function SpotlightPage() {
  useI18n()
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const { data, isLoading } = useQuery({ queryKey: ['spotlights'], queryFn: () => fetchApi<Row[]>('/api/spotlight'), enabled: ready && can('spotlight', 'read') })
  const [edit, setEdit] = useState<Row | null>(null)
  if (ready && !can('spotlight', 'read')) return <AccessDenied title={L('Important now', 'المهم دلوقتي')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{L('Important now', 'المهم دلوقتي')}</h1>
          <p className="text-sm text-slate-500">{L('A strip, a «needed from you» card or a popup — any words, a button or a form — for exactly who you choose.', 'شريط أو كارت «مطلوب منك» أو نافذة — أي كلام وزرار أو فورم — للي تختاره بالظبط.')}</p>
        </div>
        {can('spotlight', 'create') && <button type="button" onClick={() => setEdit({ ...EMPTY })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-semibold text-white max-sm:w-full max-sm:justify-center"><Plus className="h-4 w-4" />{L('New', 'جديد')}</button>}
      </div>
      {isLoading ? <PageSkeleton variant="list" rows={3} title={false} /> : !data?.length ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">{L('Nothing yet.', 'لسه مفيش.')}</p>
      ) : (
        <div className="tn-stagger space-y-2">
          {data.map((r) => {
            const live = r.isActive && (!r.endsAt || new Date(r.endsAt) > new Date()) && (!r.startsAt || new Date(r.startsAt) <= new Date())
            return (
              <button key={r.id} type="button" onClick={() => setEdit(r)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-start active:scale-[0.99]">
                <span className="text-2xl">{r.emoji || '📣'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{L(r.titleEn || r.titleAr || r.textEn || r.textAr, r.titleAr || r.titleEn || r.textAr || r.textEn)}</span>
                  <span className="block truncate text-xs text-slate-500">{r.placements.map((p) => L(PL[p][0], PL[p][1])).join(' · ')} — {r.audience.roles.map((x) => L(RL[x][0], RL[x][1])).join('، ')}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${live ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{live ? L('Showing', 'ظاهر') : L('Not showing', 'مش ظاهر')}</span>
              </button>
            )
          })}
        </div>
      )}
      {edit && <Editor key={edit.id || 'new'} r={edit} onClose={() => setEdit(null)} onSaved={() => { qc.invalidateQueries({ queryKey: ['spotlights'] }); setEdit(null) }} canSave={can('spotlight', edit.id ? 'update' : 'create')} canDelete={can('spotlight', 'delete') && !!edit.id} />}
    </div>
  )
}

function Multi({ label, opts, value, onChange }: { label: string; opts: Opt[]; value: string[] | undefined; onChange: (v: string[]) => void }) {
  const v = value ?? []
  return (
    <label className="block text-xs text-slate-600">{label} <span className="text-slate-400">({v.length ? v.length : L('all', 'الكل')})</span>
      <select multiple className="mt-1 h-24 w-full rounded-xl border border-slate-200 bg-white p-1 text-sm" value={v} onChange={(e) => onChange([...e.target.selectedOptions].map((o) => o.value))}>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )
}

function Editor({ r, onClose, onSaved, canSave, canDelete }: { r: Row; onClose: () => void; onSaved: () => void; canSave: boolean; canDelete: boolean }) {
  const [v, setV] = useState<Row>(r)
  const [lang, setLang] = useState<'ar' | 'en'>('ar')
  const set = (p: Partial<Row>) => setV((x) => ({ ...x, ...p }))
  const aud = (p: Partial<Audience>) => set({ audience: { ...v.audience, ...p } })
  const { data: opt } = useQuery({ queryKey: ['spotlight-options'], queryFn: () => fetchApi<Options>('/api/spotlight/options'), staleTime: 300_000 })
  const { data: stats } = useQuery({ queryKey: ['spotlight-stats', r.id], queryFn: () => fetchApi<{ people: number; views: number; clicked: number; closed: number; target: number | null; done: number | null; notDone: number | null }>(`/api/spotlight/${r.id}/stats`), enabled: !!r.id })
  const problems = checkSpotlight({ ...v, audience: v.audience, placements: v.placements })
  const body = { titleEn: v.titleEn, titleAr: v.titleAr, textEn: v.textEn, textAr: v.textAr, emoji: v.emoji || null, imageUrl: v.imageUrl || null, buttonEn: v.buttonEn || null, buttonAr: v.buttonAr || null, buttonHref: v.formId ? null : v.buttonHref || null, formId: v.formId || null, countdownTo: v.countdownTo, tone: v.tone, placements: v.placements, audience: v.audience, startsAt: v.startsAt, endsAt: v.endsAt, priority: v.priority, hideMode: v.hideMode, maxViews: v.hideMode === 'AFTER_VIEWS' ? v.maxViews : null, isActive: v.isActive }
  const save = useMutation({ mutationFn: () => fetchApi(r.id ? `/api/spotlight/${r.id}` : '/api/spotlight', { method: r.id ? 'PATCH' : 'POST', body: JSON.stringify(body) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  const remind = useMutation({ mutationFn: () => fetchApi<{ reminded: number }>(`/api/spotlight/${r.id}/remind`, { method: 'POST' }), onSuccess: (x) => notify.success(L(`Reminded ${x.reminded}`, `اتفكّر ${x.reminded}`)), onError: (e: Error) => notify.error(e.message) })
  const del = useMutation({ mutationFn: () => fetchApi(`/api/spotlight/${r.id}`, { method: 'DELETE' }), onSuccess: onSaved, onError: (e: Error) => notify.error(e.message) })
  const tone = TONE[v.tone] ?? TONE.INDIGO
  const title = lang === 'ar' ? v.titleAr || v.titleEn : v.titleEn || v.titleAr
  const text = lang === 'ar' ? v.textAr || v.textEn : v.textEn || v.textAr
  const btn = (lang === 'ar' ? v.buttonAr || v.buttonEn : v.buttonEn || v.buttonAr) || (v.formId ? L('Open', 'افتح') : '')
  return (
    <BottomSheet open onClose={onClose} title={r.id ? L('Edit', 'تعديل') : L('New', 'جديد')} wide>
      <div className="space-y-4">
        {stats && (
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            {[[stats.people, 'Saw it', 'شافوه'], [stats.clicked, 'Clicked', 'داسوا'], [stats.closed, 'Closed', 'قفلوه'], ...(stats.target != null ? [[`${stats.done}/${stats.target}`, 'Answered the form', 'ملوا الفورم']] : [])].map(([n, en, ar]) => <div key={String(en)} className="rounded-xl bg-slate-50 p-2"><p className="text-lg font-bold text-slate-900">{n}</p><p className="text-[11px] text-slate-500">{L(String(en), String(ar))}</p></div>)}
          </div>
        )}
        {stats?.notDone ? <button type="button" disabled={remind.isPending} onClick={() => remind.mutate()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 font-semibold text-white"><BellRing className="h-4 w-4" />{L(`Remind the ${stats.notDone} who did not fill it`, `فكّر الـ ${stats.notDone} اللي لسه ماملوش`)}</button> : null}

        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">{(['ar', 'en'] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={`h-9 flex-1 rounded-lg font-semibold ${lang === l ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{l === 'ar' ? 'عربي' : 'English'}</button>)}</div>
        <div className="grid gap-2 sm:grid-cols-[5rem_1fr]">
          <input className={inp} value={v.emoji ?? ''} placeholder="📣" onChange={(e) => set({ emoji: e.target.value })} aria-label="emoji" />
          <input dir={lang === 'ar' ? 'rtl' : 'ltr'} className={inp} placeholder={L('Title', 'العنوان')} value={lang === 'ar' ? v.titleAr : v.titleEn} onChange={(e) => set(lang === 'ar' ? { titleAr: e.target.value } : { titleEn: e.target.value })} />
        </div>
        <textarea dir={lang === 'ar' ? 'rtl' : 'ltr'} className={`${inp} h-24 py-2`} placeholder={L('Any words you want', 'أي كلام انت عايزه')} value={lang === 'ar' ? v.textAr : v.textEn} onChange={(e) => set(lang === 'ar' ? { textAr: e.target.value } : { textEn: e.target.value })} />
        <div className="grid gap-2 sm:grid-cols-2">
          <select className={inp} value={v.formId ?? ''} onChange={(e) => set({ formId: e.target.value || null })}>
            <option value="">{L('No form (a link / nothing)', 'من غير فورم (لينك / ولا حاجة)')}</option>
            {(opt?.forms ?? []).map((f) => <option key={f.id} value={f.id}>{L(f.nameEn || f.name, f.name)}</option>)}
          </select>
          {!v.formId && <input dir="ltr" className={inp} placeholder={L('Button link (/page or https://…)', 'لينك الزرار (/صفحة أو https://…)')} value={v.buttonHref ?? ''} onChange={(e) => set({ buttonHref: e.target.value || null })} />}
          <input dir={lang === 'ar' ? 'rtl' : 'ltr'} className={inp} placeholder={L('Button words', 'كلام الزرار')} value={(lang === 'ar' ? v.buttonAr : v.buttonEn) ?? ''} onChange={(e) => set(lang === 'ar' ? { buttonAr: e.target.value } : { buttonEn: e.target.value })} />
          <input dir="ltr" className={inp} placeholder={L('Picture link (optional)', 'لينك صورة (اختياري)')} value={v.imageUrl ?? ''} onChange={(e) => set({ imageUrl: e.target.value || null })} />
        </div>
        <div className="flex flex-wrap gap-1.5">{TONES.map((t) => <button key={t} type="button" aria-label={L({ INDIGO: 'Blue', AMBER: 'Yellow', ROSE: 'Red', EMERALD: 'Green', SLATE: 'Dark' }[t], { INDIGO: 'أزرق', AMBER: 'أصفر', ROSE: 'أحمر', EMERALD: 'أخضر', SLATE: 'غامق' }[t])} aria-pressed={v.tone === t} onClick={() => set({ tone: t })} className={`h-9 w-9 rounded-full ${TONE[t].bar} ${v.tone === t ? 'ring-4 ring-indigo-200' : ''}`} />)}</div>

        <div className="space-y-1.5"><p className="text-sm font-semibold text-slate-800">{L('Where', 'فين')}</p>
          <div className="flex flex-wrap gap-2">{PLACEMENTS.map((p) => { const on = v.placements.includes(p); return <button key={p} type="button" aria-pressed={on} onClick={() => set({ placements: on ? v.placements.filter((x) => x !== p) : [...v.placements, p] })} className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(PL[p][0], PL[p][1])}</button> })}</div>
        </div>
        <div className="space-y-2"><p className="text-sm font-semibold text-slate-800">{L('For whom', 'لمين')}</p>
          <div className="flex flex-wrap gap-2">{ROLES.map((x) => { const on = v.audience.roles.includes(x); return <button key={x} type="button" aria-pressed={on} onClick={() => aud({ roles: on ? v.audience.roles.filter((y) => y !== x) : [...v.audience.roles, x] })} className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(RL[x][0], RL[x][1])}</button> })}</div>
          {opt && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Multi label={L('Branches', 'الفروع')} opts={opt.campuses} value={v.audience.campusIds} onChange={(campusIds) => aud({ campusIds })} />
              <Multi label={L('Tracks', 'المسارات')} opts={opt.tracks} value={v.audience.trackIds} onChange={(trackIds) => aud({ trackIds })} />
              <Multi label={L('Levels', 'المستويات')} opts={opt.levels} value={v.audience.levelIds} onChange={(levelIds) => aud({ levelIds })} />
              <Multi label={L('Groups', 'الجروبات')} opts={opt.groups} value={v.audience.groupIds} onChange={(groupIds) => aud({ groupIds })} />
            </div>
          )}
          <div className="flex gap-2 text-xs text-slate-600">
            <label className="flex-1">{L('Age from', 'السن من')}<input type="number" min={2} max={99} className={inp} value={v.audience.minAge ?? ''} onChange={(e) => aud({ minAge: e.target.value ? Number(e.target.value) : null })} /></label>
            <label className="flex-1">{L('to', 'لحد')}<input type="number" min={2} max={99} className={inp} value={v.audience.maxAge ?? ''} onChange={(e) => aud({ maxAge: e.target.value ? Number(e.target.value) : null })} /></label>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 text-xs text-slate-600">
          <label>{L('Shows from', 'يظهر من')}<input type="datetime-local" className={inp} value={toLocal(v.startsAt)} onChange={(e) => set({ startsAt: fromLocal(e.target.value) })} /></label>
          <label>{L('Until', 'لحد')}<input type="datetime-local" className={inp} value={toLocal(v.endsAt)} onChange={(e) => set({ endsAt: fromLocal(e.target.value) })} /></label>
          <label>{L('Countdown to (optional)', 'عدّاد لحد (اختياري)')}<input type="datetime-local" className={inp} value={toLocal(v.countdownTo)} onChange={(e) => set({ countdownTo: fromLocal(e.target.value) })} /></label>
          <label>{L('How it goes away', 'بيختفي إزاي')}<select className={inp} value={v.hideMode} onChange={(e) => set({ hideMode: e.target.value as HideMode })}>{HIDE_MODES.map((h) => <option key={h} value={h}>{L(HM[h][0], HM[h][1])}</option>)}</select></label>
          {v.hideMode === 'AFTER_VIEWS' && <label>{L('After how many views', 'بعد كام مرة')}<input type="number" min={1} max={100} className={inp} value={v.maxViews ?? ''} onChange={(e) => set({ maxViews: e.target.value ? Number(e.target.value) : null })} /></label>}
          <label className="flex items-center gap-2 pt-5 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => set({ isActive: e.target.checked })} />{L('On', 'شغال')}</label>
        </div>

        <div className="space-y-2"><p className="text-sm font-semibold text-slate-800">{L('How it looks', 'شكله')}</p>
          <div className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2.5 text-sm ${tone.bar}`}>{v.emoji && <span>{v.emoji}</span>}<span className="min-w-0 flex-1"><b>{title}</b>{title && text ? ' — ' : ''}{text}</span>{v.countdownTo && <Countdown to={v.countdownTo} />}{btn && <span className="rounded-xl bg-white/90 px-3 py-1 font-semibold text-slate-900">{btn}</span>}</div>
          <div className={`space-y-1 rounded-2xl border p-4 ${tone.card}`}><p className="font-bold text-slate-900">{v.emoji ? `${v.emoji} ` : ''}{title}</p>{text && <p className="whitespace-pre-line text-sm text-slate-700">{text}</p>}{btn && <span className={`inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-semibold ${tone.btn}`}>{btn}</span>}</div>
        </div>
        {problems.length > 0 && <ul className="space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{problems.map((p) => <li key={p}>• {L(p.split(' · ')[0], p.split(' · ')[1] ?? p)}</li>)}</ul>}
        <div className="flex gap-2 border-t border-slate-100 pt-3">
          {canSave && <button type="button" disabled={save.isPending || problems.length > 0} onClick={() => save.mutate()} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>}
          {canDelete && <button disabled={del.isPending} type="button" onClick={async () => { if (await ask(L('Delete it?', 'تمسحه؟'))) del.mutate() }} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-sm text-rose-700"><Trash2 className="h-4 w-4" />{L('Delete', 'امسح')}</button>}
        </div>
      </div>
    </BottomSheet>
  )
}
