'use client'
/** The Friday board: this week against the one before, then only what waits for somebody. */
import Link from 'next/link'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { addDays } from '@/lib/weekly/rules'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import type { FridayBoard } from '@/lib/weekly/engine'

const day = (d: string) => shortDay(d, L('en', 'ar') === 'ar')
const Box = ({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) => (
  <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
    <div className="flex items-center gap-2"><h2 className="min-w-0 flex-1 font-bold text-slate-900">{title}</h2>{href && <Link href={href} className="inline-flex min-h-10 items-center text-xs font-semibold text-indigo-700">{L('Open', 'افتح')}</Link>}</div>{children}
  </section>
)

export function FridayBoardView({ campusId }: { campusId: string }) {
  const [friday, setFriday] = useState('')
  const q = useQuery({ queryKey: ['friday-board', campusId, friday], queryFn: () => fetchApi<FridayBoard>(`/api/weekly/friday?${new URLSearchParams({ ...(campusId && { campusId }), ...(friday && { friday }) })}`), staleTime: 60_000 })
  const d = q.data
  if (!d) return q.isError ? <p className="py-8 text-center text-sm text-slate-500">{L('Could not load the week.', 'الأسبوع ماتحمّلش.')} <button type="button" className="font-semibold text-indigo-700" onClick={() => q.refetch()}>{L('Try again', 'جرّب تاني')}</button></p> : <PageSkeleton variant="cards" rows={4} title={false} />
  const quiet = !d.risk.count && !d.blocked.length && !d.late.length && !d.ending.length
  return (
    <div className="space-y-3" data-testid="friday-board">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="outline" className="h-11 w-11" aria-label={L('The week before', 'الأسبوع اللي قبله')} onClick={() => setFriday(addDays(d.week, -7))}><ChevronRight className="h-5 w-5 ltr:rotate-180" /></Button>
        <p className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-800">{day(d.from)} — {day(d.to)}<span className="block text-xs font-normal text-slate-500">{d.running ? L('so far, against the same days last week', 'لحد دلوقتي، قصاد نفس الأيام الأسبوع اللي فات') : L('against the week before', 'قصاد الأسبوع اللي قبله')}</span></p>
        <Button size="icon" variant="outline" className="h-11 w-11" disabled={d.running} aria-label={L('The week after', 'الأسبوع اللي بعده')} onClick={() => setFriday(addDays(d.week, 7))}><ChevronLeft className="h-5 w-5 ltr:rotate-180" /></Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {d.numbers.map((n) => {
          const good = n.diff ? n.diff > 0 === n.higherIsBetter : null
          return <div key={n.key} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-600">{L(n.en, n.ar)}</p><p className="text-xl font-bold text-slate-900"><span dir="ltr">{n.now === null ? '—' : n.unit === 'money' ? n.now.toLocaleString('en-US') : n.now}{n.unit === 'pct' && n.now !== null ? '%' : ''}</span>{n.unit === 'money' && n.now !== null && <span className="ms-1 text-xs font-normal text-slate-500">{L('EGP', 'جنيه')}</span>}</p>
            <p className={`text-xs font-semibold ${good === null ? 'text-slate-400' : good ? 'text-emerald-700' : 'text-rose-700'}`} dir="ltr">{n.diff === null ? ' ' : n.diff === 0 ? '=' : `${n.diff > 0 ? '+' : ''}${n.unit === 'money' ? n.diff.toLocaleString('en-US') : n.diff}`}</p></div>
        })}
      </div>
      {!!d.blocked.length && <Box title={L('Somebody is stuck', 'حد واقف ومحتاجك')} href="/dashboard/work?tab=week"><ul className="space-y-1">{d.blocked.map((b, i) => <li key={i} className="text-slate-700"><b className="text-slate-900">{b.name}</b> — {b.text}{b.answered && <span className="text-xs text-emerald-700"> ✔ {L('answered', 'اترد عليه')}</span>}</li>)}</ul></Box>}
      {!!d.risk.count && <Box title={L(`Families at risk (${d.risk.count})`, `عائلات في خطر (${d.risk.count})`)} href="/dashboard/crm?tab=risk"><ul className="space-y-1">{d.risk.rows.map((r, i) => <li key={i} className="text-slate-700"><b className="text-slate-900">{r.child}</b> — {r.reasons.map((x) => L(x.en, x.ar)).join('، ')}</li>)}</ul></Box>}
      {!!d.late.length && <Box title={L('Meeting decisions that are late', 'قرارات اجتماعات اتأخرت')} href="/dashboard/work?tab=team"><ul className="space-y-1">{d.late.map((t) => <li key={t.id} className="text-slate-700">🔴 {t.title} — {t.who}{t.dueDate ? ` · ${day(t.dueDate)}` : ''}</li>)}</ul></Box>}
      {!!d.ending.length && <Box title={L('Groups that end next week', 'جروبات بتخلص الأسبوع الجاي')} href="/dashboard/renewals"><ul className="space-y-1">{d.ending.map((g) => <li key={g.id} className="text-slate-700">{g.name} · {g.place} · {day(g.date)}</li>)}</ul></Box>}
      {quiet && <p className="rounded-2xl bg-emerald-50 p-4 text-center text-sm font-semibold text-emerald-800">{L('Nothing waits for you this week 👏', 'مفيش حاجة مستنياك الأسبوع ده 👏')}</p>}
      <p className="text-center text-xs text-slate-500">{L(`${d.doneTasks} task(s) finished · ${d.meetings} meeting(s) held`, `${d.doneTasks} مهمة خلصت · ${d.meetings} اجتماع اتعمل`)}</p>
    </div>
  )
}
