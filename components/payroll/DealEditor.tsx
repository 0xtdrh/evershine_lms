'use client'

/** Writes a deal: pick the pieces, fill each one, choose the first day. */
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { dealSchema, METRIC_LABEL, METRICS, PIECE_LABEL, PIECES, type Piece, type PieceType } from '@/lib/payroll/rules'
import { Field, selectClass, send, type DealsData } from './shared'

const fresh = (type: PieceType): Piece => ({ id: Math.random().toString(36).slice(2, 10), type, amount: 0, pct: null, label: null, metric: type === 'TARGET' ? 'STUDENTS' : null, target: null, placeIds: [], partnerId: null })

export function DealEditor({ data, userId, start, onClose, onSaved }: { data: DealsData; userId: string; start: Piece[]; onClose: () => void; onSaved: () => void }) {
  const [pieces, setPieces] = useState<Piece[]>(start.length ? start : [fresh('FIXED')])
  const [from, setFrom] = useState(`${cairoToday().slice(0, 7)}-01`), [to, setTo] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const set = (id: string, v: Partial<Piece>) => setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, ...v } : p)))
  const save = async () => {
    const v = dealSchema.safeParse({ userId, fromDate: from, toDate: to || null, pieces, note: note || null })
    if (!v.success) { notify.error(v.error.errors[0]?.message ?? L('Check the pieces', 'راجع القطع')); return }
    setBusy(true)
    if (await send('/api/payroll/deals', 'POST', v.data)) onSaved()
    setBusy(false)
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{L('Pay deal', 'اتفاق أجر')}: {data.people.find((p) => p.id === userId)?.name}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {pieces.map((p) => (
            <section key={p.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2"><div><h4 className="font-semibold text-slate-900">{L(PIECE_LABEL[p.type].en, PIECE_LABEL[p.type].ar)}</h4><p className="text-xs text-slate-500">{L(PIECE_LABEL[p.type].hintEn, PIECE_LABEL[p.type].hintAr)}</p></div>
                <button type="button" className="grid h-11 w-11 place-items-center text-rose-700" aria-label={L('Remove this piece', 'شيل القطعة دي')} onClick={() => setPieces((ps) => ps.filter((x) => x.id !== p.id))}><Trash2 className="h-4 w-4" aria-hidden /></button></div>
              <div className="grid grid-cols-2 gap-2">
                {p.type === 'ALLOWANCE' && <Field label={L('What for?', 'عن إيه؟')}><Input className="h-11" value={p.label ?? ''} onChange={(e) => set(p.id, { label: e.target.value })} /></Field>}
                {p.type === 'PERCENT' ? <Field label={L('Percentage', 'النسبة %')}><Input className="h-11" inputMode="decimal" value={p.pct ?? ''} onChange={(e) => set(p.id, { pct: e.target.value as never })} /></Field>
                  : <Field label={L('Amount (EGP)', 'المبلغ (ج.م)')}><Input className="h-11" inputMode="decimal" value={p.amount || ''} onChange={(e) => set(p.id, { amount: e.target.value as never })} /></Field>}
                {p.type === 'TARGET' && <><Field label={L('Goal', 'الهدف')}><Input className="h-11" inputMode="numeric" value={p.target ?? ''} onChange={(e) => set(p.id, { target: e.target.value as never })} /></Field>
                  <Field label={L('Of what', 'من إيه')}><select className={selectClass} value={p.metric ?? 'STUDENTS'} onChange={(e) => set(p.id, { metric: e.target.value as never })}>{METRICS.map((m) => <option key={m} value={m}>{L(METRIC_LABEL[m].en, METRIC_LABEL[m].ar)}</option>)}</select></Field></>}
                {data.partners.length > 0 && <Field label={L('Who carries it?', 'مين بيدفعها؟')}><select className={selectClass} value={p.partnerId ?? ''} onChange={(e) => set(p.id, { partnerId: e.target.value || null })}><option value="">TechNova</option>{data.partners.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
              </div>
              {(p.type === 'SESSION' || p.type === 'PERCENT' || (p.type === 'TARGET' && p.metric !== 'STUDENTS')) && <fieldset><legend className="text-xs text-slate-600">{p.type === 'PERCENT' ? L('Which places?', 'أنهي أماكن؟') : L('Which places? (none = all)', 'أنهي أماكن؟ (من غير اختيار = كله)')}</legend>
                <div className="mt-1 flex flex-wrap gap-2">{data.places.map((c) => { const on = p.placeIds.includes(c.id); return <button key={c.id} type="button" aria-pressed={on} className={`min-h-11 rounded-full border px-3 text-sm ${on ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700'}`} onClick={() => set(p.id, { placeIds: on ? p.placeIds.filter((x) => x !== c.id) : [...p.placeIds, c.id] })}>{c.name}</button> })}</div></fieldset>}
            </section>
          ))}
          <div className="flex flex-wrap gap-2">{PIECES.map((t) => <Button key={t} type="button" size="sm" variant="outline" className="h-11 gap-1 bg-white" onClick={() => setPieces((ps) => [...ps, fresh(t)])}><Plus className="h-4 w-4" aria-hidden />{L(PIECE_LABEL[t].en, PIECE_LABEL[t].ar)}</Button>)}</div>
          <div className="grid grid-cols-2 gap-2"><Field label={L('From', 'يبدأ')} hint={L('The deal before it ends the day before.', 'الاتفاق اللي قبله بيقف قبلها بيوم.')}><DateInput value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label={L('To (empty = open)', 'لحد (فاضي = مفتوح)')}><DateInput value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
          <Field label={L('Note', 'ملاحظة')}><Input className="h-11" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button className="h-11 w-full" disabled={busy || !pieces.length} onClick={save}>{L('Save the deal', 'احفظ الاتفاق')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
