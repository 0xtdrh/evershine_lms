'use client'

/**
 * «Which times suit?» (owner 13/12 piece 3): tick every time that suits, or «none suits» and choose what to do instead.
 * The same form on the parent home and for staff who write the answer down after a phone call.
 */

import { useState } from 'react'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { compactSlots, type Slot } from '@/lib/groups/slot-text'
import type { VoteOption, Wish } from '@/lib/groups/gather-join-rules'

export interface VoteBody { picks: string[]; wish: Wish | null; toGroupId: string | null }
export interface OtherGroup { id: string; label: string; slots: Slot[] }

export function VoteForm({ options, others, start, pending, onSend }: { options: VoteOption[]; others: OtherGroup[]; start?: { picks: string[] } | null; pending: boolean; onSend: (b: VoteBody) => void }) {
  const { dir } = useI18n()
  const [picks, setPicks] = useState<string[]>(start?.picks ?? [])
  const [none, setNone] = useState(false)
  const [choice, setChoice] = useState<string | null>(null)
  const text = (s: unknown) => compactSlots(s as Slot[], dayName, dir === 'rtl')
  const row = 'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border bg-white px-3 py-2 text-sm text-slate-900'
  const on = (v: boolean) => (v ? 'border-sky-600' : 'border-slate-200')
  const body: VoteBody = none
    ? { picks: [], wish: choice === 'WAIT' || choice === 'STOP' ? choice : choice ? 'OTHER' : null, toGroupId: choice && choice !== 'WAIT' && choice !== 'STOP' ? choice : null }
    : { picks, wish: null, toGroupId: null }
  return (
    <div className="space-y-2">
      {!none && options.map((o) => (
        <label key={o.id} className={`${row} ${on(picks.includes(o.id))}`}>
          <input type="checkbox" className="h-5 w-5 accent-sky-700" checked={picks.includes(o.id)} onChange={(e) => setPicks(e.target.checked ? [...picks, o.id] : picks.filter((p) => p !== o.id))} />
          <span className="font-medium">{text(o.slots)}</span>
        </label>
      ))}
      <label className={`${row} ${on(none)}`}>
        <input type="checkbox" className="h-5 w-5 accent-sky-700" checked={none} onChange={(e) => setNone(e.target.checked)} />
        <span>{L('None of them suits', 'ولا واحد مناسب')}</span>
      </label>
      {none && (
        <fieldset className="space-y-2 ps-4">
          <legend className="pb-1 text-xs text-slate-600">{L('What do you prefer?', 'تفضّلوا إيه؟')}</legend>
          {[{ id: 'WAIT', label: L('Stay on the waiting list until a suitable time opens', 'نفضل في قايمة الانتظار لحد ما ميعاد مناسب يفتح') }, ...others.map((g) => ({ id: g.id, label: L(`Move to ${g.label} · ${text(g.slots)}`, `ننقل لـ ${g.label} · ${text(g.slots)}`) })), { id: 'STOP', label: L('Stop for now. Money in the wallet can be withdrawn from «Money»', 'نقف دلوقتي. والفلوس اللي في المحفظة تقدروا تسحبوها من «الفلوس»') }].map((c) => (
            <label key={c.id} className={`${row} ${on(choice === c.id)}`}>
              <input type="radio" name="instead" className="h-5 w-5 shrink-0 accent-sky-700" checked={choice === c.id} onChange={() => setChoice(c.id)} /><span>{c.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <button type="button" disabled={pending || (none ? !choice : !picks.length)} onClick={() => onSend(body)} className="min-h-11 w-full rounded-xl bg-sky-700 text-sm font-bold text-white disabled:opacity-50">{L('Send the answer', 'ابعت الرد')}</button>
    </div>
  )
}
