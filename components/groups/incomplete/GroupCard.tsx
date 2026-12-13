'use client'

/**
 * One incomplete group (owner 13/12, mockup agreed): seats, ONE suggested solution with its button, and the rest under
 * «other solutions». Who may do what comes from the permissions (merge / cancel = manager, offers = secretary too).
 */

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { Decision } from './Decide'
import { JoinPanel, useJoin } from './JoinPanel'
import { FormerList, Offers, SeatsBar } from './parts'
import { dayText } from './text'
import type { GatherWith, Into, Row } from './types'

const students = (n: number) => L(`${n} student(s)`, arCount(n, AR_NOUN.student))
const intoLine = (m: Into) => [m.campus, m.teacher, students(m.count), m.held ? L('1 session done', 'عمل حصة') : null].filter(Boolean).join(' · ')
const gatherLine = (w: GatherWith) => [w.ready ? L(`its month ends ${dayText(w.ready)}`, `شهره بيخلص ${dayText(w.ready)}`) : L('it waits too', 'مستني هو كمان'), L(`${w.total} together`, `سوا ${w.total}`), w.sameTime ? L('same time', 'نفس الميعاد') : L('the families choose the time', 'الأهالي بيختاروا الميعاد')].join(' · ')

export function GroupCard({ r, onDecide, me }: { r: Row; onDecide: (d: Decision) => void; me?: string }) {
  const { can } = useMyPermissions()
  const [more, setMore] = useState(false)
  const join = useJoin()
  const plan = (w: GatherWith) => join.mutate({ action: 'PLAN', groupId: r.id, withId: w.id })
  const canGather = can('group_gathering', 'update')
  const g = r.gathering
  const due = !!g && g.held && g.stage !== 'WAIT'
  const openOffers = g?.offers.filter((o) => o.status === 'OFFERED').length ?? 0
  const canMerge = can('group_start', 'delete')
  const canForce = !r.running && r.startAnywayAllowed && can('group_start', 'approve')

  const suggestion = (): { title: string; text: string; action?: ReactNode } => {
    const m = r.mergeInto[0]
    if (r.best === 'FILL' && openOffers) {
      return { title: L('The seat is offered to the waiting list', 'المكان معروض على قايمة الانتظار'), text: L(`${openOffers} waiting to answer. No answer → the next family is asked.`, `مستنيين رد ${arCount(openOffers, AR_NOUN.student)}. ولو ماردّوش، السيستم بيسأل اللي بعدهم.`) }
    }
    if (r.best === 'FILL') {
      return {
        title: L('Fill it from the waiting list', 'املاه من قايمة الانتظار'), text: L(`Waiting for this level: ${r.waiting}`, `مستنيين المستوى ده: ${r.waiting}`),
        action: <Button asChild className="min-h-11 w-full"><Link href="/dashboard/waiting-list">{L('Open the waiting list', 'افتح قايمة الانتظار')}</Link></Button>,
      }
    }
    if (r.best === 'JOIN' && m) {
      return {
        title: L(`Join ${m.label}`, `ادمجه في ${m.label}`), text: intoLine(m),
        action: canMerge ? <Button className="min-h-11 w-full" onClick={() => onDecide({ t: 'MERGE', into: m })}>{L('Merge now', 'ادمج دلوقتي')}</Button> : <p className="text-xs text-slate-600">{L('The branch manager does this.', 'مدير الفرع هو اللي بيعملها.')}</p>,
      }
    }
    const w = r.gatherWith[0]
    if (r.best === 'GATHER' && w) {
      return { title: L(`Wait and join ${w.label}`, `نستنى ونجمّعه مع ${w.label}`), text: gatherLine(w), action: canGather ? <Button className="min-h-11 w-full" disabled={join.isPending} onClick={() => plan(w)}>{L('Wait and join', 'نستنى ونجمّع')}</Button> : undefined }
    }
    if (r.best === 'CALL') {
      return { title: L('Call the students who stopped', 'كلّم اللي وقفوا'), text: L('They stopped in this level during the last year', 'وقفوا في المستوى ده خلال آخر سنة'), action: <FormerList people={r.former} group={r.name} open /> }
    }
    if (r.best === 'START' && canForce) {
      return { title: L(`Start with ${r.count}`, `ابدأ بـ ${students(r.count)}`), text: L('The families waited long enough', 'الأهالي استنوا كفاية'), action: <Button className="min-h-11 w-full" onClick={() => onDecide({ t: 'FORCE' })}>{L('Start anyway', 'ابدأ برضه')}</Button> }
    }
    return { title: L('Needs a decision', 'محتاج قرار'), text: L('Nobody is waiting and no group has room. Wait more or cancel.', 'مفيش حد مستني ومفيش جروب فيه مكان. استنى كمان أو الغيه.') }
  }
  const s = suggestion()
  const others = r.mergeInto.filter((m, i) => !(r.best === 'JOIN' && i === 0))

  return (
    <Card data-testid="incomplete-group"><CardContent className="space-y-3 pt-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/dashboard/groups?group=${r.id}`} className="block truncate font-semibold text-slate-900 underline-offset-2 hover:underline">{r.name}</Link>
          <p className="text-xs text-slate-500">{[r.level, r.branch, r.nextMonth ? L(`month ${r.month}`, `الشهر ${r.month}`) : L('new group', 'جروب جديد')].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${due ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'}`}>{due ? L('decide today', 'قرّر النهارده') : L(`missing ${r.missing}`, `ناقص ${r.missing}`)}</span>
      </div>
      <div className="space-y-1.5">
        <SeatsBar taken={r.count} min={r.min ?? r.count} />
        <p className="text-xs text-slate-600">
          {L(`${r.count} of ${r.min}`, `${r.count} من ${r.min}`)}{' · '}
          {r.running ? L('running, the seat is being filled', 'شغال، والمكان بيتملي')
            : g?.held ? L(`waiting until ${dayText(g.waitUntil)}, no invoices yet`, `مستني لحد ${dayText(g.waitUntil)}، ومفيش فواتير لسه`)
            : L(`expected start ${dayText(r.expectedStartDate ?? r.firstSession)}`, `البداية المتوقعة ${dayText(r.expectedStartDate ?? r.firstSession)}`)}
        </p>
      </div>
      {r.join ? <JoinPanel r={r} j={r.join} me={me} /> : <div className="space-y-2 rounded-xl bg-sky-50 p-3">
        <p className="text-xs font-medium text-sky-800">{L('Suggested', 'الحل المقترح')}</p>
        <div><p className="font-semibold text-slate-900">{s.title}</p><p className="text-xs text-slate-600">{s.text}</p></div>
        {s.action}
      </div>}
      {g && <Offers offers={g.offers} group={r.name} canAnswer={can('group_gathering', 'update')} />}
      <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex min-h-11 w-full items-center justify-between text-sm font-medium text-slate-700">{L('Other solutions', 'حلول تانية')}<ChevronDown className={`h-4 w-4 transition ${more ? 'rotate-180' : ''}`} aria-hidden /></button>
      {more && (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {r.gatherWith.filter((w, i) => !(r.best === 'GATHER' && i === 0)).map((w) => (
            <div key={w.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0"><span className="block truncate text-sm text-slate-900">{L(`Wait and join ${w.label}`, `نستنى ونجمّعه مع ${w.label}`)}</span><span className="block text-xs text-slate-500">{gatherLine(w)}</span></span>
              {canGather && <Button size="sm" variant="outline" className="min-h-11 shrink-0" disabled={join.isPending} onClick={() => plan(w)}>{L('Wait and join', 'نستنى ونجمّع')}</Button>}
            </div>
          ))}
          {others.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0"><span className="block truncate text-sm text-slate-900">{L(`Join ${m.label}`, `ادمجه في ${m.label}`)}</span><span className="block truncate text-xs text-slate-500">{intoLine(m)}</span></span>
              {canMerge ? <Button size="sm" variant="outline" className="min-h-11" onClick={() => onDecide({ t: 'MERGE', into: m })}>{L('Merge now', 'ادمج دلوقتي')}</Button> : <span className="text-xs text-slate-500">{L('manager', 'المدير')}</span>}
            </div>
          ))}
          {r.best !== 'CALL' && r.former.length > 0 && <FormerList people={r.former} group={r.name} />}
          <div className="flex flex-wrap gap-2 pt-3">
            {!r.running && can('group_start', 'update') && <Button variant="outline" className="min-h-11 flex-1" onClick={() => onDecide({ t: 'POSTPONE' })}>{g ? L('Wait more', 'استنى كمان') : L('Postpone', 'أجّل')}</Button>}
            {canForce && r.best !== 'START' && <Button variant="outline" className="min-h-11 flex-1" onClick={() => onDecide({ t: 'FORCE' })}>{L('Start anyway', 'ابدأ برضه')}</Button>}
            <Button asChild variant="ghost" className="min-h-11 flex-1"><Link href={`/dashboard/groups?group=${r.id}`}>{r.running || !canMerge ? L('Open the group', 'افتح الجروب') : L('Open / cancel', 'افتح / الغي')}</Link></Button>
          </div>
        </div>
      )}
    </CardContent></Card>
  )
}
