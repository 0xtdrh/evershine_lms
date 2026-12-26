'use client'
/** KITS STAGE 1 — small shared pieces for the inventory screens (labels, types, the unit actions panel). */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CONDITION_LABEL, LOC_LABEL, MOVE_LABEL, FORM_LABEL, CATEGORY_LABEL, type UnitAction } from '@/lib/inventory/rules'
import { Loader2 } from 'lucide-react'

export const lab = (m: Record<string, [string, string]>, k: string | null | undefined) => (k && m[k] ? L(m[k][0], m[k][1]) : k ?? '')
export const locLabel = (k?: string | null) => lab(LOC_LABEL, k)
export const condLabel = (k?: string | null) => lab(CONDITION_LABEL, k)
export const moveLabel = (k?: string | null) => lab(MOVE_LABEL, k)
export const formLabel = (k?: string | null) => lab(FORM_LABEL, k)
export const catLabel = (k?: string | null) => lab(CATEGORY_LABEL, k)
export const when = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
export const condTone = (c: string) => (c === 'OK' ? 'bg-emerald-50 text-emerald-700' : c === 'MISSING' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700')
export const selectCls = 'h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm'

export interface Place { id: string; name: string; kind: string; mode: 'KEEP' | 'CARRY' }
export interface UnitRow {
  id: string; code: string; serial: string | null; label: string | null; itemId: string; itemAr: string; itemEn: string; form: string; category: string
  campusId: string; campusName: string; shelf: string | null; locType: string; holderId: string | null; holderName: string; dueBackAt: string | null; overdue: boolean
  condition: string; missingCount: number; sessionsUsed: number; nextMaintenanceAt: string | null; cost: number | null
}
export interface UnitDetail extends UnitRow {
  missing: Record<string, number>
  components: { partId: string; qty: number; nameAr: string; nameEn: string }[]
  prices: { sale: number | null; rent: number | null; deposit: number | null }
  actions: UnitAction[]
  canSell: boolean
  history: { id: string; at: string; kind: string; by: string; from: string; to: string; condition: string | null; cost: number | null; note: string | null; missing: { name: string; qty: number }[]; invoiceId: string | null }[]
}

const ACTION_LABEL: Record<UnitAction, [string, string]> = {
  CHECKOUT: ['Take it', 'استلم'], CHECKIN: ['Return it', 'رجّع'], TRANSFER: ['Move to another place', 'انقل لمكان تاني'], DAMAGE: ['Mark damaged', 'تالف'],
  LOST: ['Mark lost', 'ضايع'], FOUND: ['Found', 'اتلقى'], MAINT_START: ['Send to maintenance', 'دخّل الصيانة'], MAINT_END: ['Back from maintenance', 'خرج من الصيانة'],
  REFILL: ['Parts completed', 'كمّلت القطع'], RETURN: ['Returned by the child', 'رجع من الطفل'], WRITE_OFF: ['Write off', 'اشطب'], MOVE_SHELF: ['Change shelf', 'غيّر الرف'],
}
export const actionLabel = (a: UnitAction) => L(ACTION_LABEL[a][0], ACTION_LABEL[a][1])

/**
 * The actions of one unit: the FIRST allowed action is the big button; the rest under «more». Return asks for missing
 * parts from the component list (and «damaged»). Take for someone else (staff) asks who.
 */
export function UnitActions({ unit, places, staff, onDone, scanned }: { unit: UnitDetail; places: Place[]; staff?: { id: string; name: string }[]; onDone: () => void; /** opened by its label */ scanned?: boolean }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState<UnitAction | null>(null)
  const [missing, setMissing] = useState<Record<string, number>>({})
  const [damaged, setDamaged] = useState(false)
  const [holderId, setHolderId] = useState('')
  const [toCampusId, setTo] = useState('')
  const [shelf, setShelf] = useState('')
  const [note, setNote] = useState('')
  const [cost, setCost] = useState('')
  const run = useMutation({
    mutationFn: (action: UnitAction) => fetchApi<{ code: string; notedMissing: number }>(`/api/inventory/units/${unit.id}`, {
      method: 'POST', body: JSON.stringify({ action, missing, damaged, holderId: holderId || undefined, toCampusId: toCampusId || undefined, shelf: shelf || undefined, note: note || undefined, cost: cost ? Number(cost) : undefined, scanned }),
    }),
    onSuccess: (r, action) => {
      notify.success(`${actionLabel(action)} ✓ ${r.code}${r.notedMissing ? L(` — ${r.notedMissing} part(s) missing noted`, ` — اتسجل ناقص ${r.notedMissing}`) : ''}`)
      setOpen(null); setMissing({}); setDamaged(false); setNote(''); setCost('')
      qc.invalidateQueries({ queryKey: ['inventory'] })
      onDone()
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!unit.actions.length) return <p className="text-sm text-slate-500">{L('Nothing to do with this unit now.', 'مفيش حاجة تتعمل في الوحدة دي دلوقتي.')}</p>
  const [first, ...rest] = unit.actions
  const needsForm = (a: UnitAction) => ['CHECKIN', 'RETURN', 'TRANSFER', 'MOVE_SHELF', 'MAINT_START', 'MAINT_END', 'DAMAGE', 'LOST', 'WRITE_OFF'].includes(a) || (a === 'CHECKOUT' && (!!staff?.length || !scanned))
  const go = (a: UnitAction) => (needsForm(a) ? setOpen(a) : run.mutate(a))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="lg" className="min-w-40 flex-1 sm:flex-none" disabled={run.isPending} onClick={() => go(first)}>
          {run.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{actionLabel(first)}
        </Button>
        {rest.map((a) => <Button key={a} variant="outline" size="sm" onClick={() => go(a)}>{actionLabel(a)}</Button>)}
      </div>
      {open && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="font-semibold">{actionLabel(open)}</p>
          {open === 'CHECKOUT' && staff?.length ? (
            <label className="block text-sm">{L('Who takes it', 'مين هيستلم')}
              <select className={selectCls} value={holderId} onChange={(e) => setHolderId(e.target.value)}>
                <option value="">{L('Me', 'أنا')}</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          ) : null}
          {(open === 'CHECKIN' || open === 'RETURN') && (
            <div className="space-y-2">
              {unit.components.length ? <p className="text-sm text-slate-600">{L('Mark what did NOT come back (0 = complete):', 'علّم اللي مارجعش (0 = كامل):')}</p> : null}
              {unit.components.map((c) => (
                <div key={c.partId} className="flex items-center justify-between gap-2 text-sm">
                  <span>{L(c.nameEn || c.nameAr, c.nameAr)} <span className="text-slate-400">/ {c.qty}</span></span>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => setMissing((m) => ({ ...m, [c.partId]: Math.max(0, (m[c.partId] ?? 0) - 1) }))}>−</Button>
                    <span className="w-8 text-center tabular-nums">{missing[c.partId] ?? 0}</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => setMissing((m) => ({ ...m, [c.partId]: Math.min(c.qty, (m[c.partId] ?? 0) + 1) }))}>+</Button>
                  </div>
                </div>
              ))}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={damaged} onChange={(e) => setDamaged(e.target.checked)} /> {L('It came back damaged', 'رجعت تالفة')}</label>
            </div>
          )}
          {open === 'TRANSFER' && (
            <label className="block text-sm">{L('To', 'إلى')}
              <select className={selectCls} value={toCampusId} onChange={(e) => setTo(e.target.value)}>
                <option value="">—</option>
                {places.filter((p) => p.id !== unit.campusId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {(open === 'TRANSFER' || open === 'MOVE_SHELF') && <Input placeholder={L('Shelf (optional)', 'الرف (اختياري)')} value={shelf} onChange={(e) => setShelf(e.target.value)} />}
          {(open === 'MAINT_START' || open === 'MAINT_END') && <Input inputMode="decimal" placeholder={L('Cost (optional)', 'التكلفة (اختياري)')} value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ''))} />}
          {!scanned && (open === 'CHECKOUT' || open === 'TRANSFER') && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">{L('The label was not scanned: open it by a scan, or write why if that is allowed (it stays in the history).', 'الملصق ماتمسحش: افتحها بالمسح، أو اكتب السبب لو مسموح (بيفضل في تاريخها).')}</p>}
          <Input placeholder={!scanned && (open === 'CHECKOUT' || open === 'TRANSFER') ? L('Why without a scan? e.g. the label fell off', 'ليه من غير مسح؟ مثلًا الملصق وقع') : L('Note (optional)', 'ملاحظة (اختياري)')} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button disabled={run.isPending || (open === 'TRANSFER' && !toCampusId)} onClick={() => run.mutate(open)}>{run.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Confirm', 'تأكيد')}</Button>
            <Button variant="ghost" onClick={() => setOpen(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
