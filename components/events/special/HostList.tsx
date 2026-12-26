'use client'

/** S1399: the children's list of a school / company / place for its private event — upload it once (Excel, CSV or pasted lines). */
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, Loader2, Printer, Users, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ask } from '@/components/ui/confirm-dialog'

interface Row { id: string; bookingId: string; name: string; birthDate: string | null; ticket: string; came: boolean; handed?: boolean }
interface Added { added: number; skipped: number; bad: number[]; list: Row[] }

export function HostList({ id, mayEdit, onChanged }: { id: string; mayEdit: boolean; onChanged: () => void }) {
  const qc = useQueryClient()
  const key = ['event-host-list', id]
  const { data: list = [], isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Row[]>(`/api/events/${id}/host/list`) })
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const done = (r: Added | { list: Row[] }) => { qc.setQueryData(key, r.list); onChanged() }
  const add = useMutation({
    mutationFn: (body: { text?: string; xlsx?: string }) => fetchApi<Added>(`/api/events/${id}/host/list`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r) => {
      done(r); setText(''); setOpen(false)
      notify.success(L(`${r.added} added${r.skipped ? `, ${r.skipped} already in` : ''}${r.bad.length ? `, lines ${r.bad.join(', ')} skipped` : ''}`, `اتضاف ${arCount(r.added, AR_NOUN.child)}${r.skipped ? `، و${r.skipped} موجودين قبل كده` : ''}${r.bad.length ? `، والسطور ${r.bad.join('، ')} اتسابت` : ''}`))
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const [by, setBy] = useState('')
  const hand = useMutation({ mutationFn: () => fetchApi<{ handed: number }>(`/api/events/${id}/host/list`, { method: 'POST', body: JSON.stringify({ action: 'HANDOVER', by }) }), onSuccess: (r) => { notify.success(L(`${r.handed} handed over`, `اتسلّم ${r.handed}`)); setBy(''); void qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  const waiting = list.filter((r) => r.came && !r.handed).length
  const drop = useMutation({ mutationFn: (bookingId: string) => fetchApi<{ list: Row[] }>(`/api/events/${id}/host/list?bookingId=${bookingId}`, { method: 'DELETE' }), onSuccess: done, onError: (e: Error) => notify.error(e.message) })
  const file = async (f?: File) => {
    if (!f) return
    if (f.size > 3_000_000) { notify.error(L('The file is too big (3 MB at most)', 'الملف كبير (3 ميجا بالكتير)')); return }
    if (/\.(csv|txt)$/i.test(f.name)) { add.mutate({ text: await f.text() }); return }
    const buf = new Uint8Array(await f.arrayBuffer())
    let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    add.mutate({ xlsx: btoa(s) })
  }
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="flex items-center gap-1"><Users className="h-4 w-4" /> {L('The children\'s list', 'قايمة الأطفال')} {list.length > 0 && <span className="font-normal text-slate-500">({list.length})</span>}</b>
        <div className="flex gap-2">
          {list.length > 0 && <a href={`/reports/event-prints/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3"><Printer className="me-1 h-4 w-4" /> {L('Name tags', 'بطاقات الأسماء')}</a>}
          {mayEdit && <Button size="sm" variant="outline" onClick={() => setOpen(!open)}><FileSpreadsheet className="me-1 h-4 w-4" /> {L('Add the list', 'ضيف القايمة')}</Button>}
        </div>
      </div>
      {open && mayEdit && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          <p className="text-xs text-slate-600">{L('An Excel file: the name in the first column, the birth date (optional) in the second. Or paste one name a line.', 'ملف Excel: الاسم في أول عمود، وتاريخ الميلاد (اختياري) في التاني. أو الصق اسم في كل سطر.')}</p>
          <input ref={pick} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => { file(e.target.files?.[0]); e.target.value = '' }} />
          <Button size="sm" variant="outline" disabled={add.isPending} onClick={() => pick.current?.click()}>{add.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="me-1 h-4 w-4" />} {L('Choose the file', 'اختار الملف')}</Button>
          <Textarea rows={4} value={text} maxLength={60000} placeholder={L('Omar Ahmed, 2016-05-01\nMariam Ali', 'عمر أحمد، 2016-05-01\nمريم علي')} onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-end"><Button size="sm" disabled={add.isPending || !text.trim()} onClick={() => add.mutate({ text })}>{L('Add these names', 'ضيف الأسماء دي')}</Button></div>
          <p className="text-xs text-slate-500">{L('Each child gets a ticket for the door. Photos are not used for this list (each family did not agree itself).', 'كل طفل بياخد تذكرة للباب. صور الأطفال دول مابتتستخدمش (كل عيلة ماوافقتش بنفسها).')}</p>
        </div>
      )}
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : list.length === 0 ? (
        <p className="text-xs text-slate-500">{L('No list yet: the host sends it once, instead of booking child by child.', 'لسه مفيش قايمة: الجهة بتبعتها مرة واحدة بدل ما تحجز طفل طفل.')}</p>
      ) : (
        <ul className="max-h-64 divide-y divide-slate-100 overflow-auto">
          {list.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate">{r.handed ? '🤝 ' : r.came ? '✅ ' : ''}{r.name}{r.birthDate ? <span className="text-xs text-slate-500"> · {r.birthDate}</span> : null}</span>
              <span className="flex shrink-0 items-center gap-2"><span dir="ltr" className="text-xs text-slate-500">EV-{r.ticket}</span>
                {mayEdit && !r.came && <button type="button" aria-label={L('Remove', 'شيل')} disabled={drop.isPending} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={async () => { if (await ask(L(`Take ${r.name} out of the list?`, `تشيل ${r.name} من القايمة؟`), { danger: true })) drop.mutate(r.bookingId) }}><X className="h-4 w-4" /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {mayEdit && waiting > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-emerald-50 p-2">
          <label className="min-w-0 flex-1"><span className="mb-0.5 block text-xs text-emerald-900">{L(`Hand the ${waiting} children to the school at once: who received them?`, `سلّم الـ${waiting} طفل للمدرسة مرة واحدة: مين استلمهم؟`)}</span><Input value={by} maxLength={120} onChange={(e) => setBy(e.target.value)} placeholder={L('The teacher / person in charge', 'المدرّسة / المسؤول')} /></label>
          <Button size="sm" disabled={hand.isPending || by.trim().length < 2} onClick={() => hand.mutate()}>{hand.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Hand them all over', 'سلّم الكل')}</Button>
        </div>
      )}
    </div>
  )
}
