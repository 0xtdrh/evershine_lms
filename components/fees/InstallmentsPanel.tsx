'use client'

/** Batch B (owner 5/12) — an invoice's instalment parts: paid / late / coming; staff with fees:update can change them. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'

type Part = { n: number; amount: number; dueDate: string; paid: number; left: number; state: 'PAID' | 'PARTIAL' | 'LATE' | 'DUE_SOON' | 'UPCOMING' | 'CUT' }
type Cut = { why: 'TRANSFER'; day: string; toGroup: string | null } | { why: 'TOTAL' } | null
type Sched = { total: number; parts: Part[]; next?: Part | null; lateAmount: number; cut?: Cut } | null
const ST: Record<Part['state'], [string, string, string]> = {
  PAID: ['Paid', 'اتدفع', 'bg-emerald-100 text-emerald-800'],
  PARTIAL: ['Part paid', 'اتدفع جزء', 'bg-amber-100 text-amber-800'],
  LATE: ['Late', 'متأخر', 'bg-rose-100 text-rose-800'],
  DUE_SOON: ['Due soon', 'قرّب', 'bg-amber-100 text-amber-800'],
  UPCOMING: ['Coming', 'جاي', 'bg-slate-100 text-slate-700'],
  CUT: ['Not owed', 'اتشال', 'bg-slate-100 text-slate-400 line-through'],
}
export const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** S1051: the small line under a part that was taken off */
export function cutText(cut: Cut | undefined): string {
  if (!cut) return L('Taken off: the invoice total went down', 'اتشال: إجمالي الفاتورة قلّ')
  if (cut.why === 'TRANSFER') {
    const d = fmtDate(cut.day)
    return cut.toGroup
      ? L(`Taken off: moved to ${cut.toGroup} on ${d}`, `اتشال: اتنقل لجروب ${cut.toGroup} يوم ${d}`)
      : L(`Taken off: moved to another group on ${d}`, `اتشال: اتنقل لجروب تاني يوم ${d}`)
  }
  return L('Taken off: the invoice total went down', 'اتشال: إجمالي الفاتورة قلّ')
}

export function PartsList({ parts, cut }: { parts: Part[]; cut?: Cut }) {
  return (
    <div className="divide-y divide-slate-100 text-sm">
      {parts.map((p) => (
        <div key={p.n} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2">
          <span className="w-14 text-slate-500">{L(`Part ${p.n}`, `قسط ${p.n}`)}</span>
          <span className="flex-1 font-semibold text-slate-900">{p.amount.toLocaleString('en-US')} {L('EGP', 'ج.م')}</span>
          <span className="text-slate-500">{fmtDate(p.dueDate)}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ST[p.state][2]}`}>{L(ST[p.state][0], ST[p.state][1])}</span>
          {p.state === 'CUT' && <span className="basis-full ps-16 text-[11px] text-slate-500" data-testid="cut-reason">{cutText(cut)}</span>}
        </div>
      ))}
    </div>
  )
}

/** S2557: what is really asked now on an instalment invoice — the next part, not the whole invoice (null = no instalments, or the last part). */
export function useNextPart(invoiceId: string | undefined, enabled = true): Part | null {
  const { data } = useQuery({ queryKey: ['invoice-installments', invoiceId], queryFn: () => fetchApi<Sched>(`/api/fees/${invoiceId}/installments`), enabled: enabled && !!invoiceId })
  return data?.next ?? null
}

export function InstallmentsPanel({ invoiceId, canEdit }: { invoiceId: string; canEdit: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['invoice-installments', invoiceId], queryFn: () => fetchApi<Sched>(`/api/fees/${invoiceId}/installments`) })
  const [edit, setEdit] = useState<{ amount: number; dueDate: string }[] | null>(null)
  const save = useMutation({
    mutationFn: (parts: { amount: number; dueDate: string }[]) => fetchApi<Sched>(`/api/fees/${invoiceId}/installments`, { method: 'PUT', body: JSON.stringify({ parts }) }),
    onSuccess: (x) => { qc.setQueryData(['invoice-installments', invoiceId], x); setEdit(null); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const total = Math.round((edit ?? []).reduce((a, p) => a + (Number(p.amount) || 0), 0) * 100) / 100
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 print:hidden" data-testid="installments-panel">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">{L('Instalments', 'الأقساط')}</h3>
        {canEdit && !edit && <button type="button" onClick={() => setEdit(data.parts.map((p) => ({ amount: p.amount, dueDate: p.dueDate })))} className="text-xs font-semibold text-indigo-700">{L('Change', 'عدّل')}</button>}
      </div>
      {data.lateAmount > 0 && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{L(`${data.lateAmount} EGP late`, `${data.lateAmount} ج.م متأخرين`)}</p>}
      {!edit ? <PartsList parts={data.parts} cut={data.cut} /> : (
        <div className="space-y-2 text-sm">
          {edit.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-14 text-slate-500">{L(`Part ${i + 1}`, `قسط ${i + 1}`)}</span>
              <input type="number" min={1} className="h-10 w-28 rounded-lg border border-slate-200 px-2" value={p.amount} onChange={(e) => setEdit(edit.map((x, n) => (n === i ? { ...x, amount: Number(e.target.value) } : x)))} />
              <input type="date" className="h-10 rounded-lg border border-slate-200 px-2" value={p.dueDate} onChange={(e) => setEdit(edit.map((x, n) => (n === i ? { ...x, dueDate: e.target.value } : x)))} />
              {edit.length > 1 && <button type="button" className="text-xs text-rose-600" onClick={() => setEdit(edit.filter((_, n) => n !== i))}>{L('Remove', 'شيل')}</button>}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {edit.length < 6 && <button type="button" className="text-xs text-indigo-700" onClick={() => setEdit([...edit, { amount: 0, dueDate: edit[edit.length - 1]?.dueDate ?? '' }])}>{L('Add a part', 'ضيف قسط')}</button>}
            <span className={Math.abs(total - data.total) < 0.01 ? 'text-xs text-emerald-700' : 'text-xs text-rose-600'}>{L(`${total} of ${data.total}`, `${total} من ${data.total}`)}</span>
            <button type="button" onClick={() => setEdit(null)} className="ms-auto h-9 rounded-lg border border-slate-200 px-3 text-xs">{L('Cancel', 'إلغاء')}</button>
            <button type="button" disabled={save.isPending} onClick={() => save.mutate(edit)} className="h-9 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white">{L('Save', 'احفظ')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
