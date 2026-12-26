'use client'
/**
 * S2411 (owner 24/12): ONE card for a partner's choices. Every choice shows where it comes from (the company, the partner's kind,
 * or this partner) and «back» returns it to the layer under it. Used for one partner (tab «Settings») and for the company / each
 * kind (partners page). A new partner choice = one field in lib/partners/settings-rules.ts SPECS + one row in UI_SECTIONS here.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Send, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'

type Val = boolean | number | string | number[]
type Prefs = Record<string, Record<string, Val>>
type Layer = Record<string, Record<string, Val> | undefined>
type Source = 'PARTNER' | 'KIND' | 'COMPANY' | 'PRESET' | 'DEFAULT'
interface PartnerView { kind: string; prefs: Prefs; under: Prefs; from: Record<string, Record<string, Source>>; own: Layer; sends: { id: string; ym: string; kind: string; told: number; whatsapp: number; statements: string | null; sentAt: string }[] }
interface CompanyView { company: Layer; kinds: Record<string, Layer>; defaults: Prefs; presets: Record<string, Layer>; kindList: string[] }

const KIND_AR: Record<string, string> = { SCHOOL: 'المدارس', NURSERY: 'الحضانات', CENTER: 'السناتر', ACADEMY: 'الأكاديميات', COMPANY: 'الشركات', GOVERNMENT: 'الجهات الحكومية', NGO: 'الجمعيات', OTHER: 'أنواع تانية' }
const KIND_EN: Record<string, string> = { SCHOOL: 'Schools', NURSERY: 'Nurseries', CENTER: 'Centres', ACADEMY: 'Academies', COMPANY: 'Companies', GOVERNMENT: 'Government bodies', NGO: 'NGOs', OTHER: 'Other kinds' }
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type FieldUI =
  | { key: string; t: 'bool'; label: () => string; hint: () => string }
  | { key: string; t: 'day'; label: () => string }
  | { key: string; t: 'days'; label: () => string }
  | { key: string; t: 'months'; label: () => string }
  | { key: string; t: 'choice'; label: () => string; options: { v: string; label: () => string }[] }
const UI_SECTIONS: { key: string; title: () => string; fields: FieldUI[] }[] = [
  {
    key: 'reports', title: () => L('Reports to the partner', 'التقارير اللي بتروح للشريك'),
    fields: [
      { key: 'monthly', t: 'bool', label: () => L('Monthly report by itself', 'التقرير الشهري يتبعت لوحده'), hint: () => L('In the first days of the month, to the partner’s managers (bell + WhatsApp).', 'أول الشهر لمديرين الشريك (جرس + واتساب).') },
      { key: 'withStatement', t: 'bool', label: () => L('Statement in the same message', 'كشف الحساب في نفس الرسالة'), hint: () => L('One message for the month instead of two.', 'رسالة واحدة للشهر بدل رسالتين.') },
      { key: 'term', t: 'bool', label: () => L('Term report', 'تقرير الترم'), hint: () => L('After the month that ends a term: the 4 months side by side, to print as PDF.', 'بعد الشهر اللي بيقفل الترم: 4 شهور جنب بعض، يتطبع PDF.') },
      { key: 'whatsapp', t: 'bool', label: () => L('Also by WhatsApp', 'وكمان على الواتساب'), hint: () => L('To the managers’ numbers, when WhatsApp is connected.', 'على أرقام المديرين، لما الواتساب يبقى متوصّل.') },
      { key: 'sendDay', t: 'day', label: () => L('Send from day', 'يتبعت من يوم') },
      { key: 'termEndMonths', t: 'months', label: () => L('Months that end a term', 'الشهور اللي بتقفل الترم') },
    ],
  },
  {
    key: 'attendance', title: () => L('Attendance sheet to the partner', 'كشف الحضور للشريك'),
    fields: [
      { key: 'mode', t: 'choice', label: () => L('When', 'إمتى'), options: [
        { v: 'OFF', label: () => L('Not sent', 'مايتبعتش') },
        { v: 'AFTER_SESSION', label: () => L('Right after each session', 'بعد كل حصة على طول') },
        { v: 'NEXT_MORNING', label: () => L('Next morning: yesterday’s sessions', 'تاني يوم الصبح: حصص امبارح') },
      ] },
      { key: 'names', t: 'bool', label: () => L('With the children’s first names', 'بالاسم الأول للأطفال'), hint: () => L('Never a parent’s name or number. «Children without names» on the partner always wins.', 'من غير أسامي ولا أرقام أهالي أبداً. «أطفال من غير أسماء» عند الشريك بيكسب دايماً.') },
      { key: 'whatsapp', t: 'bool', label: () => L('Also by WhatsApp', 'وكمان على الواتساب'), hint: () => L('To the managers and coordinators, when WhatsApp is connected.', 'للمديرين والمنسقين، لما الواتساب يبقى متوصّل.') },
    ] },
    {
    key: 'branding', title: () => L('Their logo', 'اللوجو بتاعهم'),
    fields: [
      { key: 'certificates', t: 'bool', label: () => L('On their children’s certificates', 'على شهادات أطفالهم'), hint: () => L('Beside ours, when the partner has uploaded a logo («Events & logo» tab).', 'جنب لوجو TechNova، لو الشريك رافع لوجو (تاب «الفعاليات واللوجو»).') },
      { key: 'forms', t: 'bool', label: () => L('On the forms of their places', 'على فورمات أماكنهم'), hint: () => L('A form made for one of their places shows their logo; each new answer rings their manager in the portal.', 'الفورم المعمول لمكان من أماكنهم بيظهر عليه لوجوهم، وكل رد جديد بيوصل لمديرهم في البوابة.') },
      { key: 'reports', t: 'bool', label: () => L('On reports and timetables they print', 'على التقارير والجداول اللي بيطبعوها'), hint: () => L('The month / term report and the term timetable from their portal.', 'تقرير الشهر / الترم وجدول الترم من بوابتهم.') },
    ],
  },
  {
    key: 'notices', title: () => L('Notices to the partner', 'تنبيهات للشريك'),
    fields: [
      { key: 'substitute', t: 'bool', label: () => L('Another instructor for a session', 'مدرب بديل لحصة'), hint: () => L('When a substitute accepts one of their sessions, before the session.', 'لما مدرب بديل يوافق ياخد حصة عندهم، قبل الحصة.') },
      { key: 'substituteName', t: 'bool', label: () => L('With the substitute’s first name', 'باسم المدرب البديل'), hint: () => L('So the school knows who is coming in.', 'علشان المدرسة تعرف مين اللي داخل.') },
      { key: 'whatsapp', t: 'bool', label: () => L('Also by WhatsApp', 'وكمان على الواتساب'), hint: () => L('To the managers and coordinators, when WhatsApp is connected.', 'للمديرين والمنسقين، لما الواتساب يبقى متوصّل.') },
    ],
  },
  {
    key: 'guide', title: () => L('Their teachers and our curriculum', 'مدرّسينهم والمنهج بتاعنا'),
    fields: [
      { key: 'window', t: 'bool', label: () => L('The guide opens around the session only', 'الدليل يفتح حوالين الحصة بس'), hint: () => L('Their teacher sees the guide some days before the session, then it closes.', 'المدرّسة تشوف دليل الحصة قبلها بأيام، وبعدها يقفل.') },
      { key: 'oneDevice', t: 'bool', label: () => L('One device at a time', 'جهاز واحد في نفس الوقت'), hint: () => L('Signing in on a new phone signs the old one out.', 'لما تدخل من موبايل جديد، القديم بيطلع لوحده.') },
      { key: 'before', t: 'days', label: () => L('Opens before the session by', 'يفتح قبل الحصة بـ') },
      { key: 'after', t: 'days', label: () => L('Closes after the session by', 'يقفل بعد الحصة بـ') },
      { key: 'weekFile', t: 'bool', label: () => L('Needs the code on the printed file', 'محتاج كود الملف المطبوع'), hint: () => L('A QR on each session’s file opens its guide once. Print them from the group: Settings tab.', 'QR على ملف كل حصة بيفتح دليلها مرة واحدة. بتتطبع من شاشة الجروب: تبويب الإعدادات.') },
    ],
  },
]

function sourceText(s: Source, kind: string, ar: boolean) {
  if (s === 'PARTNER') return ar ? 'للشريك ده' : 'this partner'
  if (s === 'KIND') return ar ? `زي ${KIND_AR[kind] ?? 'نوعه'}` : `as ${KIND_EN[kind] ?? 'its kind'}`
  if (s === 'PRESET') return ar ? `الأساس لـ${KIND_AR[kind] ?? 'نوعه'}` : `${KIND_EN[kind] ?? 'kind'} preset`
  return ar ? 'زي الشركة' : 'as the company'
}
function ymLast() { const d = new Date(); const y = d.getFullYear(), m = d.getMonth(); return m === 0 ? `${y - 1}-12` : `${y}-${String(m).padStart(2, '0')}` }

/** All sections; `value` = what applies, `own` = what this layer sets (missing = inherited). */
function Fields({ value, own, sources, kind, canEdit, onChange }: { value: Prefs; own: Layer; sources?: PartnerView['from']; kind: string; canEdit: boolean; onChange: (next: Layer) => void }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const set = (sec: string, k: string, v: Val | undefined) => {
    const s = { ...(own[sec] ?? {}) }
    if (v === undefined) delete s[k]; else s[k] = v
    onChange({ ...own, [sec]: Object.keys(s).length ? s : undefined })
  }
  return (
    <div className="space-y-4">
      {UI_SECTIONS.map((sec) => {
        const v = value[sec.key] ?? {}
        const mine = own[sec.key] ?? {}
        const tag = (k: string) => (
          <span className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
            {sources && mine[k] === undefined && sources[sec.key]?.[k] !== 'PARTNER' ? sourceText(sources[sec.key]?.[k] ?? 'DEFAULT', kind, ar) : mine[k] === undefined ? L('as the layer under it', 'زي الأساس') : L('set here', 'متظبط هنا')}
            {canEdit && mine[k] !== undefined && <button type="button" className="font-semibold text-indigo-700 hover:underline" onClick={() => set(sec.key, k, undefined)}>{L('· back', '· رجّعه')}</button>}
          </span>
        )
        return (
          <section key={sec.key} className="space-y-2" data-testid={`prefs-${sec.key}`}>
            <h4 className="text-sm font-bold text-slate-800">{sec.title()}</h4>
            <div className="grid gap-2 sm:grid-cols-2">
              {sec.fields.map((f) => {
                if (f.t === 'bool') return (
                  <label key={f.key} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3">
                    <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{f.label()}</span><span className="block text-xs text-slate-500">{f.hint()}</span>{tag(f.key)}</span>
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={!!v[f.key]} disabled={!canEdit} onChange={(e) => set(sec.key, f.key, e.target.checked)} data-testid={`pref-${sec.key}-${f.key}`} />
                  </label>
                )
                if (f.t === 'day') return (
                  <div key={f.key} className="rounded-lg border border-slate-200 p-3">
                    <label className="block text-sm font-semibold text-slate-900" htmlFor={`pref-${sec.key}-${f.key}`}>{f.label()}</label>
                    <select id={`pref-${sec.key}-${f.key}`} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={Number(v[f.key])} disabled={!canEdit} onChange={(e) => set(sec.key, f.key, Number(e.target.value))}>
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{L(`Day ${d} of the month`, `يوم ${d} في الشهر`)}</option>)}
                    </select>
                    {tag(f.key)}
                  </div>
                )
                if (f.t === 'days') return (
                  <div key={f.key} className="rounded-lg border border-slate-200 p-3">
                    <label className="block text-sm font-semibold text-slate-900" htmlFor={`pref-${sec.key}-${f.key}`}>{f.label()}</label>
                    <select id={`pref-${sec.key}-${f.key}`} className="mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={Number(v[f.key])} disabled={!canEdit || !v.window} onChange={(e) => set(sec.key, f.key, Number(e.target.value))} data-testid={`pref-${sec.key}-${f.key}`}>
                      {Array.from({ length: 15 }, (_, d) => <option key={d} value={d}>{d === 0 ? L('The same day', 'نفس اليوم') : d === 1 ? L('1 day', 'يوم') : d === 2 ? L('2 days', 'يومين') : L(`${d} days`, d > 10 ? `${d} يوم` : `${d} أيام`)}</option>)}
                    </select>
                    {tag(f.key)}
                  </div>
                )
                if (f.t === 'choice') return (
                  <div key={f.key} className="rounded-lg border border-slate-200 p-3 sm:col-span-2">
                    <p className="text-sm font-semibold text-slate-900">{f.label()}</p>
                    <div className="mt-1 flex flex-wrap gap-1" role="radiogroup">
                      {f.options.map((o) => <button key={o.v} type="button" role="radio" aria-checked={v[f.key] === o.v} disabled={!canEdit} onClick={() => set(sec.key, f.key, o.v)} data-testid={`pref-${sec.key}-${f.key}-${o.v}`} className={`h-10 rounded-md border px-3 text-sm ${v[f.key] === o.v ? 'border-indigo-600 bg-indigo-600 font-semibold text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{o.label()}</button>)}
                    </div>
                    {tag(f.key)}
                  </div>
                )
                const list = Array.isArray(v[f.key]) ? (v[f.key] as number[]) : []
                return (
                  <div key={f.key} className="rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-semibold text-slate-900">{f.label()}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {MONTHS_AR.map((_, i) => {
                        const on = list.includes(i + 1)
                        return <button key={i} type="button" disabled={!canEdit} aria-pressed={on} onClick={() => set(sec.key, f.key, on ? list.filter((m) => m !== i + 1) : [...list, i + 1].sort((a, b) => a - b))} className={`h-9 min-w-[3rem] rounded-md border px-2 text-xs ${on ? 'border-indigo-600 bg-indigo-600 font-semibold text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{ar ? MONTHS_AR[i] : MONTHS_EN[i]}</button>
                      })}
                    </div>
                    {tag(f.key)}
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

const merge = (under: Prefs, own: Layer): Prefs => Object.fromEntries(Object.keys(under).map((k) => [k, { ...under[k], ...(own[k] ?? {}) }]))
const tidy = (l: Layer): Layer => Object.fromEntries(Object.entries(l).filter(([, v]) => v && Object.keys(v).length)) as Layer

/** One partner's card (tab «Settings» on the partner page). */
export function PartnerSettingsCard({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['partner-settings', partnerId], queryFn: () => fetchApi<PartnerView>(`/api/partners/${partnerId}/settings`) })
  const [own, setOwn] = useState<Layer | null>(null)
  const [month, setMonth] = useState(ymLast())
  useEffect(() => { if (q.data) setOwn(q.data.own ?? {}) }, [q.data])
  const save = useMutation({
    mutationFn: (layer: Layer) => fetchApi(`/api/partners/${partnerId}/settings`, { method: 'PUT', body: JSON.stringify(layer) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['partner-settings', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const send = useMutation({
    mutationFn: () => fetchApi<{ told: number; whatsapp: number }>(`/api/partners/${partnerId}/settings`, { method: 'POST', body: JSON.stringify({ action: 'sendReport', month }) }),
    onSuccess: (r) => { notify.success(L(`Sent to ${r.told} account(s)`, `اتبعت لـ ${r.told} حساب`)); qc.invalidateQueries({ queryKey: ['partner-settings', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading || !own) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  if (q.error || !q.data) return <p className="text-sm text-rose-600">{(q.error as Error)?.message ?? L('Could not load', 'ماقدرناش نحمّل')}</p>
  const d = q.data
  const value = merge(d.under, own)
  const changed = JSON.stringify(tidy(own)) !== JSON.stringify(tidy(d.own ?? {}))
  return (
    <div className="space-y-4" data-testid="partner-settings-card">
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900"><Settings2 className="h-4 w-4 text-indigo-600" />{L('Partner settings', 'إعدادات الشريك')}</h3>
        <p className="text-xs text-slate-500">{L('Each choice follows the company and the partner’s kind unless you set it here.', 'كل اختيار ماشي زي الشركة ونوع الشريك، إلا لو غيّرته هنا.')}</p>
      </div>
      <Fields value={value} own={own} sources={d.from} kind={d.kind} canEdit={canEdit} onChange={setOwn} />
      {canEdit && <div className="flex gap-2"><Button size="sm" disabled={!changed || save.isPending} onClick={() => save.mutate(tidy(own))}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>{changed && <Button size="sm" variant="outline" onClick={() => setOwn(d.own ?? {})}>{L('Undo', 'تراجع')}</Button>}</div>}
      <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <h4 className="text-sm font-bold text-slate-800">{L('Month messages sent', 'رسايل الشهر اللي اتبعتت')}</h4>
        {!d.sends.length ? <p className="text-xs text-slate-500">{L('Nothing sent yet.', 'لسه مفيش حاجة اتبعتت.')}</p> : (
          <ul className="divide-y divide-slate-200 text-sm">
            {d.sends.map((s) => <li key={s.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span className="font-semibold text-slate-800">{s.kind === 'TERM' ? L('Term report', 'تقرير الترم') : L('Month report', 'تقرير الشهر')} · {s.ym}</span><span className="text-xs text-slate-500">{L(`${s.told} account(s) · ${s.whatsapp} WhatsApp`, `${s.told} حساب · ${s.whatsapp} واتساب`)}{s.statements ? ` · ${s.statements}` : ''} · {new Date(s.sentAt).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo' })}</span></li>)}
          </ul>
        )}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm" aria-label={L('Month', 'الشهر')} />
            <Button size="sm" variant="outline" disabled={send.isPending} onClick={() => send.mutate()} data-testid="send-month-report">{send.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Send className="me-1 h-4 w-4" />}{L('Send the month’s message now', 'ابعت رسالة الشهر دلوقتي')}</Button>
          </div>
        )}
      </section>
    </div>
  )
}

/** The company layer and one layer per kind (partners page → «Partner settings»). */
export function CompanyPartnerSettings({ canEdit }: { canEdit: boolean }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['partners-settings'], queryFn: () => fetchApi<CompanyView>('/api/partners/settings') })
  const [kind, setKind] = useState<string>('')
  const [own, setOwn] = useState<Layer | null>(null)
  const layerOf = (d: CompanyView, k: string): Layer => (k ? d.kinds[k] : d.company) ?? {}
  useEffect(() => { if (q.data) setOwn(layerOf(q.data, kind)) }, [q.data, kind])
  const save = useMutation({
    mutationFn: (layer: Layer) => fetchApi('/api/partners/settings', { method: 'PUT', body: JSON.stringify({ ...layer, kind: kind || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['partners-settings'] }); qc.invalidateQueries({ queryKey: ['partner-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading || !own) return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  if (q.error || !q.data) return <p className="text-sm text-rose-600">{(q.error as Error)?.message ?? L('Could not load', 'ماقدرناش نحمّل')}</p>
  const d = q.data
  // under the company = the built-in defaults; under a kind = defaults + the kind's preset + the company
  const under = kind ? merge(merge(d.defaults, d.presets[kind] ?? {}), d.company) : d.defaults
  const value = merge(under, own)
  const changed = JSON.stringify(tidy(own)) !== JSON.stringify(tidy(layerOf(d, kind)))
  return (
    <div className="space-y-3" data-testid="company-partner-settings">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold text-slate-800" htmlFor="pref-kind">{L('Settings for', 'الإعدادات لـ')}</label>
        <select id="pref-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm">
          <option value="">{L('Every partner (the company)', 'كل الشركاء (الشركة)')}</option>
          {d.kindList.map((k) => <option key={k} value={k}>{locale === 'ar' ? KIND_AR[k] ?? k : KIND_EN[k] ?? k}</option>)}
        </select>
      </div>
      <p className="text-xs text-slate-500">{kind ? L('A kind changes only what you set; the rest follows the company.', 'النوع بيغيّر اللي تظبطه بس، والباقي زي الشركة.') : L('Every partner follows this unless its kind or the partner itself says otherwise.', 'كل الشركاء ماشيين على ده، إلا لو نوعهم أو الشريك نفسه متظبط غير كده.')}</p>
      <Fields value={value} own={own} kind={kind} canEdit={canEdit} onChange={setOwn} />
      {canEdit && <div className="flex gap-2"><Button size="sm" disabled={!changed || save.isPending} onClick={() => save.mutate(tidy(own))}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>{changed && <Button size="sm" variant="outline" onClick={() => setOwn(layerOf(d, kind))}>{L('Undo', 'تراجع')}</Button>}</div>}
    </div>
  )
}
