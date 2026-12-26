'use client'

/** S2746: the drafts and the open packages side by side with what they cost and leave. The numbers here can be played with; nothing is saved. */
import { useState } from 'react'
import { L } from '@/lib/i18n/client'
import { Input } from '@/components/ui/input'
import { compareMaths, featureText, READY, type FamilyPackageSettings } from '@/lib/family-packages/rules'
import type { PackageRow } from '@/lib/family-packages/engine'
import { packageName, TONE } from './PackagePick'

const LABELS = Object.fromEntries(READY.map((r) => [r.key, r])) as Record<string, (typeof READY)[number] | undefined>

export function PackageCompare({ rows, settings }: { rows: PackageRow[]; settings: FamilyPackageSettings }) {
  const [group, setGroup] = useState(String(settings.compareGroup)), [pay, setPay] = useState(String(settings.compareInstructor)), [months, setMonths] = useState('3')
  const [price, setPrice] = useState<Record<string, string>>({})
  const [off, setOff] = useState<string[]>([])
  const shown = rows.filter((r) => !off.includes(r.id))
  const maths = shown.map((p) => compareMaths({ monthly: Number(price[p.id] ?? p.monthly) || 0, months: Math.max(1, Number(months) || 1), levelPct: p.levelPct, features: p.features, group: Math.max(1, Number(group) || 1), instructorMonth: Number(pay) || 0 }))
  const best = maths.length > 1 ? Math.max(...maths.map((m) => m.groupProfit)) : null
  const money = (v: number | null, strong = false) => (v === null ? '—' : <span dir="ltr" className={`${strong ? 'font-bold' : ''} ${v < 0 ? 'text-rose-700' : ''}`}>{Math.round(v).toLocaleString('en-US')}</span>)
  const line = (title: string, cell: (i: number) => React.ReactNode) => <tr key={title} className="border-t border-slate-100"><th scope="row" className="sticky start-0 bg-white p-2 text-start text-xs font-medium text-slate-600">{title}</th>{shown.map((p, i) => <td key={p.id} className="p-2 text-center text-sm text-slate-900">{cell(i)}</td>)}</tr>
  const keys = [...new Map(shown.flatMap((p) => p.features).filter((f) => f.key !== 'FREE').map((f) => [f.key, f.key])).values()]
  if (!rows.length) return null
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-slate-600">{L('Children in a group (when the package has no limit)', 'أطفال في الجروب (لو الباقة مالهاش حد)')}<Input dir="ltr" type="number" inputMode="numeric" value={group} onChange={(e) => setGroup(e.target.value)} /></label>
        <label className="space-y-1 text-xs text-slate-600">{L('Instructor for the group a month (EGP)', 'أجر المدرب للجروب في الشهر (ج.م)')}<Input dir="ltr" type="number" inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} /></label>
        <label className="space-y-1 text-xs text-slate-600">{L('Months of the level', 'شهور المستوى')}<Input dir="ltr" type="number" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-2">{rows.map((p) => <button key={p.id} type="button" aria-pressed={!off.includes(p.id)} onClick={() => setOff((o) => (o.includes(p.id) ? o.filter((x) => x !== p.id) : [...o, p.id]))} className={`min-h-9 rounded-full border px-3 text-xs ${off.includes(p.id) ? 'border-slate-200 text-slate-500' : 'border-slate-800 font-semibold text-slate-900'}`}>{packageName(p)}</button>)}</div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[420px]" data-testid="package-compare">
          <thead><tr><td className="sticky start-0 bg-white" />{shown.map((p) => <th key={p.id} scope="col" className="p-2"><span className={`block rounded-xl border p-2 text-sm font-bold text-slate-900 ${TONE[p.color]}`}>{packageName(p)}<span className="block text-xs font-normal text-slate-600">{p.status === 'DRAFT' ? L('draft', 'مسودة') : p.status === 'CLOSED' ? L('closed', 'مقفولة') : L('open', 'مفتوحة')}</span></span></th>)}</tr></thead>
          <tbody>
            {line(L('Price a month (try another)', 'السعر في الشهر (جرّب غيره)'), (i) => <Input dir="ltr" type="number" inputMode="decimal" className="mx-auto w-24 text-center" aria-label={packageName(shown[i])} value={price[shown[i].id] ?? String(shown[i].monthly)} onChange={(e) => setPrice({ ...price, [shown[i].id]: e.target.value })} />)}
            {line(L('Whole level at once', 'المستوى كله مرة واحدة'), (i) => money(maths[i].level))}
            {keys.map((k) => line(L(...((r) => [r?.en ?? k, r?.ar ?? k] as [string, string])(LABELS[k])), (i) => { const f = shown[i].features.find((x) => x.key === k); return f ? <span className="text-xs">{L(featureText(f).en, featureText(f).ar)}</span> : '—' }))}
            {line(L('Your own features', 'مميزات من عندك'), (i) => <span className="text-xs">{shown[i].features.filter((f) => f.key === 'FREE').map((f) => L(featureText(f).en, featureText(f).ar)).join(' · ') || '—'}</span>)}
            {line(L('Children counted', 'عدد الأطفال المحسوب'), (i) => maths[i].size)}
            {line(L('Features cost per child', 'تكلفة المميزات للطفل'), (i) => money(maths[i].extras))}
            {line(L('Instructor per child', 'نصيب الطفل من أجر المدرب'), (i) => money(maths[i].instructor))}
            {line(L('Left per child a month', 'الباقي من الطفل في الشهر'), (i) => money(maths[i].profit, true))}
            {line(L('Left per group a month', 'الباقي من الجروب في الشهر'), (i) => <>{money(maths[i].groupProfit, true)}{best !== null && maths[i].groupProfit === best && <span className="ms-1 rounded-full bg-emerald-50 px-2 text-xs text-emerald-800">{L('highest', 'الأعلى')}</span>}</>)}
            {line(L('Left per child when the level is paid at once', 'الباقي من الطفل لو دفع المستوى كله (في الشهر)'), (i) => money(maths[i].levelProfitMonth))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">{L('Trying numbers here changes nothing. Rent and other expenses are not counted.', 'تجربة الأرقام هنا مش بتغيّر حاجة. الإيجار وباقي المصاريف مش محسوبين.')}</p>
    </div>
  )
}
