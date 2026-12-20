'use client'

/** «Choices» of one event: who hears about it by itself, the offers, the second version, photos, families' words, questions, the lesson it opens. Every part has its own Save. */
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MOMENTS, MOMENT_NAME, type Marketing, type Moment } from '@/lib/events/marketing-rules'
import type { Tools } from './MarketingPanel'

const lab = 'mb-1 block text-xs font-medium text-slate-600'
const sel = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
const digits = (s: string) => s.replace(/[٠-٩]/g, (x) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/\D/g, '')

function Card({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="rounded-2xl border border-slate-200 bg-white p-3">
      <summary className="min-h-8 cursor-pointer text-sm font-semibold text-slate-800">{title}</summary>
      <div className="mt-2 space-y-3">{hint && <p className="text-xs text-slate-500">{hint}</p>}{children}</div>
    </details>
  )
}
function Pct({ label, value, set, off }: { label: string; value: string; set: (v: string) => void; off: boolean }) {
  return <label className="block"><span className={lab}>{label}</span><Input inputMode="numeric" value={value} disabled={off} onChange={(e) => set(String(Math.min(50, Number(digits(e.target.value)) || 0) || ''))} placeholder="0" /></label>
}

const Save = ({ t, value, disabled }: { t: Tools; value: Partial<Marketing>; disabled?: boolean }) => (t.data.mayEdit ? <Button size="sm" disabled={t.busy || disabled} onClick={() => t.save(value)}>{L('Save', 'احفظ')}</Button> : null)

export function Choices({ t }: { t: Tools }) {
  const { data: d, busy } = t
  const m = d.marketing, off = !d.mayEdit
  const [moments, setMoments] = useState<Moment[]>(m.moments ?? [])
  const [bar, setBar] = useState(m.bar !== false)
  const [o, setO] = useState({ earlyPct: String(m.earlyPct || ''), earlyUntil: m.earlyUntil ?? '', friendPct: m.friendPct == null ? '' : String(m.friendPct), winBackPct: String(m.winBackPct || '') })
  const [h, setH] = useState({ headlineAr: m.headlineAr ?? '', headlineEn: m.headlineEn ?? '', tags: (m.tags ?? []).join(' '), reel: m.reel ?? '' })
  const [b, setB] = useState({ on: !!m.versionB?.on, headlineAr: m.versionB?.headlineAr ?? '', headlineEn: m.versionB?.headlineEn ?? '', offerPct: String(m.versionB?.offerPct || '') })
  const [photos, setPhotos] = useState<string[]>(m.photos ?? [])
  const [faq, setFaq] = useState<NonNullable<Marketing['faq']>>(m.faq ?? [])
  const [lesson, setLesson] = useState({ levelId: m.lesson?.levelId ?? '', number: String(m.lesson?.number ?? '') })
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x])

  return (
    <div className="space-y-2">
      <Card open title={L('Who hears about it by itself?', 'مين يوصله لوحده؟')} hint={L(`The system tells the family when the child lives one of these moments and the event suits its age and branch. Once per family, at most ${d.settings.weeklyMax} a week, never at night.`, `السيستم بيبلّغ العيلة لما الطفل يعيش حاجة من دول والفعالية تناسب سنه وفرعه. مرة واحدة لكل عيلة، وبحد أقصى ${d.settings.weeklyMax} في الأسبوع، ومش بالليل.`)}>
        {!moments.length && d.suggested.length > 0 && !off && <button type="button" className="text-sm font-semibold text-indigo-700 underline" onClick={() => setMoments(d.suggested)}>{L('Use what suits this kind', 'اختار المناسب لنوعها')}</button>}
        <div className="grid gap-1 sm:grid-cols-2">
          {MOMENTS.map((k) => (
            <label key={k} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${moments.includes(k) ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200'}`}>
              <input type="checkbox" className="h-4 w-4" disabled={off || !d.settings.rules[k]} checked={moments.includes(k)} onChange={() => setMoments(toggle(moments, k))} />
              <span>{L(MOMENT_NAME[k].en, MOMENT_NAME[k].ar)}{!d.settings.rules[k] && <span className="text-xs text-slate-400"> · {L('off in the settings', 'مقفولة في الإعدادات')}</span>}</span>
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" disabled={off} checked={bar} onChange={(e) => setBar(e.target.checked)} /> {L('Show the «now» strip with a countdown before it', 'اعرض شريط «المهم دلوقتي» بعدّاد قبلها')}</label>
        <Save t={t} value={{ moments, bar }} />
      </Card>

      <Card title={L('Offers', 'العروض')} hint={L('A booking gets one offer only: the biggest. Empty = none.', 'الحجز بياخد عرض واحد بس: الأكبر. فاضي = مفيش.')}>
        <div className="grid grid-cols-2 gap-2">
          <Pct label={L('Early booking %', 'الحجز المبكر %')} value={o.earlyPct} off={off} set={(v) => setO({ ...o, earlyPct: v })} />
          <label className="block"><span className={lab}>{L('Until the end of', 'لحد آخر يوم')}</span><Input type="date" disabled={off} value={o.earlyUntil} onChange={(e) => setO({ ...o, earlyUntil: e.target.value })} /></label>
          <label className="block"><span className={lab}>{L('A friend’s invitation %', 'دعوة صاحب %')}</span><Input inputMode="numeric" disabled={off} value={o.friendPct} placeholder={L(`as the settings (${d.settings.friendPct})`, `زي الإعدادات (${d.settings.friendPct})`)} onChange={(e) => { const x = digits(e.target.value); setO({ ...o, friendPct: x === '' ? '' : String(Math.min(50, Number(x))) }) }} /></label>
          <Pct label={L('An old family coming back %', 'عيلة قديمة راجعة %')} value={o.winBackPct} off={off} set={(v) => setO({ ...o, winBackPct: v })} />
        </div>
        <Save t={t} value={{ earlyPct: Number(o.earlyPct) || 0, earlyUntil: o.earlyUntil || null, friendPct: o.friendPct === '' ? null : Number(o.friendPct), winBackPct: Number(o.winBackPct) || 0 }} />
      </Card>

      <Card title={L('Headline, hashtags, reel', 'العنوان والهاشتاجات والريل')}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label><span className={lab}>{L('Headline in Arabic', 'العنوان بالعربي')}</span><Input disabled={off} maxLength={90} value={h.headlineAr} placeholder={d.facts.titleAr} onChange={(e) => setH({ ...h, headlineAr: e.target.value })} /></label>
          <label><span className={lab}>{L('Headline in English', 'العنوان بالإنجليزي')}</span><Input dir="ltr" disabled={off} maxLength={90} value={h.headlineEn} placeholder={d.facts.titleEn} onChange={(e) => setH({ ...h, headlineEn: e.target.value })} /></label>
        </div>
        <label className="block"><span className={lab}>{L('More hashtags (a space between them)', 'هاشتاجات كمان (مسافة بينهم)')}</span><Input disabled={off} value={h.tags} onChange={(e) => setH({ ...h, tags: e.target.value })} /></label>
        <label className="block"><span className={lab}>{L('Reel idea (what to film)', 'فكرة الريل (نصوّر إيه)')}</span><textarea disabled={off} rows={3} maxLength={1500} value={h.reel} onChange={(e) => setH({ ...h, reel: e.target.value })} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm" /></label>
        <Save t={t} value={{ headlineAr: h.headlineAr, headlineEn: h.headlineEn, reel: h.reel, tags: h.tags.split(/\s+/).map((x) => x.replace(/^#+/, '').slice(0, 40)).filter(Boolean).slice(0, 15) }} />
      </Card>

      <Card title={L('Try a second version (A/B)', 'جرّب نسخة تانية (A/B)')} hint={L('Another headline or an offer, with its own links. The results tell you which one brings more bookings.', 'عنوان تاني أو عرض، بلينكات لوحدها. والنتايج بتقولك أنهي واحدة بتجيب حجوزات أكتر.')}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" disabled={off} checked={b.on} onChange={(e) => setB({ ...b, on: e.target.checked })} /> {L('On', 'شغّالة')}</label>
        {b.on && <div className="grid gap-2 sm:grid-cols-3">
          <label><span className={lab}>{L('Headline in Arabic', 'العنوان بالعربي')}</span><Input disabled={off} maxLength={90} value={b.headlineAr} onChange={(e) => setB({ ...b, headlineAr: e.target.value })} /></label>
          <label><span className={lab}>{L('Headline in English', 'العنوان بالإنجليزي')}</span><Input dir="ltr" disabled={off} maxLength={90} value={b.headlineEn} onChange={(e) => setB({ ...b, headlineEn: e.target.value })} /></label>
          <Pct label={L('Offer %', 'خصم %')} value={b.offerPct} off={off} set={(v) => setB({ ...b, offerPct: v })} />
        </div>}
        <Save t={t} value={{ versionB: { on: b.on, headlineAr: b.headlineAr, headlineEn: b.headlineEn, offerPct: Number(b.offerPct) || 0 } }} disabled={b.on && !b.headlineAr && !Number(b.offerPct)} />
      </Card>

      <Card title={L(`Photos of past events (${photos.length})`, `صور فعاليات فاتت (${photos.length})`)} hint={L('Only children whose family agreed. The first one goes on the designs; all of them on the event page. A family that takes its yes back: the photo disappears by itself.', 'الأطفال اللي عيلاتهم وافقت بس. أول صورة بتظهر في التصميمات، وكلهم في صفحة الفعالية. ولو عيلة رجعت في موافقتها الصورة بتختفي لوحدها.')}>
        {!d.photos.length ? <p className="text-sm text-slate-500">{L('No agreed photos from an event like this yet.', 'لسه مفيش صور بموافقة من فعالية زي دي.')}</p> : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {d.photos.map((p) => { const n = photos.indexOf(p.key); return (
              <button key={p.key} type="button" disabled={off || (n < 0 && photos.length >= 8)} aria-pressed={n >= 0} aria-label={L(`Photo from ${p.event.en}`, `صورة من ${p.event.ar}`)} onClick={() => setPhotos(toggle(photos, p.key))} className={`relative aspect-square overflow-hidden rounded-xl border-4 ${n >= 0 ? 'border-indigo-500' : 'border-transparent'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" src={`/api/events/${t.id}/marketing/photo?key=${encodeURIComponent(p.key)}`} alt="" className="h-full w-full object-cover" />
                {n >= 0 && <span className="absolute start-1 top-1 rounded-full bg-indigo-600 px-2 text-xs font-bold text-white">{n + 1}</span>}
              </button>) })}
          </div>
        )}
        {d.photos.length > 0 && <Save t={t} value={{ photos }} />}
      </Card>

      <Card title={L(`Families' words (${d.reviews.filter((r) => r.shown).length} shown)`, `رأي العيلات (${d.reviews.filter((r) => r.shown).length} ظاهر)`)} hint={L('4 or 5 out of 5, and the family agreed to show it. First name only.', '4 أو 5 من 5، والعيلة وافقت يظهر. بالاسم الأول بس.')}>
        {!d.reviews.length && <p className="text-sm text-slate-500">{L('Nothing yet. Families are asked after the event.', 'لسه مفيش. بنسأل العيلات بعد الفعالية.')}</p>}
        {d.reviews.map((r) => (
          <label key={r.id} className="flex items-start gap-2 rounded-xl bg-slate-50 p-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" disabled={off || busy} checked={r.shown} onChange={(e) => t.act({ words: { bookingId: r.id, show: e.target.checked } })} /><span><b>{r.name}</b> {'⭐'.repeat(r.rating)}<br />{r.note}</span></label>
        ))}
      </Card>

      <Card title={L('Questions on the page', 'الأسئلة في الصفحة')} hint={L('The usual ones (age, what to bring, pickup, cancelling) are answered by the system. Add what is special about this event.', 'الأسئلة المعتادة (السن، نجيب إيه، الاستلام، الإلغاء) السيستم بيرد عليها. ضيف اللي يخص الفعالية دي.')}>
        {faq.map((f, i) => (
          <div key={i} className="space-y-1 rounded-xl bg-slate-50 p-2">
            <div className="flex gap-2"><Input disabled={off} maxLength={200} value={f.qAr} placeholder={L('The question', 'السؤال')} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, qAr: e.target.value } : x)))} />{!off && <Button variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} onClick={() => setFaq(faq.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}</div>
            <textarea disabled={off} rows={2} maxLength={1000} value={f.aAr} placeholder={L('The answer', 'الإجابة')} onChange={(e) => setFaq(faq.map((x, j) => (j === i ? { ...x, aAr: e.target.value } : x)))} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm" />
          </div>
        ))}
        {!off && <div className="flex gap-2"><Button size="sm" variant="outline" disabled={faq.length >= 15} onClick={() => setFaq([...faq, { qAr: '', aAr: '' }])}>{L('Add a question', 'ضيف سؤال')}</Button><Save t={t} value={{ faq }} disabled={faq.some((f) => f.qAr.trim().length < 3 || !f.aAr.trim())} /></div>}
      </Card>

      {d.levels.length > 0 && (
        <Card title={L('A lesson opens for who came', 'درس يتفتح للي حضر')} hint={L('Our students of this level who came start this lesson early, when the event is closed.', 'طلابنا في المستوى ده اللي حضروا يبدأوا الدرس ده بدري، أول ما الفعالية تتقفل.')}>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={lab}>{L('Level', 'المستوى')}</span><select className={sel} disabled={off} value={lesson.levelId} onChange={(e) => setLesson({ ...lesson, levelId: e.target.value })}><option value="">{L('None', 'مفيش')}</option>{d.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
            <label><span className={lab}>{L('Lesson number', 'رقم الدرس')}</span><Input inputMode="numeric" disabled={off || !lesson.levelId} value={lesson.number} onChange={(e) => setLesson({ ...lesson, number: digits(e.target.value).slice(0, 3) })} /></label>
          </div>
          <Save t={t} value={{ lesson: lesson.levelId ? { levelId: lesson.levelId, number: Number(lesson.number) } : null }} disabled={!!lesson.levelId && !Number(lesson.number)} />
        </Card>
      )}
    </div>
  )
}
