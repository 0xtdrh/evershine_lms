'use client'
/** 2-ج (S2768): the kit at home, on the child's screen (the parent home takes no new card, S600): what is in it, when it goes back, how much, «keep it longer» and «a part is missing». Nothing rented = nothing shown. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, Package } from 'lucide-react'

interface Kit { unitId: string; studentId: string; code: string; nameAr: string; nameEn: string; child: string; dueBackAt: string | null; late: boolean; monthly: number | null; canExtend: boolean; parts: { partId: string; nameAr: string; nameEn: string; qty: number; missing: number }[]; asks: { id: string; kind: 'EXTEND' | 'MISSING'; months: number | null; status: string; answer: string | null }[] }

const day = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })

export function RentedKits({ studentId }: { studentId: string }) {
  useI18n()
  const qc = useQueryClient()
  const { data: all } = useQuery({ queryKey: ['rented-kits'], queryFn: () => fetchApi<Kit[]>('/api/guardian-portal/kits'), staleTime: 60_000, retry: false })
  const data = all?.filter((k) => k.studentId === studentId)
  const [open, setOpen] = useState<{ k: Kit; kind: 'EXTEND' | 'MISSING' } | null>(null)
  const [months, setMonths] = useState(1)
  const [parts, setParts] = useState<Record<string, number>>({})
  const [note, setNote] = useState('')
  const ask = (k: Kit, kind: 'EXTEND' | 'MISSING') => { setMonths(1); setParts({}); setNote(''); setOpen({ k, kind }) }
  const send = useMutation({
    mutationFn: () => fetchApi('/api/guardian-portal/kits', { method: 'POST', body: JSON.stringify({ unitId: open!.k.unitId, kind: open!.kind, months, parts, note }) }),
    onSuccess: () => { notify.success(L('Sent. We will answer you here.', 'وصلتنا. هنرد عليك هنا.')); setOpen(null); qc.invalidateQueries({ queryKey: ['rented-kits'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  return (
    <section className="space-y-2">
      {data.map((k) => {
        const waiting = (kind: string) => k.asks.some((a) => a.kind === kind && a.status === 'NEW'), last = k.asks.find((a) => a.status !== 'NEW')
        return (
          <div key={k.unitId} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-sky-50 p-2 text-sky-700"><Package className="h-6 w-6" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{L(k.nameEn || k.nameAr, k.nameAr)}</p>
                <p className="text-xs text-slate-600">{L(`With ${k.child}`, `مع ${k.child}`)}{k.monthly !== null && ` · ${L(`${k.monthly} EGP a month`, `${k.monthly} ج.م في الشهر`)}`}</p>
                {k.dueBackAt && <p className={`mt-1 text-sm font-semibold ${k.late ? 'text-red-700' : 'text-slate-800'}`}>{k.late ? L(`It was due on ${day(k.dueBackAt)}`, `كان ميعاده ${day(k.dueBackAt)}`) : L(`Give it back by ${day(k.dueBackAt)}`, `يرجع لحد ${day(k.dueBackAt)}`)}</p>}
              </div>
            </div>
            {k.parts.length > 0 && (
              <details className="text-sm"><summary className="min-h-9 cursor-pointer font-medium text-slate-700">{L(`What is in it (${k.parts.length})`, `فيه إيه (${k.parts.length})`)}</summary>
                <ul className="mt-1 grid grid-cols-2 gap-1 text-slate-700">{k.parts.map((p) => <li key={p.partId}>{L(p.nameEn || p.nameAr, p.nameAr)} × {p.qty}{p.missing > 0 && <span className="text-amber-700"> ({L(`${p.missing} missing`, `ناقص ${p.missing}`)})</span>}</li>)}</ul>
              </details>
            )}
            {last && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700">{last.kind === 'EXTEND' ? L('Keep it longer', 'المدّ') : L('Missing part', 'القطعة الناقصة')}: {last.status === 'DONE' ? L('done', 'تم') : L('not possible', 'ماينفعش')}{last.answer && ` · ${last.answer}`}</p>}
            <div className="grid grid-cols-2 gap-2">
              {k.canExtend && <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={waiting('EXTEND')} onClick={() => ask(k, 'EXTEND')}>{waiting('EXTEND') ? L('We are looking at it', 'بنشوف طلبك') : L('Keep it longer', 'عايز أمدّ')}</Button>}
              <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={waiting('MISSING')} onClick={() => ask(k, 'MISSING')}>{waiting('MISSING') ? L('We are looking at it', 'بنشوف طلبك') : L('A part is missing', 'فيه قطعة ناقصة')}</Button>
            </div>
          </div>
        )
      })}
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
          <DialogHeader><DialogTitle>{open.kind === 'EXTEND' ? L('Keep the kit longer', 'مدّ الكيت') : L('What is missing?', 'ناقص إيه؟')}</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            {open.kind === 'EXTEND' ? (
              <>
                <div className="grid grid-cols-3 gap-2">{[1, 2, 3].map((m) => <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)} className={`min-h-11 rounded-xl border text-sm font-semibold ${months === m ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200'}`}>{m === 1 ? L('1 month', 'شهر') : m === 2 ? L('2 months', 'شهرين') : L('3 months', '3 شهور')}</button>)}</div>
                {open.k.monthly !== null && <p className="text-slate-700">{L(`That is ${open.k.monthly * months} EGP, after we say yes.`, `يعني ${open.k.monthly * months} ج.م، بعد ما نوافق.`)}</p>}
              </>
            ) : open.k.parts.map((p) => (
              <div key={p.partId} className="flex items-center justify-between gap-2"><span>{L(p.nameEn || p.nameAr, p.nameAr)}</span>
                <span className="flex items-center gap-1"><Button type="button" size="sm" variant="outline" aria-label={L('Less', 'أقل')} onClick={() => setParts((x) => ({ ...x, [p.partId]: Math.max(0, (x[p.partId] ?? 0) - 1) }))}>−</Button><span className="w-8 text-center tabular-nums">{parts[p.partId] ?? 0}</span><Button type="button" size="sm" variant="outline" aria-label={L('More', 'أكتر')} onClick={() => setParts((x) => ({ ...x, [p.partId]: Math.min(p.qty, (x[p.partId] ?? 0) + 1) }))}>+</Button></span></div>
            ))}
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={L('Anything to add? (optional)', 'عايز تضيف حاجة؟ (اختياري)')} />
            <Button className="w-full" disabled={send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Send', 'ابعت')}</Button>
          </div>
        </DialogContent></Dialog>
      )}
    </section>
  )
}
