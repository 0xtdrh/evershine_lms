'use client'

/** S2681: the parts of an employee page — his pay, his times and leaves, his work. `id` «me» = the signed-in person's own file. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { statusName } from '@/lib/i18n/status'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { monthName } from '@/components/ui/month-input'
import type { staffPart } from '@/lib/staff/sections'
import type { Piece } from '@/lib/payroll/rules'
import { pieceText } from '@/components/payroll/PayDeals'
import { egp } from '@/components/payroll/shared'
import { Deputies } from './Deputies'
import { GoalLines } from './Goals'

type AnyPart = Awaited<ReturnType<typeof staffPart>>
type Pay = Extract<AnyPart, { deals: unknown }>
type Time = Extract<AnyPart, { balance: unknown }>
type Work = Extract<AnyPart, { tasks: unknown }>
const box = 'rounded-2xl border border-slate-200 bg-white p-4 text-sm'
const head = 'mb-2 font-bold text-slate-900'

function usePart<T>(id: string, part: string) {
  const q = useQuery({ queryKey: ['staff-part', id, part], queryFn: () => fetchApi<T>(`/api/staff/${id}/part/${part}`) })
  const wait = q.isError ? <ListEmpty title="" failed onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-40 w-full rounded-2xl" /> : null
  return { data: q.data, wait }
}
const useDay = () => { const ar = useI18n().locale === 'ar'; return { ar, day: (d: string) => (ar ? arDay(d) : d) } }

export function PayPart({ id }: { id: string }) {
  const { ar, day } = useDay()
  const { data, wait } = usePart<Pay>(id, 'pay')
  if (!data) return wait
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="part-pay">
      <section className={box}><h2 className={head}>{L('Pay deal', 'اتفاق الأجر')}</h2>
        {data.teacherId && <p className="mb-2 text-slate-600">{L('The pay of his groups is counted by itself and added to this.', 'أجر الجروبات بيتحسب لوحده وبيتضاف على ده.')}</p>}
        {!data.deals.length && <p className="text-slate-500">{L('No deal written yet.', 'مفيش اتفاق مكتوب لسه.')}</p>}
        {data.deals.map((d) => <div key={d.id} className="mb-2 rounded-xl bg-slate-50 p-3"><p className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span>{L('From', 'من')} {day(d.fromDate)}{d.toDate ? ` ${L('to', 'لحد')} ${day(d.toDate)}` : ''}</span>{d.status === 'PENDING' && <StatusPill tone="wait">{L('Waits for approval', 'مستني موافقة')}</StatusPill>}</p>
          <ul className="mt-1 list-disc ps-5 text-slate-800">{(d.pieces as Piece[]).map((p) => <li key={p.id}>{pieceText(p, data)}</li>)}</ul>{d.note && <p className="mt-1 text-xs text-slate-600">{d.note}</p>}</div>)}
      </section>
      <section className={box}><h2 className={head}>{L('Payslips', 'القسايم')}</h2>
        {!data.slips.length && <p className="text-slate-500">{L('None yet.', 'مفيش لسه.')}</p>}
        <ul className="divide-y divide-slate-100">{data.slips.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 py-2"><span>{s.month}</span><span className="flex items-center gap-2"><b>{egp(s.net)}</b><StatusPill tone={s.status === 'PAID' ? 'good' : 'wait'}>{s.status === 'PAID' ? L('Paid', 'اتصرف') : L('Waits', 'مستني')}</StatusPill></span></li>)}</ul>
        {data.advances.length > 0 && <><h3 className="mb-1 mt-3 font-semibold text-slate-800">{L('Advances', 'السلف')}</h3><ul className="divide-y divide-slate-100">{data.advances.map((a) => <li key={a.id} className="flex justify-between gap-2 py-2"><span>{L(`${a.months} month(s) from ${monthName(a.startYm, false)}`, `على ${a.months} شهر من ${monthName(a.startYm, ar)}`)}</span><b>{egp(a.amount)}</b></li>)}</ul></>}
      </section>
    </div>
  )
}

export function TimePart({ id, name }: { id: string; name?: string }) {
  const { day } = useDay()
  const { data, wait } = usePart<Time>(id, 'time')
  if (!data) return wait
  const b = data.balance, me = id === 'me'
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="part-time">
      <section className={box}><h2 className={head}>{L(`Leave balance ${b.year}`, `رصيد الإجازات ${b.year}`)}</h2>
        <p className={`text-2xl font-bold ${b.left < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{b.left < 0 ? L(`${-b.left} over`, `زيادة ${arCount(-b.left, AR_NOUN.day)}`) : L(`${b.left} days left`, `فاضل ${arCount(b.left, AR_NOUN.day)}`)}</p>
        <p className="mt-1 text-xs text-slate-600">{L(`${b.allowance} a year · ${b.used} used · ${b.waiting} waiting`, `${b.allowance} في السنة · ${b.used} اتاخدوا · ${b.waiting} مستنيين موافقة`)}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-sky-500" style={{ width: `${b.allowance ? Math.min(100, ((b.used + b.waiting) / b.allowance) * 100) : 0}%` }} /></div>
        {me && <Link href="/dashboard/leaves" className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 font-semibold text-sky-700">{L('Ask for a leave', 'اطلب إجازة')}</Link>}
        <ul className="mt-2 divide-y divide-slate-100">{data.leaves.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span>{l.type ? `${statusName(l.type)} · ` : ''}{day(l.from)}{l.to !== l.from ? ` ← ${day(l.to)}` : ''}</span><StatusPill status={l.status}>{statusName(l.status)}</StatusPill></li>)}</ul>
      </section>
      <div className="space-y-3">
        <Deputies id={id} name={name} rows={data.deputies} />
        {data.teacherId && <section className={box}><h2 className={head}>{L('Absences', 'الغياب')}</h2>{!data.absences.length && <p className="text-slate-500">{L('None.', 'مفيش.')}</p>}<ul className="divide-y divide-slate-100">{data.absences.map((a) => <li key={a.id} className="flex items-center justify-between gap-2 py-2"><span>{day(a.date)}{a.oneSession ? ` · ${L('one session', 'حصة واحدة')}` : ''}</span><StatusPill status={a.status}>{statusName(a.status)}</StatusPill></li>)}</ul>
          {me && <Link href="/dashboard/teacher/my-schedule" className="mt-2 inline-flex min-h-11 items-center font-semibold text-sky-700">{L('My week', 'أسبوعي')}</Link>}</section>}
      </div>
    </div>
  )
}

export function WorkPart({ id }: { id: string }) {
  const { day } = useDay()
  const { data, wait } = usePart<Work>(id, 'work')
  if (!data) return wait
  const me = id === 'me', num = (n: number, t: string, tone = 'text-slate-900') => <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-600">{t}</dt><dd className={`text-xl font-bold ${tone}`}>{n}</dd></div>
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="part-work">
      <section className={box}><h2 className={head}>{L('Tasks', 'المهام')}</h2>
        <dl className="grid grid-cols-3 gap-2">{num(data.tasks.length, L('Open', 'مفتوحة'))}{num(data.late, L('Late', 'متأخرة'), data.late ? 'text-rose-700' : undefined)}{num(data.done, L('Done in 30 days', 'خلصت في 30 يوم'), 'text-emerald-700')}</dl>
        <ul className="mt-2 divide-y divide-slate-100">{data.tasks.map((t) => <li key={t.id} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{t.title}</span>{t.dueDate && <span className="shrink-0 text-xs text-slate-600">{day(t.dueDate)}</span>}</li>)}</ul>
        <Link href="/dashboard/work" className="mt-1 inline-flex min-h-11 items-center font-semibold text-sky-700">{L('Open the tasks', 'افتح المهام')}</Link>
      </section>
      {data.goals.length > 0 && <section className={box}><h2 className={head}>{me ? L('My goals this month', 'أهدافي الشهر ده') : L('Goals this month', 'أهداف الشهر ده')}</h2><GoalLines goals={data.goals} /></section>}
      {data.visits.length > 0 && <section className={box}><h2 className={head}>{L('Notes on his sessions', me ? 'ملاحظات على حصصي' : 'ملاحظات على حصصه')}</h2><ul className="divide-y divide-slate-100">{data.visits.map((v) => <li key={v.id} className="py-2 text-slate-700"><p><b className="text-slate-900">{v.score}/5</b> · {day(v.day)}</p>{v.good && <p>{L('Good', 'حلو')}: {v.good}</p>}{v.improve && <p>{L('To improve', 'يتحسن')}: {v.improve}</p>}</li>)}</ul></section>}
      <section className={box}><h2 className={head}>{me ? L('In my hands', 'اللي في إيدي') : L('In his hands', 'اللي في إيده')}</h2>
        <ul className="space-y-1.5 text-slate-800">
          {data.groups.length > 0 && <li>{L('Groups', 'الجروبات')}: {data.groups.map((g) => g.label).join('، ')}</li>}
          {data.contacts > 0 && <li>{L('Customers he follows', 'عملاء بيتابعهم')}: {data.contacts}</li>}
          {data.complaints > 0 && <li>{L('Open complaints', 'شكاوى مفتوحة')}: {data.complaints}</li>}
          {data.covers > 0 && <li>{L('Sessions to cover', 'حصص هيغطيها')}: {data.covers}</li>}
          {data.kits.length > 0 && <li>{L('Kits', 'كيتات')}: {data.kits.join('، ')}</li>}
          {!data.groups.length && !data.contacts && !data.complaints && !data.covers && !data.kits.length && <li className="text-slate-500">{L('Nothing.', 'مفيش حاجة.')}</li>}
        </ul>
      </section>
    </div>
  )
}
