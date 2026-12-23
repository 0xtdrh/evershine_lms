'use client'

/**
 * Step 4 (owner 4/12): profitability of every group / branch / course / level / track / instructor / partner / teaching mode /
 * age / day-time / customer source. Each row opens to show its costs by item name and how its share was worked out
 * («6 h of 40 h = 15% of 8,000 = 1,200»). Branch managers see income only. Settings: how shared costs are split.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PieChart, Download, ChevronDown, ChevronUp, Settings2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { howText, type Line } from '@/lib/profit/rules'
import { MonthInput, monthName } from '@/components/ui/month-input'
import { cairoToday } from '@/lib/dates/cairo'

type Row = { key: string; label: string; branch: string | null; kind?: string; count: number; income: number; costs: number; profit: number; margin: number | null; perStudent: number | null; perSession: number | null; breakEven: number | null; flag: 'LOSS' | 'LOW' | 'OK'; lines: Line[]; students: number; sessions: number; hours: number; pricePerStudent: number | null }
type Settings = { methods: { branch: Basis; company: Basis }; lowMarginPct: number; companyCampusIds: string[]; companyCategoryKeys: string[]; defaultSessionMinutes: number; lossAlerts?: boolean; expensesReminderDay?: number }
type Basis = 'HOURS' | 'INCOME' | 'STUDENTS'
type Data = {
  month: string; dim: string; companyMoney: boolean; canEdit: boolean; settings: Settings | null
  totals: { income: number; costs?: number; teacherPay?: number; profit?: number; units: number; losing?: number }
  rows: Row[]; decisions: { key: string; label: string; why: 'LOSS_TWICE' | 'LOSS' | 'LOW' }[]
  trend: { months: { month: string; income: number; costs: number | null; profit: number | null }[]; forecast: { income: number | null; profit: number | null } } | null
}

const DIMS: [string, string, string][] = [
  ['group', 'Groups', 'الجروبات'], ['branch', 'Branches', 'الفروع'], ['course', 'Courses', 'الكورسات'], ['level', 'Levels', 'المستويات'],
  ['track', 'Tracks', 'المسارات'], ['instructor', 'Instructors', 'المدربين'], ['partner', 'Partners', 'الشركاء'], ['mode', 'Teaching mode', 'طريقة التدريس'],
  ['age', 'Age', 'السن'], ['daytime', 'Day & time', 'اليوم والوقت'], ['source', 'Customer source', 'مصدر العميل'], ['capacity', 'Rooms & seats', 'القاعات والكراسي'],
]
const KIND: Record<Line['kind'], [string, string]> = { TEACHER: ['Instructor pay', 'أجر المدرب'], PARTNER: ['Partner share', 'نصيب الشريك'], DIRECT: ['Direct', 'مباشر'], BRANCH: ['Branch share', 'من مصاريف الفرع'], COMPANY: ['Company share', 'من مصاريف الشركة'] }
const MODE: Record<string, [string, string]> = { BRANCH: ['In branch', 'في الفرع'], ONLINE: ['Online', 'أونلاين'], HYBRID: ['Hybrid', 'مختلط'], RECORDED: ['Recorded', 'مسجّل'], ONE_TO_ONE: ['One-to-One', 'One-to-One'], FEES: ['Extra fees', 'رسوم إضافية'], PARTNER: ['Partner contract', 'عقد شريك'] }
const DAYS: [string, string][] = [['Sun', 'الأحد'], ['Mon', 'الاتنين'], ['Tue', 'التلات'], ['Wed', 'الأربع'], ['Thu', 'الخميس'], ['Fri', 'الجمعة'], ['Sat', 'السبت']]
const PART: Record<string, [string, string]> = { AM: ['morning', 'صباحي'], NOON: ['afternoon', 'ضهر'], PM: ['evening', 'مسائي'] }
const BASIS: Record<Basis, [string, string]> = { HOURS: ['Room hours', 'ساعات القاعات'], INCOME: ['Income', 'الدخل'], STUDENTS: ['Students', 'عدد الطلاب'] }
const FLAG: Record<Row['flag'], string> = { LOSS: 'border-rose-200 bg-rose-50', LOW: 'border-amber-200 bg-amber-50', OK: 'border-slate-200 bg-white' }

const money = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 0 }))

function nameOf(dim: string, label: string) {
  if (label === '—') return L('Not set', 'مش محدد')
  if (dim === 'mode') return MODE[label] ? L(MODE[label][0], MODE[label][1]) : label
  if (dim === 'daytime') {
    const [d, p] = label.split(':')
    const day = DAYS[Number(d)]
    return day && PART[p] ? L(`${day[0]} ${PART[p][0]}`, `${day[1]} ${PART[p][1]}`) : label
  }
  if (dim === 'age') return L(`${label} years`, `${label} سنة`)
  return label
}

export default function ProfitabilityPage() {
  const { locale } = useI18n()
  const lang = locale === 'ar' ? 'ar' : 'en'
  const qc = useQueryClient()
  const [month, setMonth] = useState('')
  const [dim, setDim] = useState('group')
  const [open, setOpen] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const qs = `?dim=${dim}&lang=${lang}&trend=1${month ? `&month=${month}` : ''}`
  const cap = dim === 'capacity'
  const { data, error, isLoading } = useQuery({ queryKey: ['profitability', qs], queryFn: () => fetchApi<Data>(`/api/profitability${qs}`), retry: false, enabled: !cap })
  if ((error as { status?: number } | null)?.status === 403) return <AccessDenied title={L('Profitability', 'الربحية')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const cm = data?.companyMoney

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><PieChart className="h-5 w-5 text-indigo-600" /> {L('Profitability', 'الربحية')}</h1>
          <p className="text-sm text-slate-500">{cap
            ? L('How full the rooms and the groups are, and the income empty seats could still bring.', 'القاعات والجروبات مليانة قد إيه، والكراسي الفاضية ممكن تجيب كام.')
            : cm
            ? L('Income − instructor pay − partner share − a share of the branch and company costs. Open a row to see every cost.', 'الدخل − أجر المدرب − نصيب الشريك − نصيبه من مصاريف الفرع والشركة. افتح أي سطر تشوف كل المصاريف.')
            : L('Income of your branch by group, course and more.', 'دخل فرعك حسب الجروب والكورس وغيرهم.')}</p>
          <p className="text-xs text-slate-500">{L('Value of a student over his whole time and cost of a new student per ad source: ', 'قيمة الطالب على طول مدته وتكلفة الطالب الجديد لكل مصدر إعلان: ')}<a href="/dashboard/business-growth" className="font-semibold text-indigo-700 underline">{L('Business growth', 'تطور البزنس')}</a></p>
        </div>
        {!cap && <><MonthInput value={month || data?.month || ''} max={cairoToday().slice(0, 7)} onChange={setMonth} className="min-h-10 w-40 rounded-xl" />
        <a href={`/api/profitability${qs}&format=xlsx`} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-700"><Download className="h-4 w-4" /> Excel</a></>}
        {data?.canEdit && <button type="button" onClick={() => setShowSettings((v) => !v)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-700"><Settings2 className="h-4 w-4" /> {L('How costs are split', 'طريقة توزيع المصاريف')}</button>}
      </div>

      {!cap && <RiskNow />}

      {showSettings && data?.settings && <SettingsCard s={data.settings} onSaved={() => { setShowSettings(false); qc.invalidateQueries({ queryKey: ['profitability'] }) }} />}

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {DIMS.map(([k, en, ar]) => (
          <button key={k} type="button" role="tab" aria-selected={dim === k} onClick={() => { setDim(k); setOpen(null) }} className={`min-h-10 shrink-0 rounded-full border px-3 text-sm ${dim === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700'}`}>{L(en, ar)}</button>
        ))}
      </div>

      {cap ? <CapacityView lang={lang} /> : (<>
      {isLoading && <p className="text-sm text-slate-500">{L('Working it out…', 'بيحسب…')}</p>}

      {data && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="profit-totals">
          <Stat label={L('Income', 'الدخل')} value={money(data.totals.income)} />
          {cm && <Stat label={L('Costs', 'المصاريف')} value={money(data.totals.costs)} />}
          {cm && <Stat label={L('Profit', 'الربح')} value={money(data.totals.profit)} tone={(data.totals.profit ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'} />}
          {cm && <Stat label={L('Instructor pay of income', 'أجر المدربين من الدخل')} value={data.totals.income > 0 ? `${Math.round(((data.totals.teacherPay ?? 0) / data.totals.income) * 100)}%` : '—'} />}
          {!cm && <Stat label={L('Groups / items', 'جروبات / بنود')} value={String(data.totals.units)} />}
        </div>
      )}

      {data?.trend && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">{L('Last 6 months', 'آخر 6 شهور')}</h2>
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-7" data-testid="profit-trend">
            {data.trend.months.map((m) => (
              <div key={m.month} className="rounded-xl bg-slate-50 p-2 text-center">
                <p className="text-xs text-slate-500" title={m.month}>{monthName(m.month, locale === 'ar')}</p>
                <p className="font-semibold text-slate-800">{money(cm ? m.profit : m.income)}</p>
              </div>
            ))}
            <div className="rounded-xl border border-dashed border-indigo-300 p-2 text-center">
              <p className="text-xs text-indigo-600">{L('Next month (guess)', 'الشهر الجاي (توقّع)')}</p>
              <p className="font-semibold text-indigo-800">{money(cm ? data.trend.forecast.profit : data.trend.forecast.income)}</p>
            </div>
          </div>
          <p className="mt-1 text-xs text-slate-400">{cm ? L('Profit per month.', 'الربح كل شهر.') : L('Income per month.', 'الدخل كل شهر.')}</p>
        </section>
      )}

      {cm && !!data?.decisions.length && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm" data-testid="profit-decisions">
          <h2 className="mb-1 text-sm font-semibold text-rose-900">{L('Needs a decision', 'محتاج قرار')}</h2>
          <ul className="space-y-1">
            {data.decisions.map((d) => (
              <li key={d.key} className="text-rose-900">• {d.label} — {d.why === 'LOSS_TWICE' ? L('losing for 2 months in a row', 'بيخسر شهرين ورا بعض') : d.why === 'LOSS' ? L('losing this month', 'بيخسر الشهر ده') : L('margin under the limit', 'الهامش أقل من الحد')}</li>
            ))}
          </ul>
        </section>
      )}

      {data && !data.rows.length && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('Nothing in this month yet.', 'مفيش حاجة في الشهر ده لسه.')}</p>}

      <div className="space-y-2" data-testid="profit-rows">
        {data?.rows.map((r) => {
          const isOpen = open === r.key
          return (
            <section key={r.key} className={`rounded-2xl border p-3 text-sm ${cm ? FLAG[r.flag] : 'border-slate-200 bg-white'}`}>
              <button type="button" onClick={() => setOpen(isOpen ? null : r.key)} className="flex w-full items-center gap-2 text-start" aria-expanded={isOpen}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-slate-900">{dim === 'group' ? (r.kind === 'GROUP' ? r.label : r.label) : nameOf(dim, r.label)}</p>
                  <p className="text-xs text-slate-500">
                    {[r.branch, dim !== 'group' ? L(`${r.count} item(s)`, `${r.count} بند`) : null, r.students ? L(`${r.students} student(s)`, arCount(r.students, AR_NOUN.student)) : null, r.sessions ? L(`${r.sessions} session(s)`, arCount(r.sessions, AR_NOUN.session)) : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="text-end">
                  <p className="text-xs text-slate-500">{L('Income', 'الدخل')} {money(r.income)}</p>
                  {cm && <p className={`font-bold ${r.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(r.profit)}{r.margin != null ? ` · ${r.margin}%` : ''}</p>}
                </div>
                {cm && (isOpen ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />)}
              </button>
              {cm && isOpen && (
                <div className="mt-2 space-y-2 border-t border-slate-200 pt-2" data-testid="profit-lines">
                  {!r.lines.length && <p className="text-xs text-slate-500">{L('No costs.', 'مفيش مصاريف.')}</p>}
                  <ul className="space-y-1">
                    {r.lines.map((l, i) => (
                      <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                        {l.kind !== 'TEACHER' && l.kind !== 'PARTNER' && <span className="text-xs text-slate-500">{L(KIND[l.kind][0], KIND[l.kind][1])}</span>}
                        <span className="flex-1 font-medium text-slate-800">{l.kind === 'TEACHER' || l.kind === 'PARTNER' ? L(KIND[l.kind][0], KIND[l.kind][1]) : l.label}</span>
                        <span className="font-semibold text-slate-900">{money(l.amount)}</span>
                        {l.how && <span className="w-full text-xs text-slate-500">{howText(l, lang)}</span>}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-600">
                    {L('Costs', 'المصاريف')} {money(r.costs)}
                    {r.perStudent != null ? ` · ${L('profit per student', 'الربح لكل طالب')} ${money(r.perStudent)}` : ''}
                    {r.perSession != null ? ` · ${L('per session', 'لكل حصة')} ${money(r.perSession)}` : ''}
                    {r.income > 0 ? ` · ${L('instructor pay', 'أجر المدرب')} ${Math.round((r.lines.filter((l) => l.kind === 'TEACHER').reduce((a, l) => a + l.amount, 0) / r.income) * 100)}%` : ''}
                  </p>
                  {r.breakEven != null && <p className="text-xs font-semibold text-slate-700">{L(`Break-even: ${r.breakEven} student(s)`, `نقطة التعادل: ${arCount(r.breakEven, AR_NOUN.student)}`)}</p>}
                  {dim === 'group' && r.kind === 'GROUP' && <WhatIf r={r} />}
                </div>
              )}
            </section>
          )
        })}
      </div>
      </>)}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`text-lg font-bold ${tone ?? 'text-slate-900'}`}>{value}</p>
    </div>
  )
}

/** «What if»: change the price or the number of students (costs stay the same). */
function WhatIf({ r }: { r: Row }) {
  const basePrice = r.pricePerStudent ?? (r.students > 0 ? Math.round(r.income / r.students) : 0)
  const [students, setStudents] = useState(r.students)
  const [price, setPrice] = useState(basePrice)
  const income = students * price
  const profit = income - r.costs
  return (
    <div className="rounded-xl bg-white/70 p-2" data-testid="profit-whatif">
      <p className="mb-1 text-xs font-semibold text-slate-700">{L('What if…', 'لو…')}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1">{L('Students', 'الطلاب')} <input type="number" min={0} value={students} onChange={(e) => setStudents(Math.max(0, Number(e.target.value) || 0))} className="h-9 w-16 rounded-lg border border-slate-200 px-1" /></label>
        <label className="flex items-center gap-1">{L('Price', 'السعر')} <input type="number" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} className="h-9 w-20 rounded-lg border border-slate-200 px-1" /></label>
        <span className={`font-bold ${profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{L('Profit', 'الربح')} {money(profit)}{income > 0 ? ` · ${Math.round((profit / income) * 100)}%` : ''}</span>
      </div>
    </div>
  )
}

function SettingsCard({ s, onSaved }: { s: Settings; onSaved: () => void }) {
  const [v, setV] = useState<Settings>(s)
  const { data: campuses = [] } = useQuery({ queryKey: ['profit-campuses'], queryFn: () => fetchApi<{ id: string; name: string }[]>('/api/campuses') })
  const { data: cats = [] } = useQuery({ queryKey: ['expense-categories'], queryFn: () => fetchApi<{ id: string; key: string; nameEn: string; nameAr: string }[]>('/api/expense-categories?all=1') })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/profitability/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const toggle = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
  return (
    <section className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm" data-testid="profit-settings">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1"><span className="text-xs text-slate-600">{L('Branch costs (rent, power…) are split by', 'مصاريف الفرع (إيجار، كهربا…) تتوزع حسب')}</span>
          <select value={v.methods.branch} onChange={(e) => setV({ ...v, methods: { ...v.methods, branch: e.target.value as Basis } })} className="min-h-10 w-full rounded-xl border border-slate-200 px-2">
            {(Object.keys(BASIS) as Basis[]).map((b) => <option key={b} value={b}>{L(BASIS[b][0], BASIS[b][1])}</option>)}
          </select></label>
        <label className="space-y-1"><span className="text-xs text-slate-600">{L('Company costs (admin, ads…) are split by', 'مصاريف الشركة (الإدارة، الإعلانات…) تتوزع حسب')}</span>
          <select value={v.methods.company} onChange={(e) => setV({ ...v, methods: { ...v.methods, company: e.target.value as Basis } })} className="min-h-10 w-full rounded-xl border border-slate-200 px-2">
            {(Object.keys(BASIS) as Basis[]).map((b) => <option key={b} value={b}>{L(BASIS[b][0], BASIS[b][1])}</option>)}
          </select></label>
        <label className="space-y-1"><span className="text-xs text-slate-600">{L('Margin under this % is yellow', 'الهامش الأقل من النسبة دي يبقى أصفر')}</span>
          <input type="number" min={0} max={90} value={v.lowMarginPct} onChange={(e) => setV({ ...v, lowMarginPct: Number(e.target.value) || 0 })} className="min-h-10 w-full rounded-xl border border-slate-200 px-2" /></label>
        <label className="space-y-1"><span className="text-xs text-slate-600">{L('Session length when a group has none (minutes)', 'مدة الحصة لو الجروب مالوش مدة (دقيقة)')}</span>
          <input type="number" min={15} max={600} value={v.defaultSessionMinutes} onChange={(e) => setV({ ...v, defaultSessionMinutes: Number(e.target.value) || 90 })} className="min-h-10 w-full rounded-xl border border-slate-200 px-2" /></label>
      </div>
      <div>
        <p className="text-xs text-slate-600">{L('Head-office places — their expenses are company costs', 'أماكن الإدارة — مصاريفها تتحسب مصاريف شركة')}</p>
        <div className="mt-1 flex flex-wrap gap-1">{campuses.map((c) => (
          <button key={c.id} type="button" onClick={() => setV({ ...v, companyCampusIds: toggle(v.companyCampusIds, c.id) })} className={`min-h-9 rounded-full border px-3 text-xs ${v.companyCampusIds.includes(c.id) ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{c.name}</button>
        ))}</div>
      </div>
      <div>
        <p className="text-xs text-slate-600">{L('Expense items that are always company costs (ads, system…)', 'بنود مصاريف دايماً مصاريف شركة (إعلانات، سيستم…)')}</p>
        <div className="mt-1 flex flex-wrap gap-1">{cats.map((c) => (
          <button key={c.id} type="button" onClick={() => setV({ ...v, companyCategoryKeys: toggle(v.companyCategoryKeys, c.key) })} className={`min-h-9 rounded-full border px-3 text-xs ${v.companyCategoryKeys.includes(c.key) ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(c.nameEn, c.nameAr)}</button>
        ))}</div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2" data-testid="loss-settings">
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-indigo-700" checked={v.lossAlerts !== false} onChange={(e) => setV({ ...v, lossAlerts: e.target.checked })} />
          <span>{L('Warn when a group will lose (daily check, «open it anyway» with a manager)', 'نبّه لما جروب هيخسر (فحص يومي، و«افتحه برضه» بموافقة المدير)')}</span></label>
        <label className="space-y-1"><span className="text-xs text-slate-600">{L('Remind to record the branch expenses on day', 'فكّر بتسجيل مصاريف الفرع يوم')}</span>
          <input type="number" min={1} max={28} value={v.expensesReminderDay ?? 3} onChange={(e) => setV({ ...v, expensesReminderDay: Math.min(28, Math.max(1, Number(e.target.value) || 3)) })} className="min-h-10 w-full rounded-xl border border-slate-200 px-2" /></label>
      </div>
      <p className="text-xs text-slate-500">{L('Who gets the warning: Settings → Notifications → «Group may lose money» (default: the owner + the branch manager).', 'مين يستلم التنبيه: الإعدادات ← الإشعارات ← «جروب ممكن يخسر» (الافتراضي: المالك + مدير الفرع).')} <a href="/dashboard/admin/notifications" className="font-semibold text-indigo-700 underline">{L('Open', 'افتح')}</a></p>
      <p className="text-xs text-slate-500">{L('Instructor pay and partner shares always go on their own group. A branch cost with no group that month goes to the company.', 'أجر المدرب ونصيب الشريك دايماً على الجروب نفسه. مصاريف فرع مالوش جروبات الشهر ده بتروح على الشركة.')}</p>
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="min-h-10 rounded-xl bg-indigo-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
    </section>
  )
}

type Cap = {
  workHours: { days: number[]; from: number; to: number }
  places: {
    id: string; name: string; roomMode: string
    use: { open: number[]; booked: number[]; peak: number[]; rooms: number[]; openWeek: number; bookedWeek: number; usePct: number | null; fullDays: number[]; quietDays: number[] } | null
    seats: { groups: number; unknown: number; seats: number; filled: number; empty: number; fillPct: number | null; missed: number }
    groups: { groupId: string; label: string; seats: number | null; students: number; empty: number | null; fillPct: number | null; price: number | null; missed: number | null; weekly: number }[]
  }[]
}

/** Rooms & seats: room hours booked of open, full / quiet days, empty seats and the income they could still bring. */
function CapacityView({ lang }: { lang: 'en' | 'ar' }) {
  const { data, isLoading } = useQuery({ queryKey: ['profit-capacity'], queryFn: () => fetchApi<Cap>('/api/profitability/capacity'), retry: false })
  const day = (d: number) => (lang === 'ar' ? DAYS[d][1] : DAYS[d][0])
  if (isLoading) return <p className="text-sm text-slate-500">{L('Working it out…', 'بيحسب…')}</p>
  if (!data?.places.length) return <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('No running groups.', 'مفيش جروبات شغالة.')}</p>
  return (
    <div className="space-y-3" data-testid="capacity">
      <p className="text-xs text-slate-500">{L(`Open hours = rooms × working hours (${data.workHours.from}:00–${data.workHours.to}:00, from the CRM setting). Rooms are set on each branch page.`, `الساعات المتاحة = عدد القاعات × ساعات العمل (${data.workHours.from}:00–${data.workHours.to}:00، من إعداد الـ CRM). القاعات بتتظبط من صفحة كل فرع.`)}</p>
      {data.places.map((p) => (
        <section key={p.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <h2 className="text-sm font-bold text-slate-900">{p.name}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={L('Rooms used', 'استغلال القاعات')} value={p.use?.usePct != null ? `${p.use.usePct}%` : '—'} />
            <Stat label={L('Hours a week', 'ساعات في الأسبوع')} value={p.use ? `${p.use.bookedWeek} / ${p.use.openWeek}` : '—'} />
            <Stat label={L('Seats filled', 'الكراسي المليانة')} value={p.seats.fillPct != null ? `${p.seats.fillPct}% (${p.seats.filled}/${p.seats.seats})` : '—'} />
            <Stat label={L('Empty seats a month', 'الكراسي الفاضية في الشهر')} value={money(p.seats.missed)} tone="text-amber-700" />
          </div>
          {!p.use && <p className="text-xs text-amber-700">{L('Rooms are not set for this place — set them on the branch page to see the %.', 'القاعات مش متظبطة للمكان ده — ظبّطها من صفحة الفرع عشان تظهر النسبة.')}</p>}
          {p.use && (
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {[6, 0, 1, 2, 3, 4, 5].map((d) => {
                const u = p.use!.open[d] > 0 ? Math.round((p.use!.booked[d] / p.use!.open[d]) * 100) : null
                const full = p.use!.fullDays.includes(d)
                return (
                  <div key={d} className={`rounded-lg p-1 ${u == null ? 'bg-slate-50 text-slate-400' : full ? 'bg-rose-100 text-rose-800' : u < 30 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
                    <p>{day(d)}</p><p className="font-bold">{u == null ? '—' : `${u}%`}</p>
                  </div>
                )
              })}
            </div>
          )}
          {p.use && (!!p.use.fullDays.length || !!p.use.quietDays.length) && (
            <p className="text-xs text-slate-600">
              {p.use.fullDays.length ? L(`Full at the busiest hour: ${p.use.fullDays.map(day).join(', ')}. `, `مليانة في أزحم ساعة: ${p.use.fullDays.map(day).join('، ')}. `) : ''}
              {p.use.quietDays.length ? L(`Quiet (under 30%): ${p.use.quietDays.map(day).join(', ')} — room for new groups.`, `هادية (أقل من 30%): ${p.use.quietDays.map(day).join('، ')} — فيها مكان لجروبات جديدة.`) : ''}
            </p>
          )}
          <ul className="divide-y divide-slate-100">
            {p.groups.slice(0, 30).map((g) => (
              <li key={g.groupId} className="flex items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate">{g.label}</span>
                <span className="text-xs text-slate-500">{g.seats != null ? `${g.students}/${g.seats}` : L(`${g.students} · no limit`, `${g.students} · من غير حد`)}</span>
                {g.missed ? <span className="text-xs font-semibold text-amber-700">{L(`${g.empty} empty · ${money(g.missed)}`, `${g.empty} فاضي · ${money(g.missed)}`)}</span> : null}
              </li>
            ))}
          </ul>
          {p.seats.unknown > 0 && <p className="text-xs text-slate-400">{L(`${p.seats.unknown} group(s) have no limit and no room — not counted in seats.`, `${arCount(p.seats.unknown, AR_NOUN.group)} مالهمش حد ولا قاعة — مش محسوبين في الكراسي.`)}</p>}
        </section>
      ))}
    </div>
  )
}

type Risk = { groups: { id: string; name: string; flag: 'LOSS' | 'LOW'; students: number; breakEven: number | null }[] }
/** S1720 / S1724 (owner 21/12): the groups red / yellow NOW (daily check) — before the month ends, not after it. */
function RiskNow() {
  const { data } = useQuery({ queryKey: ['profit-risk'], queryFn: () => fetchApi<Risk>('/api/profitability/risk'), retry: false })
  if (!data?.groups.length) return null
  return (
    <section id="risk" className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/60 p-3 text-sm" data-testid="profit-risk">
      <h2 className="font-bold text-rose-900">{L(`Groups that may lose now (${data.groups.length})`, `جروبات ممكن تخسر دلوقتي (${data.groups.length})`)}</h2>
      <ul className="divide-y divide-rose-100">
        {data.groups.slice(0, 20).map((g) => (
          <li key={g.id} className="flex items-center gap-2 py-1.5">
            <span>{g.flag === 'LOSS' ? '🔴' : '🟡'}</span>
            <a href={`/dashboard/groups?group=${g.id}`} className="min-w-0 flex-1 truncate font-medium text-slate-800 underline">{g.name}</a>
            <span className="text-xs text-slate-600">{g.breakEven != null ? L(`${g.students} of ${g.breakEven} needed`, `${g.students} من ${g.breakEven} مطلوبين`) : L(`${g.students} · no number covers it`, `${g.students} · مفيش عدد يغطيه`)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
