'use client'

/**
 * 1-ج temporary times (Ramadan): the groups of one period — normal times → period times (owner 7/12, docs/design-ramadan-schedule.md).
 * Edits stay as a draft until «Save»; «Move them all» changes the shown groups at once (+hours and / or one time, only inside a
 * time range). Branch and online groups are shown together with a switch to split them (owner's answer 3).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { endTime, moveTimes, type MoveRule } from '@/lib/periods/rules'
import type { Slot } from '@/lib/groups/schedule-calendar'
import { Plus, Trash2, Undo2, Wand2 } from 'lucide-react'

export interface PeriodGroup {
  id: string; name: string; campus: { id: string; name: string }; students: number; minutes: number; teacher: { id: string; name: string } | null
  online: boolean; normal: Slot[]; decided: boolean; off: boolean; slots: Slot[]
}
export interface Clash { teacherId: string; dayOfWeek: number; time: string; groupIds: string[] }
type Draft = Record<string, { off: boolean; slots: Slot[] }>

const text = (s: Slot[], minutes: number) => s.map((x) => `${dayName(x.dayOfWeek)} ${x.time}–${endTime(x.time, minutes)}`).join('، ')

export function PeriodGroups({ groups, clashes, canEdit, saving, onSave, onClear }: {
  groups: PeriodGroup[]; clashes: Clash[]; canEdit: boolean; saving: boolean
  onSave: (rows: { classSectionId: string; off: boolean; slots: Slot[] }[]) => Promise<unknown>
  onClear: (groupId: string) => void
}) {
  useI18n()
  const [draft, setDraft] = useState<Draft>({})
  const [way, setWay] = useState<'ALL' | 'BRANCH' | 'ONLINE'>('ALL')
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [move, setMove] = useState<{ fromTime: string; untilTime: string; shiftHours: string; setTime: string }>({ fromTime: '', untilTime: '', shiftHours: '', setTime: '' })
  const shown = useMemo(() => groups.filter((g) => (way === 'ALL' || (way === 'ONLINE') === g.online) && (!onlyMissing || (!g.decided && !draft[g.id]))), [groups, way, onlyMissing, draft])
  const cur = (g: PeriodGroup) => draft[g.id] ?? { off: g.off, slots: g.slots }
  const set = (id: string, v: { off: boolean; slots: Slot[] }) => setDraft((d) => ({ ...d, [id]: v }))
  const clashOf = new Set(clashes.flatMap((c) => c.groupIds))
  const changed = Object.keys(draft).length

  const moveAll = () => {
    const rule: MoveRule = {
      ...(move.fromTime && { fromTime: move.fromTime }), ...(move.untilTime && { untilTime: move.untilTime }),
      ...(move.shiftHours && { shiftHours: Number(move.shiftHours) }), ...(move.setTime && { setTime: move.setTime }),
    }
    let moved = 0
    const next: Draft = { ...draft }
    for (const g of shown) {
      const c = cur(g)
      if (c.off) continue
      const r = moveTimes(c.slots, rule)
      moved += r.moved
      if (r.moved) next[g.id] = { off: false, slots: r.slots }
    }
    setDraft(next)
    return moved
  }
  const [movedMsg, setMovedMsg] = useState('')

  return (
    <div className="space-y-3">
      {canEdit && (
        <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-indigo-950"><Wand2 className="h-4 w-4" /> {L('Move them all', 'حرّك الكل')}</h3>
          <p className="text-xs text-indigo-900/80">{L('Changes the groups shown below. Then fix any group by itself and save.', 'بيغيّر الجروبات اللي ظاهرة تحت. بعدها عدّل أي جروب لوحده واحفظ.')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-xs">{L('Sessions from', 'الحصص من الساعة')}<Input type="time" className="h-9" value={move.fromTime} onChange={(e) => setMove({ ...move, fromTime: e.target.value })} /></label>
            <label className="space-y-1 text-xs">{L('Until (optional)', 'لحد الساعة (اختياري)')}<Input type="time" className="h-9" value={move.untilTime} onChange={(e) => setMove({ ...move, untilTime: e.target.value })} /></label>
            <label className="space-y-1 text-xs">{L('Add hours', 'زوّد ساعات')}<Input type="number" inputMode="decimal" step="0.5" min={-12} max={12} placeholder="+3" className="h-9" value={move.shiftHours} onChange={(e) => setMove({ ...move, shiftHours: e.target.value, setTime: e.target.value ? '' : move.setTime })} /></label>
            <label className="space-y-1 text-xs">{L('Or all at', 'أو كلها الساعة')}<Input type="time" className="h-9" value={move.setTime} onChange={(e) => setMove({ ...move, setTime: e.target.value, shiftHours: e.target.value ? '' : move.shiftHours })} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!move.shiftHours && !move.setTime} onClick={() => { const n = moveAll(); setMovedMsg(n ? L(`${n} session time(s) moved — check them, then save.`, `اتحرك ${n} ميعاد — راجعهم واحفظ.`) : L('Nothing matched these hours.', 'مفيش حصص في الساعات دي.')) }}>{L('Move', 'حرّك')}</Button>
            {movedMsg && <span className="text-xs text-indigo-900">{movedMsg}</span>}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(['ALL', 'BRANCH', 'ONLINE'] as const).map((w) => (
          <button key={w} type="button" onClick={() => setWay(w)} className={`min-h-9 rounded-full border px-3 ${way === w ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>
            {w === 'ALL' ? L('All', 'الكل') : w === 'BRANCH' ? L('Branch', 'الفرع') : L('Online', 'أونلاين')}
          </button>
        ))}
        <label className="ms-auto flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> {L('Still without times', 'اللي لسه من غير مواعيد')}</label>
      </div>

      {clashes.length > 0 && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
          <b>⚠️ {L('Clashes', 'تعارضات')}:</b>{' '}
          {clashes.map((c) => `${groups.find((g) => g.teacher?.id === c.teacherId)?.teacher?.name ?? ''} — ${dayName(c.dayOfWeek)} ${c.time} (${c.groupIds.map((id) => groups.find((g) => g.id === id)?.name).join(' + ')})`).join(' · ')}
        </div>
      )}

      <ul className="space-y-2">
        {shown.map((g) => {
          const c = cur(g)
          const dirty = !!draft[g.id]
          return (
            <li key={g.id} className={`space-y-2 rounded-2xl border bg-white p-3 ${clashOf.has(g.id) ? 'border-rose-300' : dirty ? 'border-amber-300' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{g.name}</p>
                  <p className="text-xs text-slate-500">{g.campus.name} · {g.teacher?.name ?? L('No instructor', 'من غير مدرب')} · {L(`${g.students} student(s)`, arCount(g.students, AR_NOUN.student))}{g.online ? ` · ${L('online', 'أونلاين')}` : ''}</p>
                </div>
                {dirty ? <StatusPill tone="wait">{L('Not saved', 'مش محفوظ')}</StatusPill> : g.decided ? <StatusPill tone="good">{c.off ? L('No sessions', 'مفيش حصص') : L('Set', 'اتحددت')}</StatusPill> : <StatusPill tone="neutral">{L('Normal times', 'مواعيده العادية')}</StatusPill>}
              </div>
              <p className="text-xs text-slate-500">{L('Normal', 'العادي')}: {text(g.normal, g.minutes) || '—'} · {L(`session ${g.minutes} min`, `الحصة ${arCount(g.minutes, AR_NOUN.minute)}`)}</p>
              {canEdit ? (
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={c.off} onChange={(e) => set(g.id, { off: e.target.checked, slots: c.slots })} /> {L('No sessions in this period', 'مفيش حصص في الفترة دي')}</label>
                  {!c.off && c.slots.map((s, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <select aria-label={L('Day', 'اليوم')} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" value={s.dayOfWeek} onChange={(e) => set(g.id, { off: false, slots: c.slots.map((x, j) => (j === i ? { ...x, dayOfWeek: Number(e.target.value) } : x)) })}>
                        {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
                      </select>
                      <Input aria-label={L('Time', 'الساعة')} type="time" className="h-9 w-32" value={s.time} onChange={(e) => set(g.id, { off: false, slots: c.slots.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)) })} />
                      <span className="text-xs text-slate-500">{L('until', 'لحد')} <span dir="ltr">{endTime(s.time, g.minutes)}</span></span>
                      <button type="button" aria-label={L('Remove', 'شيل')} className="p-2 text-rose-500" onClick={() => set(g.id, { off: false, slots: c.slots.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    {!c.off && <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => set(g.id, { off: false, slots: [...c.slots, { dayOfWeek: c.slots[0]?.dayOfWeek ?? 0, time: c.slots[0]?.time ?? '20:00' }] })}><Plus className="h-3.5 w-3.5" /> {L('Add a day', 'ضيف يوم')}</Button>}
                    {g.decided && !dirty && <Button size="sm" variant="ghost" className="h-8 gap-1 text-xs" onClick={() => onClear(g.id)}><Undo2 className="h-3.5 w-3.5" /> {L('Keep the normal times', 'خليه على مواعيده العادية')}</Button>}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-800">{L('In the period', 'في الفترة')}: {c.off ? L('no sessions', 'مفيش حصص') : text(c.slots, g.minutes) || '—'}</p>
              )}
            </li>
          )
        })}
      </ul>

      {canEdit && changed > 0 && (
        <div className="sticky bottom-20 z-10 flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 shadow-lg md:bottom-4">
          <span className="text-sm text-amber-900">{L(`${changed} group(s) changed`, `${arCount(changed, AR_NOUN.group)} اتعدّل`)}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft({})}>{L('Undo', 'تراجع')}</Button>
            <Button size="sm" disabled={saving} onClick={() => void onSave(Object.entries(draft).map(([classSectionId, v]) => ({ classSectionId, ...v }))).then(() => setDraft({}), () => undefined)}>{L('Save', 'احفظ')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
