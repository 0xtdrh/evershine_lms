'use client'

/** The controls of a course page: where and when it shows, badge, button, other ages, price, and the order of its sections. */
import type { ReactNode } from 'react'
import { L } from '@/lib/i18n/client'
import { ACCOUNT_ONLY_SECTIONS, SECTION_LABEL, sectionOn, type SectionKey, type Sections } from '@/lib/site/courses'
import { BADGE_TEXT, BADGES, moveSection, orderSections, type CourseControl, type CoursePage } from '@/lib/site/course-page'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Field, field, Panel } from './parts'

function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled: boolean }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-1 text-sm">
      <span><span className="block font-semibold text-slate-800">{label}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
      <input type="checkbox" role="switch" aria-checked={on} className="h-6 w-6 shrink-0" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function Choice<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([k, text]) => <button key={k} type="button" role="radio" aria-checked={value === k} disabled={disabled} onClick={() => onChange(k)} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${value === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{text}</button>)}
    </div>
  )
}

export function PageControl({ page, setPage, defaults, disabled, children }: { page: CoursePage; setPage: (p: CoursePage) => void; defaults: Record<SectionKey, boolean>; disabled: boolean; children?: ReactNode }) {
  const c = page.control
  const set = (v: Partial<CourseControl>) => setPage({ ...page, control: { ...c, ...v } })
  const order = orderSections(c.order)
  const toggle = (k: SectionKey, show: boolean) => setPage({ ...page, sections: { ...page.sections, [k]: { ...(page.sections[k] ?? {}), show } } as Sections })
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">
        <Panel title={L('Where and when', 'تظهر فين وإمتى')}>
          <Switch on={c.website} disabled={disabled} onChange={(website) => set({ website })} label={L('Show it on the website', 'تظهر في الموقع')} hint={L('Off = only families with an account see it.', 'مقفول = الأهالي اللي ليهم حساب بس يشوفوها.')} />
          <Field label={L('Show it from', 'تظهر من يوم')} hint={L('Empty = as soon as you publish.', 'فاضي = أول ما تنشر.')}><input type="date" className={field} disabled={disabled} value={c.showFrom ?? ''} onChange={(e) => set({ showFrom: e.target.value || null })} /></Field>
        </Panel>
        <Panel title={L('The main button', 'الزرار الأساسي')}>
          <Choice label={L('The main button', 'الزرار الأساسي')} disabled={disabled} value={c.button} onChange={(button) => set({ button })} options={[['BOOK', L('Book', 'احجز')], ['INTEREST', L('Tell me when it opens', 'سجّل اهتمامك')], ['CLOSED', L('Closed for now', 'مقفول دلوقتي')]]} />
        </Panel>
        <Panel title={L('Badge on the photo', 'شارة على الصورة')}>
          <Choice label={L('Badge on the photo', 'شارة على الصورة')} disabled={disabled} value={c.badge} onChange={(badge) => set({ badge })} options={BADGES.map((b) => [b, b === 'NONE' ? L('None', 'من غير') : L(BADGE_TEXT[b].en, BADGE_TEXT[b].ar)])} />
        </Panel>
        <Panel title={L('A child of another age', 'طفل سنه مش مناسب')}>
          <Choice label={L('A child of another age', 'طفل سنه مش مناسب')} disabled={disabled} value={c.otherAge} onChange={(otherAge) => set({ otherAge })} options={[['DEFAULT', L('As the general setting', 'زي الإعداد العام')], ['LOCKED', L('Sees it locked', 'يشوفه مقفول')], ['HIDDEN', L('Does not see it', 'مايشوفهوش')]]} />
        </Panel>
        <Panel title={L('Price', 'السعر')}>
          <Switch on={c.familyPrice} disabled={disabled} onChange={(familyPrice) => set({ familyPrice })} label={L('Families see the price on the course page', 'الأهالي يشوفوا السعر في صفحة الكورس')} hint={L('Off = it shows only when they choose a time to book. The website never shows a price.', 'مقفول = يظهر وهم بيختاروا الميعاد بس. الموقع مابيعرضش أسعار خالص.')} />
        </Panel>
        <Panel title={L('Recorded version', 'نسخة مسجّلة')}>
          <Switch on={c.recordedSoon} disabled={disabled} onChange={(recordedSoon) => set({ recordedSoon })} label={L('We will make it recorded soon', 'هنعمله مسجّل قريب')} hint={L('On = families see «Recorded: soon» on the course card until the recorded course opens.', 'مفتوح = الأهالي يشوفوا «مسجّل: قريبًا» على كارت الكورس لحد ما المسجّل يفتح.')} />
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel title={L('Sections of the page and their order', 'أقسام الصفحة وترتيبها')}>
          <ul className="divide-y divide-slate-100">
            {order.filter((k) => !ACCOUNT_ONLY_SECTIONS.includes(k)).map((k, i, shown) => {
              const label = L(SECTION_LABEL[k].en, SECTION_LABEL[k].ar)
              // two neighbours on the screen change places (hidden ones between them do not count)
              const swap = (by: -1 | 1) => { const other = shown[i + by]; let next = order; while (next.indexOf(k) !== order.indexOf(other)) { const m = moveSection(next, k, by); if (m === next) break; next = m } set({ order: next }) }
              return (
                <li key={k} className="flex items-center gap-1 py-1 text-sm">
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" className="h-5 w-5" disabled={disabled} checked={sectionOn(k, page.sections, defaults)} onChange={(e) => toggle(k, e.target.checked)} /><span className="font-semibold text-slate-800">{label}</span></label>
                  <button type="button" aria-label={L(`Move ${label} up`, `ارفع ${label}`)} disabled={disabled || i === 0} onClick={() => swap(-1)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label={L(`Move ${label} down`, `نزّل ${label}`)} disabled={disabled || i === shown.length - 1} onClick={() => swap(1)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                </li>
              )
            })}
          </ul>
        </Panel>
        {children}
      </div>
    </div>
  )
}
