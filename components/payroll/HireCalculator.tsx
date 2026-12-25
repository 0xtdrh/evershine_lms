'use client'

/** S2729: what a person will cost, and how many students pay for him — before hiring. Nothing is saved. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Input } from '@/components/ui/input'
import { hireMaths } from '@/lib/payroll/rules'
import { cardClass, egp, Field } from './shared'

const ZERO = { fixed: '4000', allowance: '0', sessions: '0', perSession: '0', students: '0', perStudent: '0', collected: '0', pct: '0' }
export function HireCalculator() {
  useI18n()
  const [f, setF] = useState(ZERO), [typed, setTyped] = useState<string | null>(null)
  const { data } = useQuery({ queryKey: ['payroll-calc'], queryFn: () => fetchApi<{ ym: string; margin: number | null; students: number }>('/api/payroll/calc') })
  const margin = typed ?? (data?.margin != null ? String(data.margin) : '')
  const n = (k: keyof typeof ZERO) => Math.max(0, Number(f[k]) || 0)
  const m = hireMaths({ fixed: n('fixed'), allowance: n('allowance'), sessions: n('sessions'), perSession: n('perSession'), students: n('students'), perStudent: n('perStudent'), collected: n('collected'), pct: n('pct'), marginPerStudent: Number(margin) || 0 })
  const Box = ({ k, t }: { k: keyof typeof ZERO; t: string }) => <Field label={t}><Input className="h-11" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={`${cardClass} space-y-2`}>
        <h3 className="font-bold text-slate-900">{L('What you will offer him', 'هتتفق معاه على إيه')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {Box({ k: 'fixed', t: L('Fixed a month', 'ثابت في الشهر') })}{Box({ k: 'allowance', t: L('Allowances', 'بدلات') })}
          {Box({ k: 'sessions', t: L('Sessions a month', 'كام حصة في الشهر') })}{Box({ k: 'perSession', t: L('Per session', 'عن الحصة') })}
          {Box({ k: 'students', t: L('New students a month', 'طلاب جداد في الشهر') })}{Box({ k: 'perStudent', t: L('Per new student', 'عن كل طالب جديد') })}
          {Box({ k: 'collected', t: L('Collected at his place', 'تحصيل مكانه') })}{Box({ k: 'pct', t: L('His share %', 'نسبته %') })}
        </div>
      </section>
      <section className={`${cardClass} space-y-3`} aria-live="polite">
        <div><p className="text-sm text-slate-600">{L('He costs, a month', 'هيكلّفك في الشهر')}</p><p className="text-2xl font-bold text-slate-900">{egp(m.cost)}</p><p className="text-xs text-slate-500">{L(`${egp(m.year)} a year`, `${egp(m.year)} في السنة`)}</p></div>
        <Field label={L('What one student leaves a month', 'الطالب الواحد بيسيب كام في الشهر')} hint={data?.margin != null ? L(`From ${data.ym}: ${data.students} students, after the instructor and the partner.`, `من شهر ${data.ym}: ${data.students} طالب، بعد أجر المدرب ونصيب الشريك.`) : L('No numbers from last month: write it yourself.', 'مفيش أرقام من الشهر اللي فات: اكتبه بنفسك.')}><Input className="h-11" inputMode="decimal" value={margin} onChange={(e) => setTyped(e.target.value)} /></Field>
        <p className="rounded-xl bg-sky-50 p-3 text-base font-semibold text-sky-900">{m.cover === null ? L('Write what one student leaves to see how many you need.', 'اكتب الطالب بيسيب كام عشان نعرف محتاج كام طالب.') : L(`He pays for himself with ${m.cover} more students.`, `بيغطي نفسه بـ ${arCount(m.cover, AR_NOUN.student)} زيادة.`)}</p>
      </section>
    </div>
  )
}
