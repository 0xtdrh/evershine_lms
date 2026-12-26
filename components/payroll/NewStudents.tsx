'use client'

/** Who brought the new students of a month. The doubtful ones (his own phone, a child with the same name) wait for a decision. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay } from '@/lib/dates/cairo'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MonthInput } from '@/components/ui/month-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { CHECK_TEXT } from '@/lib/payroll/rules'
import { cardClass, Field, selectClass, send, thisYm, type DealsData } from './shared'

interface Row { id: string; student: string; owner: string | null; userId: string | null; sharedWith: string | null; sharedWithId: string | null; sharePct: number | null; paidOn: string; status: 'COUNTED' | 'CHECK' | 'REFUSED'; check: string | null; reason: string | null }

export function NewStudents() {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [ym, setYm] = useState(thisYm), [edit, setEdit] = useState<{ id: string; userId: string; withId: string; pct: string; reason: string } | null>(null)
  const { data, isError, refetch } = useQuery({ queryKey: ['new-students', ym], queryFn: () => fetchApi<Row[]>(`/api/payroll/students?month=${ym}`) })
  const people = useQuery({ queryKey: ['pay-deals'], queryFn: () => fetchApi<DealsData>('/api/payroll/deals') }).data?.people ?? []
  const decide = async (status: 'COUNTED' | 'REFUSED') => { if (edit && (await send('/api/payroll/students', 'PATCH', { id: edit.id, status, userId: edit.userId || null, sharedWithId: edit.withId || null, sharePct: edit.withId ? Number(edit.pct) : null, reason: edit.reason }))) { setEdit(null); void qc.invalidateQueries({ queryKey: ['new-students'] }); void qc.invalidateQueries({ queryKey: ['payroll'] }) } }
  const rows = [...(data ?? [])].sort((a, b) => Number(b.status === 'CHECK') - Number(a.status === 'CHECK'))
  return (
    <div className="space-y-3">
      <MonthInput value={ym} onChange={setYm} max={thisYm()} className="h-11 w-44" />
      <p className="text-sm text-slate-600">{L('A child counts once: the first course invoice paid in full. It goes to the owner of the customer file. Counting starts with the first deal that pays for new students.', 'الطفل بيتحسب مرة واحدة: أول فاتورة كورس مدفوعة كاملة، لصاحب ملف العميل. العد بيبدأ من أول اتفاق فيه «طالب جديد».')}</p>
      {isError ? <ListEmpty title="" failed onRetry={() => refetch()} /> : data && !rows.length ? <ListEmpty title={L('Nobody this month', 'مفيش حد الشهر ده')} /> : null}
      <div className="grid gap-2 lg:grid-cols-2">{rows.map((r) => (
        <article key={r.id} className={cardClass}>
          <header className="flex items-start justify-between gap-2"><div><h3 className="font-bold text-slate-900">{r.student}</h3><p className="text-xs text-slate-600">{locale === 'ar' ? arDay(r.paidOn) : r.paidOn} · {r.owner ?? L('no owner', 'من غير صاحب')}{r.sharedWith ? ` + ${r.sharedWith} (${r.sharePct}%)` : ''}</p></div><StatusPill tone={r.status === 'COUNTED' ? 'good' : r.status === 'CHECK' ? 'wait' : 'off'}>{r.status === 'COUNTED' ? L('Counted', 'اتحسب') : r.status === 'CHECK' ? L('Look at it', 'محتاج مراجعة') : L('Not counted', 'ماتحسبش')}</StatusPill></header>
          {r.check && CHECK_TEXT[r.check] && <p className="mt-1 text-sm text-amber-800">{L(CHECK_TEXT[r.check].en, CHECK_TEXT[r.check].ar)}</p>}
          {r.reason && <p className="mt-1 text-xs text-slate-600">{r.reason}</p>}
          {can('salaries', 'approve') && (edit?.id === r.id ? <div className="mt-2 space-y-2">
            <div className="grid grid-cols-2 gap-2"><Field label={L('Whose', 'لمين')}><select className={selectClass} value={edit.userId} onChange={(e) => setEdit({ ...edit, userId: e.target.value })}><option value="">{L('Nobody', 'محدش')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label={L('Shared with', 'بالنص مع')}><select className={selectClass} value={edit.withId} onChange={(e) => setEdit({ ...edit, withId: e.target.value })}><option value="">{L('Nobody', 'محدش')}</option>{people.filter((p) => p.id !== edit.userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              {edit.withId && <Field label={L('His part %', 'نصيبه %')}><Input className="h-11" inputMode="numeric" value={edit.pct} onChange={(e) => setEdit({ ...edit, pct: e.target.value })} /></Field>}</div>
            <Field label={L('Why', 'السبب')}><Input className="h-11" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></Field>
            <div className="flex flex-wrap gap-2"><Button className="h-11" disabled={edit.reason.trim().length < 3} onClick={() => decide('COUNTED')}>{L('Count it', 'احسبه')}</Button><Button variant="outline" className="h-11 bg-white" disabled={edit.reason.trim().length < 3} onClick={() => decide('REFUSED')}>{L('Do not count', 'ماتحسبهوش')}</Button><Button variant="ghost" className="h-11" onClick={() => setEdit(null)}>{L('Cancel', 'إلغاء')}</Button></div>
          </div> : <Button size="sm" variant="outline" className="mt-2 h-11 bg-white" onClick={() => setEdit({ id: r.id, userId: r.userId ?? '', withId: r.sharedWithId ?? '', pct: String(r.sharePct ?? 50), reason: '' })}>{r.status === 'CHECK' ? L('Decide', 'قرّر') : L('Change', 'غيّر')}</Button>)}
        </article>
      ))}</div>
    </div>
  )
}
