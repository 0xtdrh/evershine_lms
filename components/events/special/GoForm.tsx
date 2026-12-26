'use client'

/**
 * «Continue in a group» (owner 21/12, S1761–S1772) — one form for the three layers: the company, a branch, one event.
 * Each field shows the value it gets now; a changed field is kept in this layer only, and «↺» gives a section back to the layer
 * above it (the branch follows the company, the event follows its branch).
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, RotateCcw, Rocket, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { FoldSection } from '@/components/ui/fold-section'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_GO, mergeGo, type GoLayer, type GoSettings } from '@/lib/events/go-rules'
import { KIND_TEXT } from '../labels'

const lab = 'mb-0.5 block text-xs text-slate-600'
const sel = 'h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[^\d.]/g, '')))
type Sec = keyof GoSettings
export interface GoLists { courses: { slug: string; title: string }[]; tests: { slug: string; title: string }[]; users: { id: string; name: string }[] }
export interface GoSettingsView extends GoLists { company: GoLayer; layers: Record<string, GoLayer>; defaults: GoSettings; places: { id: string; name: string }[] }

/** The form of one layer over its base. `kinds` only for the company / a branch; the event has its own on / off. */
export function GoForm({ base, layer, onChange, lists, forEvent }: { base: GoSettings; layer: GoLayer; onChange: (l: GoLayer) => void; lists: GoLists; forEvent?: boolean }) {
  useI18n()
  const v = useMemo(() => mergeGo(base as GoLayer, layer), [base, layer])
  const set = <S extends Sec>(sec: S, f: string, val: unknown) => {
    const cur = (layer[sec] ?? {}) as Record<string, unknown>
    const isObj = typeof DEFAULT_GO[sec] === 'object' && !Array.isArray(DEFAULT_GO[sec])
    onChange({ ...layer, [sec]: isObj ? { ...cur, [f]: val } : val } as GoLayer)
  }
  const reset = (sec: Sec) => { const l = { ...layer }; delete l[sec]; onChange(l) }
  const Head = ({ sec, children }: { sec: Sec; children: React.ReactNode }) => (
    <div className="flex items-center justify-between">
      <p className="text-sm font-semibold text-slate-800">{children}</p>
      {layer[sec] !== undefined && <button type="button" onClick={() => reset(sec)} className="flex items-center gap-1 text-xs text-indigo-700" title={L('Back to the layer above', 'يرجع زي اللي فوقه')}><RotateCcw className="h-3 w-3" /> {L('as above', 'زي اللي فوق')}</button>}
    </div>
  )
  const box = 'space-y-2 rounded-xl border border-slate-200 p-3'
  return (
    <div className="space-y-3">
      {!forEvent && (
        <div className={box}>
          <Head sec="kinds">{L('On for these kinds of events', 'شغّال في أنواع الفعاليات دي')}</Head>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.on} onChange={(e) => set('on', '', e.target.checked)} /> {L('The offer is on', 'العرض شغّال')}</label>
          <div className="flex flex-wrap gap-2">
            {Object.entries(KIND_TEXT()).map(([k, t]) => (
              <label key={k} className="flex items-center gap-1 rounded-full border border-slate-200 px-2 py-1 text-xs"><input type="checkbox" checked={v.kinds.includes(k)} onChange={(e) => set('kinds', '', e.target.checked ? [...v.kinds, k] : v.kinds.filter((x) => x !== k))} /> {t}</label>
            ))}
          </div>
        </div>
      )}
      <div className={box}>
        <Head sec="who">{L('Who gets it', 'مين يوصله العرض')}</Head>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div><label className={lab}>{L('Came at least (days)', 'حضر على الأقل (أيام)')}</label><Input inputMode="numeric" value={v.who.minDays} onChange={(e) => set('who', 'minDays', n(e.target.value) ?? 1)} /></div>
          <div><label className={lab}>{L('Age from', 'السن من')}</label><Input inputMode="numeric" value={v.who.ageMin ?? ''} onChange={(e) => set('who', 'ageMin', n(e.target.value))} /></div>
          <div><label className={lab}>{L('Age to', 'السن لحد')}</label><Input inputMode="numeric" value={v.who.ageMax ?? ''} onChange={(e) => set('who', 'ageMax', n(e.target.value))} /></div>
          <div><label className={lab}>{L('Our current students', 'طلابنا الحاليين')}</label>
            <select className={sel} value={v.who.students} onChange={(e) => set('who', 'students', e.target.value)}><option value="SKIP">{L('No offer', 'مايوصلهمش')}</option><option value="OFFER">{L('Like everybody', 'زي الكل')}</option></select></div>
        </div>
      </div>
      <div className={box}>
        <Head sec="groups">{L('Which groups', 'أنهي جروبات تظهر')}</Head>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div><label className={lab}>{L('The level comes from', 'المستوى بيتحدد من')}</label>
            <select className={sel} value={v.groups.source} onChange={(e) => set('groups', 'source', e.target.value)}><option value="COURSE">{L('The course after the camp', 'الكورس اللي بعد المعسكر')}</option><option value="TEST">{L('A placement test first', 'اختبار تحديد مسار ومستوى')}</option></select></div>
          <div><label className={lab}>{L('The course after it', 'الكورس اللي بعده')}</label>
            <select className={sel} value={v.groups.slug ?? ''} onChange={(e) => set('groups', 'slug', e.target.value || null)}><option value="">{L('— choose —', '— اختار —')}</option>{lists.courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select></div>
          {v.groups.source === 'TEST' && <div><label className={lab}>{L('The test', 'الاختبار')}</label>
            <select className={sel} value={v.groups.testSlug ?? ''} onChange={(e) => set('groups', 'testSlug', e.target.value || null)}><option value="">{L('— choose —', '— اختار —')}</option>{lists.tests.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select></div>}
          <div><label className={lab}>{L('Where', 'فين')}</label>
            <select className={sel} value={v.groups.place} onChange={(e) => set('groups', 'place', e.target.value)}><option value="BRANCH">{L('His branch only', 'فرعه بس')}</option><option value="BRANCH_ONLINE">{L('His branch, then online', 'فرعه، وبعده الأونلاين')}</option><option value="ANY">{L('Any branch', 'أي فرع')}</option></select></div>
          <div><label className={lab}>{L('Starts within (days)', 'تبدأ خلال (يوم)')}</label><Input inputMode="numeric" value={v.groups.startWithinDays} onChange={(e) => set('groups', 'startWithinDays', n(e.target.value) ?? 0)} /></div>
          <div><label className={lab}>{L('Groups shown at most', 'أقصى عدد جروبات')}</label><Input inputMode="numeric" value={v.groups.max} onChange={(e) => set('groups', 'max', n(e.target.value) ?? 1)} /></div>
        </div>
        <p className="text-xs text-slate-500">{L('A level the coach writes for a child wins over the test and the course.', 'المستوى اللي المدرّب بيكتبه للطفل بيغلب الاختبار والكورس.')}</p>
      </div>
      <div className={box}>
        <Head sec="offer">{L('The offer', 'العرض')}</Head>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div><label className={lab}>{L('Kind', 'النوع')}</label>
            <select className={sel} value={v.offer.kind} onChange={(e) => set('offer', 'kind', e.target.value)}><option value="PERCENT">{L('Percent off', 'نسبة خصم')}</option><option value="AMOUNT">{L('Amount off', 'مبلغ خصم')}</option><option value="TRIAL">{L('A free trial session', 'حصة تجريبية مجانًا')}</option><option value="NONE">{L('No discount', 'من غير خصم')}</option></select></div>
          {(v.offer.kind === 'PERCENT' || v.offer.kind === 'AMOUNT') && <div><label className={lab}>{v.offer.kind === 'PERCENT' ? '%' : L('EGP', 'جنيه')}</label><Input inputMode="decimal" value={v.offer.value} onChange={(e) => set('offer', 'value', n(e.target.value) ?? 0)} /></div>}
          <div><label className={lab}>{L('Valid for (days)', 'صالح لمدة (يوم)')}</label><Input inputMode="numeric" value={v.offer.validDays} onChange={(e) => set('offer', 'validDays', n(e.target.value) ?? 1)} /></div>
          {(v.offer.kind === 'PERCENT' || v.offer.kind === 'AMOUNT') && <div><label className={lab}>{L('On', 'على')}</label>
            <select className={sel} value={v.offer.months} onChange={(e) => set('offer', 'months', e.target.value)}><option value="FIRST_CYCLE">{L('The first month', 'أول شهر')}</option><option value="EVERY_CYCLE">{L('Every month', 'كل شهر')}</option></select></div>}
        </div>
        <p className="text-xs text-slate-500">{L('With the brothers\' discount, the bigger one counts (never both).', 'مع خصم الإخوات، الأكبر بس هو اللي بيتحسب (مش الاتنين).')}</p>
      </div>
      <FoldSection id={forEvent ? 'event-go-more' : 'go-settings-more'} title={L('More choices', 'اختيارات أكتر')} hint={L('When it goes, reminders, the call, the card, the report, reasons for «no»', 'إمتى يتبعت، التذكير، المكالمة، الكارت، التقرير، أسباب «لأ»')}>
      <div className="space-y-3">
      <div className={box}>
        <Head sec="send">{L('When it goes', 'إمتى يتبعت')}</Head>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div><label className={lab}>{L('Sent', 'يتبعت')}</label>
            <select className={sel} value={v.send.when} onChange={(e) => set('send', 'when', e.target.value)}><option value="CLOSE">{L('At the closing', 'وقت قفل المعسكر')}</option><option value="AFTER">{L('Days after', 'بعده بكام يوم')}</option></select></div>
          {v.send.when === 'AFTER' && <><div><label className={lab}>{L('Days after', 'بعد (يوم)')}</label><Input inputMode="numeric" value={v.send.afterDays} onChange={(e) => set('send', 'afterDays', n(e.target.value) ?? 0)} /></div>
            <div><label className={lab}>{L('At', 'الساعة')}</label><Input type="time" value={v.send.hour} onChange={(e) => set('send', 'hour', e.target.value)} /></div></>}
        </div>
      </div>
      <div className={box}>
        <Head sec="remind">{L('Reminders', 'التذكير')}</Head>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={lab}>{L('How many (0 = none)', 'كام مرة (0 = من غير)')}</label><Input inputMode="numeric" value={v.remind.count} onChange={(e) => set('remind', 'count', n(e.target.value) ?? 0)} /></div>
          <div><label className={lab}>{L('Every (days)', 'كل (يوم)')}</label><Input inputMode="numeric" value={v.remind.everyDays} onChange={(e) => set('remind', 'everyDays', n(e.target.value) ?? 1)} /></div>
        </div>
      </div>
      <div className={box}>
        <Head sec="crm">{L('Follow-up call (CRM)', 'متابعة بمكالمة (CRM)')}</Head>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.crm.on} onChange={(e) => set('crm', 'on', e.target.checked)} /> {L('No answer by the last day → a call task', 'لو ماردّوش لحد آخر يوم → مهمة مكالمة')}</label>
        {v.crm.on && <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div><label className={lab}>{L('Days after the offer ends', 'بعد ما العرض يخلص بـ (يوم)')}</label><Input inputMode="numeric" value={v.crm.afterDays} onChange={(e) => set('crm', 'afterDays', n(e.target.value) ?? 0)} /></div>
          <div><label className={lab}>{L('Who calls', 'مين يكلّم')}</label>
            <select className={sel} value={v.crm.who} onChange={(e) => set('crm', 'who', e.target.value)}><option value="SECRETARY">{L('The branch secretary', 'سكرتيرة الفرع')}</option><option value="MANAGER">{L('The event manager', 'مسؤول الفعالية')}</option><option value="USER">{L('A chosen person', 'شخص معيّن')}</option></select></div>
          {v.crm.who === 'USER' && <div><label className={lab}>{L('The person', 'الشخص')}</label>
            <select className={sel} value={v.crm.userId ?? ''} onChange={(e) => set('crm', 'userId', e.target.value || null)}><option value="">—</option>{lists.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>}
          <div className="sm:col-span-3"><label className={lab}>{L('The task ({child} {event})', 'نص المهمة ({child} {event})')}</label><Input value={v.crm.text} onChange={(e) => set('crm', 'text', e.target.value)} /></div>
        </div>}
      </div>
      <div className={box}>
        <Head sec="card">{L('The family\'s card', 'كارت العيلة')}</Head>
        <div><label className={lab}>{L('Title ({child} {event} {offer} {until})', 'العنوان ({child} {event} {offer} {until})')}</label><Input value={v.card.title} onChange={(e) => set('card', 'title', e.target.value)} /></div>
        <div><label className={lab}>{L('Words', 'الكلام')}</label><Textarea rows={2} value={v.card.body} onChange={(e) => set('card', 'body', e.target.value)} /></div>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-1"><input type="checkbox" checked={v.card.photo} onChange={(e) => set('card', 'photo', e.target.checked)} /> {L('Child\'s photo (with consent)', 'صورة الطفل (بموافقة)')}</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={v.card.certificate} onChange={(e) => set('card', 'certificate', e.target.checked)} /> {L('Certificate link', 'لينك الشهادة')}</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={v.card.coachNote} onChange={(e) => set('card', 'coachNote', e.target.checked)} /> {L('The coach\'s word', 'كلمة المدرّب')}</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={v.coachLevelToFamily} onChange={(e) => set('coachLevelToFamily', '', e.target.checked)} /> {L('The coach\'s level is shown to the family', 'المستوى اللي المدرّب بيقترحه يبان للعيلة')}</label>
        </div>
        <p className="text-xs text-slate-500">{L('The WhatsApp words are in Messages › templates («After a camp»).', 'كلام رسالة الواتساب في الرسائل › القوالب («بعد المعسكر»).')}</p>
      </div>
      <div className={box}>
        <Head sec="report">{L('The report', 'التقرير')}</Head>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div><label className={lab}>{L('«On their own» within (days)', '«لوحدهم» خلال (يوم)')}</label><Input inputMode="numeric" value={v.report.windowDays} onChange={(e) => set('report', 'windowDays', n(e.target.value) ?? 60)} /></div>
          <div><label className={lab}>{L('Still learning after (days)', 'لسه بيتعلّم بعد (يوم)')}</label><Input inputMode="numeric" value={v.report.retentionDays} onChange={(e) => set('report', 'retentionDays', n(e.target.value) ?? 90)} /></div>
          <div><label className={lab}>{L('Compare with (camps)', 'قارن بـ (معسكر)')}</label><Input inputMode="numeric" value={v.report.compare} onChange={(e) => set('report', 'compare', n(e.target.value) ?? 0)} /></div>
        </div>
      </div>
      <div className={box}>
        <Head sec="reasons">{L('Reasons for «no»', 'أسباب «لأ»')}</Head>
        {v.reasons.map((r, i) => (
          <div key={r.key} className="flex gap-2">
            <Input value={r.ar} onChange={(e) => set('reasons', '', v.reasons.map((x, j) => (j === i ? { ...x, ar: e.target.value } : x)))} />
            <Button size="icon" variant="ghost" disabled={v.reasons.length < 2} onClick={() => set('reasons', '', v.reasons.filter((_, j) => j !== i))} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        {v.reasons.length < 12 && <Button size="sm" variant="outline" onClick={() => set('reasons', '', [...v.reasons, { key: `r${Date.now().toString(36).slice(-6)}`, ar: 'سبب جديد', en: '' }])}><Plus className="me-1 h-4 w-4" /> {L('A reason', 'سبب')}</Button>}
      </div>
      </div>
      </FoldSection>
    </div>
  )
}

/** The company's and each branch's choices (the events page › settings). */
export function GoSettingsCard() {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const may = can('events', 'approve')
  const { data } = useQuery({ queryKey: ['event-go-settings'], queryFn: () => fetchApi<GoSettingsView>('/api/events/go-settings') })
  const [scope, setScope] = useState('')
  const [layer, setLayer] = useState<GoLayer>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setLayer(scope ? (data.layers[scope] ?? {}) : data.company) }, [data, scope])
  if (!data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const base = scope ? mergeGo(data.company) : DEFAULT_GO
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/go-settings', { method: 'PUT', body: JSON.stringify({ campusId: scope || null, layer }) }); notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['event-go-settings'] }) }
    catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1 font-semibold text-slate-900"><Rocket className="h-4 w-4 text-emerald-700" /> {L('After a camp: continue in a group', 'بعد المعسكر: كمّل في جروب')}</h3>
        <select className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">{L('The company (all branches)', 'الشركة (كل الفروع)')}</option>
          {data.places.map((c) => <option key={c.id} value={c.id}>{L('Branch', 'فرع')}: {c.name}{data.layers[c.id] ? ' ●' : ''}</option>)}
        </select>
      </div>
      <p className="text-xs text-slate-500">{scope ? L('A branch follows the company in everything it does not change here.', 'الفرع بيمشي زي الشركة في أي حاجة مش متغيّرة هنا.') : L('Every branch and event follows these unless it changes them.', 'كل فرع وكل فعالية بيمشوا على دول، إلا لو غيّروهم.')}</p>
      <GoForm base={base} layer={layer} onChange={setLayer} lists={data} />
      {may && <Button disabled={busy} onClick={save}>{busy ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : null}{L('Save', 'احفظ')}</Button>}
    </section>
  )
}
