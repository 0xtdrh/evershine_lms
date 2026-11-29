'use client'

/** S73 (owner 29/11): «lessons open little by little» for a recorded course — the course form part. lib/recorded/drip.ts. */

import { L } from '@/lib/i18n/client'
import { Input } from '@/components/ui/input'

export interface DripForm {
  mode: 'NONE' | 'EVERY_DAYS' | 'WEEKDAYS' | 'PER_WEEK' | 'DATES'
  everyDays: string; weekdays: number[]; perWeek: string; dates: string; firstOpen: string; releaseHour: string
  skipFridays: boolean; skipHolidays: boolean; cohortStart: string; aheadIfDone: boolean; closeAfterDays: string; notify: boolean
}
export const EMPTY_DRIP: DripForm = { mode: 'NONE', everyDays: '2', weekdays: [], perWeek: '2', dates: '', firstOpen: '1', releaseHour: '0', skipFridays: false, skipHolidays: true, cohortStart: '', aheadIfDone: true, closeAfterDays: '', notify: true }

/** The form → the setting the server cleans (null = no drip). */
export function dripPayload(f: DripForm) {
  if (f.mode === 'NONE') return null
  const n = (v: string) => (v === '' ? null : Number(v))
  return {
    mode: f.mode, everyDays: n(f.everyDays), weekdays: f.weekdays, perWeek: n(f.perWeek),
    dates: f.dates.split(/[\s,،]+/).map((d) => d.trim()).filter(Boolean), firstOpen: n(f.firstOpen), releaseHour: n(f.releaseHour),
    skipFridays: f.skipFridays, skipHolidays: f.skipHolidays, cohortStart: f.cohortStart || null, aheadIfDone: f.aheadIfDone, closeAfterDays: n(f.closeAfterDays), notify: f.notify,
  }
}

const DAYS: [number, string, string][] = [[6, 'Sat', 'السبت'], [0, 'Sun', 'الأحد'], [1, 'Mon', 'الاتنين'], [2, 'Tue', 'التلات'], [3, 'Wed', 'الأربع'], [4, 'Thu', 'الخميس'], [5, 'Fri', 'الجمعة']]

export function DripEditor({ value: f, onChange }: { value: DripForm; onChange: (v: DripForm) => void }) {
  const set = (p: Partial<DripForm>) => onChange({ ...f, ...p })
  const lab = 'block text-xs text-slate-500'
  return (
    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs">
      <p className="text-sm font-semibold text-indigo-900">{L('Lessons open little by little', 'فتح الدروس بالتدريج')}</p>
      <div className="flex flex-wrap gap-1">
        {([['NONE', 'All at once (as set above)', 'مرة واحدة (زي الإعداد فوق)'], ['EVERY_DAYS', 'Every N days', 'كل كام يوم'], ['WEEKDAYS', 'On weekdays', 'أيام في الأسبوع'], ['PER_WEEK', 'N a week', 'عدد في الأسبوع'], ['DATES', 'Fixed dates', 'تواريخ ثابتة']] as const).map(([m, en, ar]) => (
          <button key={m} type="button" onClick={() => set({ mode: m })} className={`min-h-8 rounded-full border px-3 ${f.mode === m ? 'border-indigo-500 bg-white font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>{L(en, ar)}</button>
        ))}
      </div>
      {f.mode !== 'NONE' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            {f.mode === 'EVERY_DAYS' && <label><span className={lab}>{L('Every (days)', 'كل (يوم)')}</span><Input type="number" min={1} max={60} className="h-9 w-20" value={f.everyDays} onChange={(e) => set({ everyDays: e.target.value })} /></label>}
            {f.mode === 'PER_WEEK' && <label><span className={lab}>{L('Lessons a week', 'دروس في الأسبوع')}</span><Input type="number" min={1} max={7} className="h-9 w-20" value={f.perWeek} onChange={(e) => set({ perWeek: e.target.value })} /></label>}
            <label><span className={lab}>{L('Open at once at the start', 'مفتوحين من الأول')}</span><Input type="number" min={0} max={50} className="h-9 w-20" value={f.firstOpen} onChange={(e) => set({ firstOpen: e.target.value })} /></label>
            <label><span className={lab}>{L('Hour (Cairo)', 'الساعة (القاهرة)')}</span><Input type="number" min={0} max={23} className="h-9 w-20" value={f.releaseHour} onChange={(e) => set({ releaseHour: e.target.value })} /></label>
            <label><span className={lab}>{L('Cohort: everyone starts on (empty = own start)', 'دفعة: الكل يبدأ يوم (فاضي = من يوم اشتراكه)')}</span><Input type="date" className="h-9" value={f.cohortStart} onChange={(e) => set({ cohortStart: e.target.value })} /></label>
            <label><span className={lab}>{L('A lesson closes after (days, empty = never)', 'الدرس يتقفل بعد (أيام، فاضي = لأ)')}</span><Input type="number" min={1} className="h-9 w-24" value={f.closeAfterDays} onChange={(e) => set({ closeAfterDays: e.target.value })} /></label>
          </div>
          {f.mode === 'WEEKDAYS' && (
            <div className="flex flex-wrap gap-1">{DAYS.map(([d, en, ar]) => <button key={d} type="button" onClick={() => set({ weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] })} className={`min-h-8 rounded-full border px-2 ${f.weekdays.includes(d) ? 'border-indigo-500 bg-white font-semibold' : 'border-slate-200 bg-white'}`}>{L(en, ar)}</button>)}</div>
          )}
          {f.mode === 'DATES' && <label className="block"><span className={lab}>{L('Dates, in order (YYYY-MM-DD, one per lesson after the first ones)', 'التواريخ بالترتيب (YYYY-MM-DD، تاريخ لكل درس بعد الأوائل)')}</span><textarea dir="ltr" className="h-16 w-full rounded-md border border-slate-200 bg-white p-1 font-mono" value={f.dates} onChange={(e) => set({ dates: e.target.value })} /></label>}
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.aheadIfDone} onChange={(e) => set({ aheadIfDone: e.target.checked })} /> {L('Finished the previous lesson → the next opens at once', 'خلّص الدرس اللي قبله ← اللي بعده يتفتح على طول')}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.skipFridays} onChange={(e) => set({ skipFridays: e.target.checked })} /> {L('Not on Fridays', 'مش يوم الجمعة')}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.skipHolidays} onChange={(e) => set({ skipHolidays: e.target.checked })} /> {L('Not on holidays', 'مش في الإجازات')}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.notify} onChange={(e) => set({ notify: e.target.checked })} /> {L('Tell the family when a lesson opens', 'بلّغ العيلة لما درس يتفتح')}</label>
          </div>
          <p className="text-slate-500">{L('The lesson conditions (finish / quiz / homework / video…) are set on each curriculum session and work together with this.', 'شروط الدرس (يخلّص / كويز / واجب / فيديو…) بتتحط في كل حصة في المنهج وبتشتغل مع ده.')}</p>
        </div>
      )}
    </div>
  )
}
