'use client'

/** S849: a substitute per group before somebody leaves · S2685: the hand-over sheet after. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { send } from '@/components/payroll/shared'
import type { GroupTo, handoverList } from '@/lib/staff/handover'
import type { exitSheet } from '@/lib/staff/exit'

export function GroupPicker({ id, value, onChange }: { id: string; value: GroupTo[]; onChange: (v: GroupTo[]) => void }) {
  const ar = useI18n().locale === 'ar'
  const { data } = useQuery({ queryKey: ['handover', id], queryFn: () => fetchApi<Awaited<ReturnType<typeof handoverList>>>(`/api/staff/${id}/handover`) })
  if (!data) return <Skeleton className="h-24 w-full rounded-xl" />
  const set = (groupId: string, teacherId: string) => onChange(data.map((g) => (g.id === groupId ? { groupId, teacherId: teacherId || null } : value.find((x) => x.groupId === g.id) ?? { groupId: g.id, teacherId: null })))
  return (
    <div className="space-y-2" data-testid="group-picker"><p className="font-semibold text-slate-900">{L('Who takes each group?', 'مين ياخد كل جروب؟')}</p>
      {data.map((g) => { const now = value.find((x) => x.groupId === g.id)?.teacherId ?? '', c = g.candidates.find((x) => x.teacherId === now); return (
        <label key={g.id} className="block rounded-xl border border-slate-200 bg-white p-3"><span className="font-semibold text-slate-900">{g.label}</span> <span className="text-xs text-slate-600">{(Array.isArray(g.slots) ? (g.slots as { dayOfWeek: number; time: string }[]) : []).map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join('، ')} · {g.place}</span>
          <select className="mt-1 h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={now} onChange={(e) => set(g.id, e.target.value)}><option value="">{g.candidates.length ? L('Nobody yet', 'لسه محدش') : L('Nobody can teach it: hire or write who can', 'مفيش حد يقدر يدرّسه')}</option>{g.candidates.map((x) => <option key={x.teacherId} value={x.teacherId}>{x.name}{x.why ? ` — ${ar ? x.why.ar : x.why.en}` : L(' — free', ' — فاضي')}</option>)}</select>
          {c?.why && <span className="mt-1 block text-xs text-amber-800">{ar ? c.why.ar : c.why.en}</span>}</label>) })}
    </div>
  )
}

export function ExitSheet({ id }: { id: string }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient(), [note, setNote] = useState<string | null>(null), [tick, setTick] = useState<{ key: string; on: boolean } | null>(null)
  const { data: s } = useQuery({ queryKey: ['exit', id], queryFn: () => fetchApi<Awaited<ReturnType<typeof exitSheet>>>(`/api/staff/${id}/exit`) })
  if (!s?.leaving) return null
  const go = async (body: object) => { if (await send(`/api/staff/${id}/exit`, 'PATCH', body)) await qc.invalidateQueries({ queryKey: ['exit', id] }) }
  const open = s.items.filter((i) => i.left > 0).length + s.checks.filter((c) => !c.done).length
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid="exit-sheet">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-slate-900">{L('Hand-over and last account', 'التسليم وآخر حساب')}</h2>{s.closed ? <StatusPill tone="good">{L('Closed by', 'قفلها')} {s.closed.by}</StatusPill> : <StatusPill tone={open ? 'wait' : 'good'}>{open ? L(`${open} still open`, `فاضل ${open}`) : L('Everything is done', 'كله خلص')}</StatusPill>}</div>
      <ul className="grid gap-x-6 sm:grid-cols-2">{s.items.map((i) => <li key={i.key} className="flex justify-between gap-2 border-b border-slate-100 py-2"><span className="text-slate-800">{i.left ? '○' : '✓'} {ar ? i.ar : i.en}</span>{i.left > 0 && <b className="text-amber-800">{L('left', 'فاضل')} {i.left}</b>}</li>)}</ul>
      {s.kits.length > 0 && <p className="text-slate-700">{s.kits.join('، ')}</p>}
      <div className="grid gap-x-6 sm:grid-cols-2">{s.checks.map((c) => <label key={c.key} className="flex min-h-11 items-center gap-2 text-slate-800"><input type="checkbox" className="h-5 w-5" checked={tick?.key === c.key ? tick.on : c.done} disabled={!!s.closed || !!tick} onChange={async (e) => { const on = e.target.checked; setTick({ key: c.key, on }); await go({ check: c.key, on }); setTick(null) }} />{ar ? c.ar : c.en}{c.by && <span className="text-xs text-slate-500">({c.by})</span>}</label>)}</div>
      <p className="text-xs text-slate-600">{L(`Leave not taken: ${s.leaveLeft} days (to know only, no money is added by itself).`, `إجازات ماتاخدتش: ${arCount(Math.max(0, s.leaveLeft), AR_NOUN.day)} (للعلم بس، مفيش فلوس بتتضاف لوحدها).`)}</p>
      {!s.closed && <><Textarea rows={2} placeholder={L('Note (why something stays open)', 'ملاحظة (ليه في حاجة فضلت مفتوحة)')} value={note ?? s.note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex gap-2">{note !== null && note !== s.note && <Button variant="outline" className="h-11 bg-white" onClick={() => go({ note })}>{L('Save the note', 'احفظ الملاحظة')}</Button>}{s.stopped && <Button className="h-11" onClick={() => go({ ...(note !== null && { note }), close: true })}>{L('Close the hand-over', 'اقفل التسليم')}</Button>}</div></>}
      {s.closed && s.note && <p className="text-slate-700">{s.note}</p>}
    </section>
  )
}
