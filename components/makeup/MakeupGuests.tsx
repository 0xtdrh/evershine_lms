'use client'

/** a05: children of another group who make up a missed session with this one today — marked on their own, not in the group's attendance. */
import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { MedicalMark } from '@/components/students/MedicalMark'

export interface Guest { id: string; studentId: string; name: string; from: string; missedDate: string; status: string; note: string | null; hasMedical: boolean }
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', day: 'numeric', month: 'long' })

export function MakeupGuests({ guests, onDone }: { guests?: Guest[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  if (!guests?.length) return null
  const mark = async (id: string, status: 'ATTENDED' | 'MISSED') => {
    setBusy(true)
    try { await fetchApi(`/api/makeup/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); notify.success(L('Saved', 'اتحفظ')); onDone() } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const btn = (on: boolean, tone: string) => `min-h-11 rounded-lg border px-4 text-sm font-semibold disabled:opacity-50 ${on ? tone : 'border-slate-300 bg-white text-slate-800'}`
  return (
    <section className="space-y-2 rounded-2xl border border-violet-200 bg-violet-50 p-3" data-testid="makeup-guests">
      <h3 className="text-sm font-bold text-violet-900">{L('Making up a session today', 'ضيوف بيعوّضوا حصة')}</h3>
      {guests.map((g) => (
        <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2.5">
          <div className="min-w-0 text-sm"><b className="text-slate-900">{g.name}</b><p className="text-xs text-slate-600">{L(`From ${g.from}, missed ${day(g.missedDate)}`, `من ${g.from}، فاتته حصة ${day(g.missedDate)}`)}{g.note ? ` · ${g.note}` : ''}</p>{g.hasMedical && <MedicalMark studentId={g.studentId} />}</div>
          <div className="flex gap-2"><button type="button" disabled={busy} aria-pressed={g.status === 'ATTENDED'} className={btn(g.status === 'ATTENDED', 'border-emerald-600 bg-emerald-600 text-white')} onClick={() => mark(g.id, 'ATTENDED')}>{L('Came', 'حضر')}</button><button type="button" disabled={busy} aria-pressed={g.status === 'MISSED'} className={btn(g.status === 'MISSED', 'border-rose-600 bg-rose-600 text-white')} onClick={() => mark(g.id, 'MISSED')}>{L('Did not come', 'ماجاش')}</button></div>
        </div>
      ))}
    </section>
  )
}
