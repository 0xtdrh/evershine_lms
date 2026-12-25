'use client'
/** 2-ج (S2768): what families ask about the kits they rent (keep it longer · a part is missing) and the answer. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { when } from './shared'
import { Home, Loader2 } from 'lucide-react'

interface Ask { id: string; kind: 'EXTEND' | 'MISSING'; status: string; months: number | null; note: string | null; answer: string | null; at: string; studentId: string; student: string; code: string; unitId: string; itemAr: string; itemEn: string; dueBackAt: string | null; price: number | null; parts: { nameAr: string; nameEn: string; qty: number }[] }

export function RentedTab() {
  const qc = useQueryClient()
  const asks = useQuery({ queryKey: ['inventory', 'rent-asks'], queryFn: () => fetchApi<Ask[]>('/api/inventory/rent-asks') })
  const [open, setOpen] = useState<{ a: Ask; yes: boolean } | null>(null)
  const [answer, setAnswer] = useState('')
  const send = useMutation({
    mutationFn: () => fetchApi('/api/inventory/rent-asks', { method: 'POST', body: JSON.stringify({ id: open!.a.id, yes: open!.yes, answer }) }),
    onSuccess: () => { notify.success(L('The family was told', 'ولي الأمر اتبلّغ')); setOpen(null); setAnswer(''); qc.invalidateQueries({ queryKey: ['inventory'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (asks.error) return <ListEmpty title={(asks.error as Error).message} failed onRetry={() => asks.refetch()} />
  if (!asks.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
  if (!asks.data.length) return <ListEmpty icon={Home} title={L('No requests about rented kits', 'مفيش طلبات على الكيتات المؤجّرة')} hint={L('A parent who rents a kit sees it on the child's page with «keep it longer» and «a part is missing».', 'ولي الأمر اللي مأجّر كيت بيشوفه في صفحة ابنه بزرارين: «عايز أمدّ» و«فيه قطعة ناقصة».')} />
  const what = (a: Ask) => (a.kind === 'EXTEND' ? L(`Keep it ${a.months} more month(s)${a.price ? `: ${a.price} EGP` : ''}`, `يمدّ ${a.months} شهر${a.price ? `: ${a.price} ج.م` : ''}`) : `${L('Missing', 'ناقص')}: ${[...a.parts.map((p) => `${L(p.nameEn || p.nameAr, p.nameAr)} × ${p.qty}`), a.note].filter(Boolean).join('، ')}`)
  return (
    <>
      <ul className="divide-y rounded-lg border border-slate-200">{asks.data.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span className="min-w-0"><Link href={`/dashboard/students/${a.studentId}`} className="font-semibold underline-offset-2 hover:underline">{a.student}</Link> · <Link href={`/dashboard/inventory/units/${a.unitId}`} className="font-mono text-xs">{a.code}</Link>
            <span className="block text-slate-700">{L(a.itemEn || a.itemAr, a.itemAr)} · {what(a)}</span>
            <span className="block text-xs text-slate-500">{when(a.at)}{a.dueBackAt && ` · ${L('goes back', 'يرجع')} ${when(a.dueBackAt)}`}{a.kind === 'EXTEND' && a.note && ` · ${a.note}`}{a.answer && ` · ${L('we said', 'ردّينا')}: ${a.answer}`}</span></span>
          {a.status === 'NEW' ? <span className="flex gap-1.5"><Button size="sm" onClick={() => setOpen({ a, yes: true })}>{a.kind === 'EXTEND' ? L('Yes, longer', 'تمام، مدّ') : L('We will send it', 'هنبعتها')}</Button><Button size="sm" variant="outline" onClick={() => setOpen({ a, yes: false })}>{L('No', 'لأ')}</Button></span>
            : <StatusPill tone={a.status === 'DONE' ? 'good' : 'off'}>{a.status === 'DONE' ? L('Done', 'تم') : L('Refused', 'اترفض')}</StatusPill>}
        </li>
      ))}</ul>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>{open.a.student}: {what(open.a)}</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            {open.yes && open.a.kind === 'EXTEND' && <p className="rounded bg-slate-50 p-2 text-xs">{L(`An invoice of ${open.a.price} EGP is made and the new date goes to the family.`, `هتتعمل فاتورة بـ ${open.a.price} ج.م، والميعاد الجديد هيوصل لولي الأمر.`)}</p>}
            <Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={open.yes ? L('A word to the family (optional), e.g. take it on Saturday', 'كلمة لولي الأمر (اختياري)، مثلًا خدها يوم السبت') : L('Why? The family reads it', 'ليه؟ ولي الأمر هيقراها')} />
            <Button className="w-full" disabled={send.isPending || (!open.yes && answer.trim().length < 3)} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Send the answer', 'ابعت الرد')}</Button>
          </div></DialogContent></Dialog>
      )}
    </>
  )
}
