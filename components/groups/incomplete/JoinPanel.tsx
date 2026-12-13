'use client'

/**
 * «Wait and join» on one incomplete group (owner 13/12, secretary too): planned → ask the families about the time →
 * their answers. Undo = a manager or whoever planned it, until the families are asked.
 */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { compactSlots, type Slot } from '@/lib/groups/slot-text'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Contact } from './parts'
import { dayText } from './text'
import type { Join, Row } from './types'
import { VoteForm, type VoteBody } from './VoteForm'

/** The staff actions of gathering/join. */
export function useJoin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: Record<string, unknown>) => fetchApi<{ asked?: number; joined?: boolean }>('/api/groups/gathering/join', { method: b.action ? 'POST' : 'PUT', body: JSON.stringify(b) }),
    onSuccess: (r) => { notify.success(r.joined ? L('Same time: the groups were joined', 'نفس الميعاد: الجروبين اتجمعوا') : L('Saved', 'اتسجل')); void qc.invalidateQueries({ queryKey: ['incomplete-groups'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
}

const list = 'divide-y divide-slate-100 rounded-xl border border-slate-200 px-3'

function Ready({ r, j, send }: { r: Row; j: Extract<Join, { state: 'READY' }>; send: ReturnType<typeof useJoin> }) {
  const { dir } = useI18n()
  const [off, setOff] = useState<string[]>([])
  const [add, setAdd] = useState(false)
  // another time has the same number of sessions a week
  const [more, setMore] = useState(() => (j.options[0]?.slots.length ? j.options[0].slots : [null]).map(() => ({ day: '', time: '' })))
  const full = more.every((m) => m.day !== '' && m.time)
  const extra = add && full ? more.map((m) => ({ dayOfWeek: Number(m.day), time: m.time })) : null
  const set = (i: number, v: { day?: string; time?: string }) => setMore(more.map((m, k) => (k === i ? { ...m, ...v } : m)))
  const good = j.options.filter((o) => !o.problem && !off.includes(o.id)).length + (extra ? 1 : 0)
  return (
    <div className="space-y-2">
      {j.options.map((o) => (
        <label key={o.id} className="flex min-h-11 items-center gap-3 text-sm text-slate-900">
          <input type="checkbox" className="h-5 w-5 accent-sky-700" disabled={!!o.problem} checked={!o.problem && !off.includes(o.id)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== o.id) : [...off, o.id])} />
          <span><span className="block font-medium">{compactSlots(o.slots as Slot[], dayName, dir === 'rtl')}</span>{o.problem && <span className="block text-xs text-rose-700">{o.problem.split(' · ')[dir === 'rtl' ? 1 : 0] ?? o.problem}</span>}</span>
        </label>
      ))}
      {j.held && !add && <button type="button" onClick={() => setAdd(true)} className="min-h-11 text-sm font-semibold text-[#1E7FA0]">{L('Add another time', 'زوّد ميعاد تالت')}</button>}
      {j.held && add && more.map((m, i) => (
        <div key={i} className="flex gap-2">
          <select value={m.day} onChange={(e) => set(i, { day: e.target.value })} aria-label={L(`Day ${i + 1}`, `اليوم ${i + 1}`)} className="h-11 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900">
            <option value="">{L('Day', 'اليوم')}</option>{[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
          </select>
          <Input type="time" value={m.time} onChange={(e) => set(i, { time: e.target.value })} aria-label={L('Time', 'الساعة')} className="h-11 w-32" />
        </div>
      ))}
      <Button className="min-h-11 w-full" disabled={send.isPending || !good || (add && !full)} onClick={() => send.mutate({ action: 'PROPOSE', groupId: r.id, drop: off, extra })}>{L('Ask the families', 'اسأل الأهالي')}</Button>
    </div>
  )
}

function Voting({ j, send, canAnswer }: { j: Extract<Join, { state: 'VOTING' }>; send: ReturnType<typeof useJoin>; canAnswer: boolean }) {
  const { dir } = useI18n()
  const [who, setWho] = useState<string | null>(null)
  const until = (ar: boolean) => new Date(j.until).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {j.options.map((o) => (
          <li key={o.id} className="text-sm text-slate-900">
            <span className="flex justify-between gap-2"><span>{compactSlots(o.slots as Slot[], dayName, dir === 'rtl')}</span><span className="font-semibold">{o.yes}</span></span>
            <span className="mt-1 block h-2 rounded-full bg-slate-200"><span className="block h-2 rounded-full bg-sky-600" style={{ width: `${Math.round((o.yes / Math.max(1, j.voters)) * 100)}%` }} /></span>
          </li>
        ))}
        {j.none > 0 && <li className="text-sm text-slate-700">{L(`None suits: ${j.none}`, `ولا واحد مناسب: ${j.none}`)}</li>}
      </ul>
      {j.silent.length > 0 && (
        <ul className={`${list} bg-white`}>
          {j.silent.map((p) => (
            <li key={p.studentId} className="space-y-2 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{L('no answer yet', 'لسه ماردّوش')}</span></span>
                <Contact p={p} text={`أهلاً، معاك TechNova. لقينا جروب يكمّل جروب ${p.name}. ممكن تختاروا المواعيد المناسبة من صفحتكم لحد ${until(true)}؟`} />
              </div>
              {canAnswer && (who === p.studentId
                ? <VoteForm options={j.options} others={j.others} pending={send.isPending} onSend={(b: VoteBody) => send.mutate({ gatheringId: j.gatheringId, studentId: p.studentId, ...b })} />
                : <Button size="sm" variant="outline" className="min-h-11 w-full" onClick={() => setWho(p.studentId)}>{L('Write their answer', 'سجّل ردهم')}</Button>)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function JoinPanel({ r, j, me }: { r: Row; j: Join; me?: string }) {
  const { can } = useMyPermissions()
  const send = useJoin()
  const may = can('group_gathering', 'update')
  const title = j.state === 'VOTING' ? L('The families are choosing the time', 'الأهالي بيختاروا الميعاد')
    : j.state === 'TARGET' ? L(`${j.joiners.join(', ')} joins it`, `${j.joiners.join('، ')} هيتجمع معاه`)
    : j.state === 'READY' ? L(`Ask about the time with ${j.withLabel}`, `اسأل عن الميعاد مع ${j.withLabel}`)
    : L(`Waiting for ${j.withLabel}`, `مستنيين ${j.withLabel}`)
  const text = j.state === 'VOTING' ? L(`${j.voters - j.silent.length} of ${j.voters} answered. No answer = any time suits.`, `ردّ ${j.voters - j.silent.length} من ${j.voters}. واللي مايردّش يبقى أي ميعاد مناسب ليه.`)
    : j.state === 'TARGET' ? L('The time is asked from the card of that group.', 'الميعاد بيتسأل عنه من كارت الجروب التاني.')
    : j.state === 'READY' ? L('The most suitable time wins, then the two groups become one.', 'الميعاد اللي يناسب أكتر ناس بيكسب، وبعدها الجروبين بيبقوا واحد.')
    : j.ready ? L(`Its month ends ${dayText(j.ready)}. Then you ask the families about the time.`, `شهره بيخلص ${dayText(j.ready)}. وبعدها تسأل الأهالي عن الميعاد.`) : L('Its month did not end yet.', 'شهره لسه ماخلصش.')
  return (
    <div className="space-y-3 rounded-xl bg-sky-50 p-3" data-testid="join-panel">
      <div><p className="font-semibold text-slate-900">{title}</p><p className="text-xs text-slate-600">{text}</p></div>
      {j.state === 'READY' && may && <Ready r={r} j={j} send={send} />}
      {j.state === 'VOTING' && <Voting j={j} send={send} canAnswer={may} />}
      {(j.state === 'PLANNED' || j.state === 'READY') && may && (can('group_start', 'delete') || j.plannedById === me) && <Button variant="ghost" className="min-h-11 w-full" disabled={send.isPending} onClick={() => send.mutate({ action: 'UNDO', groupId: r.id })}>{L('Undo the join', 'رجّع التجميع')}</Button>}
    </div>
  )
}
