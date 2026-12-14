'use client'

/**
 * «الأطفال» (docs/design-waiting-list.md §2): ONE list, every child once, with chips instead of the old tabs:
 * waiting (each course he waits for) · not in a group · finished and did not continue · group not started yet · wanted times.
 */

import { useMemo, useState } from 'react'
import { ListPlus, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InlineText } from '@/components/ui/inline-edit'
import { StatusPill, type Tone } from '@/components/ui/status-pill'
import { WantedTimes } from '@/components/register/WantedTimes'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { MAX_MISSED, noteIn } from '@/lib/waiting/rules'

// match lib/waiting-list/build.ts
export interface Ref { id: string; name: string }
export interface WStudent { id: string; name: string; registrationNumber: string; age: number | null; phone: string | null; campus: Ref; registeredAt: string }
export interface Wish { id: string; course: Ref; level: Ref | null; notes: string | null; source: [string, string] | null; first: boolean; missedOffers: number; offerUntil: string | null; createdAt: string; daysWaiting: number | null; group?: { id: string; label: string } | null }
export interface WaitingData {
  upcomingGroups: Array<{ group: { id: string; label: string; campus: Ref; course: Ref | null; level: Ref | null; cycleNumber: number }; students: Array<WStudent & { addedAt: string; daysWaiting: number | null }> }>
  notInGroup: Array<WStudent & { daysWaiting: number | null; wishes: Wish[] }>
  finished: Array<WStudent & {
    finishedGroup: { id: string; label: string; course: Ref | null; level: Ref | null; cycleNumber: number; completedAt: string | null }
    daysWaiting: number | null
    next: { kind: 'NEXT_MONTH' | 'NEXT_LEVEL'; course: Ref; level: Ref; cycleNumber: number } | null
    wishes: Wish[]
  }>
  wishes: Array<Wish & { student: WStudent }>
}
type Kind = 'WAITING' | 'NONE' | 'FINISHED' | 'UPCOMING'
interface Row { kind: Kind; s: WStudent; days: number | null; wishes: Wish[]; line: string; courseId?: string | null; levelId?: string | null }

export const daysText = (n: number | null) => (n == null ? '—' : n === 0 ? L('today', 'النهارده') : L(n === 1 ? '1 day' : `${n} days`, arCount(n, AR_NOUN.day)))
export const courseLevel = (course: Ref | null, level: Ref | null) => (course ? `${course.name} — ${level ? level.name : L('level not decided', 'المستوى لسه ماتحددش')}` : '—')
export const ageText = (age: number | null) => (age == null ? '' : ` · ${L(`${age} yrs`, arCount(age, AR_NOUN.year))}`)

const KINDS: Record<Kind, { label: () => string; tone: Tone }> = {
  WAITING: { label: () => L('Waiting', 'مستني'), tone: 'wait' },
  NONE: { label: () => L('Not in a group', 'مش في جروب'), tone: 'neutral' },
  FINISHED: { label: () => L('Finished, didn’t continue', 'خلّص ومكمّلش'), tone: 'off' },
  UPCOMING: { label: () => L('Group not started', 'جروبه لسه مابدأش'), tone: 'new' },
}
const PAGE = 30

/** Every child once: who waits shows as waiting, wherever else he is. */
function rowsOf(d: WaitingData): Row[] {
  const out = new Map<string, Row>()
  const put = (r: Row) => { if (!out.has(r.s.id)) out.set(r.s.id, r) }
  for (const w of d.wishes) {
    const old = out.get(w.student.id)
    if (old) old.wishes.push(w)
    else out.set(w.student.id, { kind: 'WAITING', s: w.student, days: w.daysWaiting, wishes: [w], line: '', courseId: w.course.id, levelId: w.level?.id })
  }
  for (const f of d.finished) put({
    kind: 'FINISHED', s: f, days: f.daysWaiting, wishes: [], courseId: f.next?.course.id, levelId: f.next?.level.id,
    line: `${L('Finished', 'خلّص')} ${courseLevel(f.finishedGroup.course, f.finishedGroup.level)} · ${f.next ? `${L('next:', 'بعده:')} ${courseLevel(f.next.course, f.next.level)}${f.next.kind === 'NEXT_MONTH' ? L(` · month ${f.next.cycleNumber}`, ` · شهر ${f.next.cycleNumber}`) : ''}` : L('the track is finished', 'التراك خلص')}`,
  })
  for (const n of d.notInGroup) put({ kind: 'NONE', s: n, days: n.daysWaiting, wishes: [], line: L('No course recorded', 'مفيش كورس متسجّل') })
  for (const g of d.upcomingGroups) for (const s of g.students) put({ kind: 'UPCOMING', s, days: s.daysWaiting, wishes: [], line: `${g.group.label} · ${courseLevel(g.group.course, g.group.level)}` })
  return [...out.values()]
}

export function ChildrenList({ data, wantedCount, canClose, onSheet, onNote, onAdd, onWait }: {
  data: WaitingData; wantedCount: number; canClose: boolean
  onSheet: (w: Wish & { student: WStudent }) => void
  onNote?: (entryId: string, note: string) => Promise<void>
  onAdd?: (s: WStudent, courseId?: string | null, levelId?: string | null) => void
  onWait?: (s: WStudent, courseId?: string, levelId?: string | null) => void
}) {
  const { dir } = useI18n()
  const [kind, setKind] = useState<Kind | 'TIMES'>('WAITING')
  const [show, setShow] = useState(PAGE)
  const rows = useMemo(() => rowsOf(data), [data])
  const list = rows.filter((r) => r.kind === kind)
  const chip = (k: Kind | 'TIMES', label: string, n: number) => (
    <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setShow(PAGE) }}
      className={`min-h-9 shrink-0 rounded-full border px-3 text-sm ${kind === k ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{label} ({n})</button>
  )
  return (
    <div className="space-y-3" data-testid="children-list">
      <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        {(Object.keys(KINDS) as Kind[]).map((k) => chip(k, KINDS[k].label(), rows.filter((r) => r.kind === k).length))}
        {chip('TIMES', L('Wanted times', 'مواعيد مطلوبة'), wantedCount)}
      </div>
      {kind === 'TIMES' ? <WantedTimes canClose={canClose} /> : (
        <div className="divide-y rounded-xl border bg-white">
          {list.length === 0 && <p className="p-4 text-sm text-slate-500">{L('Nobody here.', 'مفيش حد هنا.')}</p>}
          {list.slice(0, show).map((r) => (
            <div key={r.s.id} className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.s.name}</p>
                  <p className="text-xs text-slate-500">{r.s.campus.name}{ageText(r.s.age)}{r.s.phone && <> · <bdi dir="ltr">{r.s.phone}</bdi></>}</p>
                </div>
                <StatusPill tone={KINDS[r.kind].tone}>{KINDS[r.kind].label()} · {daysText(r.days)}</StatusPill>
              </div>
              {r.line && <p className="text-xs text-slate-600">{r.line}</p>}
              {r.wishes.map((w) => (
                <div key={w.id} className="rounded-lg bg-slate-50 p-2 text-xs">
                  <button type="button" className="min-h-9 w-full text-start font-medium hover:underline" onClick={() => onSheet({ ...w, student: r.s })}>
                    {courseLevel(w.course, w.level)}{w.group && ` · ${w.group.label}`}{r.wishes.length > 1 && ` · ${daysText(w.daysWaiting)}`}
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {w.offerUntil && <StatusPill tone="good">{L('A seat is kept for him', 'فيه مكان محجوز له')}</StatusPill>}
                    {w.first && <StatusPill tone="new">{L('First in line', 'أول الدور')}</StatusPill>}
                    {w.missedOffers >= MAX_MISSED && <StatusPill tone="bad">{L('Call the family', 'كلّم العيلة')}</StatusPill>}
                    {w.source && <span className="text-slate-500">{L(w.source[0], w.source[1])}</span>}
                  </div>
                  {onNote ? <InlineText label={L('Note', 'ملاحظة')} value={noteIn(w.notes, dir === 'rtl')} placeholder={L('+ note', '+ ملاحظة')} onSave={(v) => onNote(w.id, v)} /> : w.notes && <p className="text-slate-500">{noteIn(w.notes, dir === 'rtl')}</p>}
                </div>
              ))}
              {r.kind !== 'UPCOMING' && (onAdd || onWait) && (
                <div className="flex flex-wrap gap-2">
                  {onAdd && <Button size="sm" variant="outline" onClick={() => onAdd(r.s, r.courseId, r.levelId)}><UserPlus className="me-1 h-4 w-4" />{L('Add to a group', 'ضيف لجروب')}</Button>}
                  {onWait && <Button size="sm" variant="ghost" onClick={() => onWait(r.s, r.kind === 'WAITING' ? '' : r.courseId ?? '', r.kind === 'WAITING' ? null : r.levelId)}><ListPlus className="me-1 h-4 w-4" />{L('Add to a queue', 'ضيف للطابور')}</Button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {kind !== 'TIMES' && list.length > show && <Button variant="outline" className="w-full" onClick={() => setShow(show + PAGE)}>{L(`Show more (${list.length - show})`, `اعرض كمان (${list.length - show})`)}</Button>}
    </div>
  )
}
