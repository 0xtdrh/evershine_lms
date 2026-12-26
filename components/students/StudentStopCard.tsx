'use client'

/** S2665 (owner 25/12): «why he stopped» in the student's file — staff only. The family is never asked and never sees it. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { UserX } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { ask } from '@/components/ui/confirm-dialog'
import { isStopManager, mayRecordStop, STOP_KINDS, STOP_LABEL, type StopKind } from '@/lib/students/stop-rules'

interface Stop { kind: StopKind; state: 'PENDING' | 'CONFIRMED'; note: string | null; createdAt: string; by: string | null }
const day = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })

const useStop = (studentId: string) => useQuery({ queryKey: ['student-stop', studentId], queryFn: () => fetchApi<Stop | null>(`/api/students/${studentId}/stop`), retry: false })

function useDecide(studentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (yes: boolean) => fetchApi(`/api/students/${studentId}/stop`, { method: 'POST', body: JSON.stringify({ yes }) }),
    onSuccess: (_d, yes) => { notify.success(yes ? L('Confirmed', 'اتأكد') : L('Everything is back as it was', 'كل حاجة رجعت زي ما كانت')); qc.invalidateQueries() },
    onError: (e: Error) => notify.error(e.message),
  })
}
const SURE = () => L('Are you sure? No message about this child will go to the family again.', 'متأكد؟ مش هتوصل للأسرة أي رسالة عن الطفل ده تاني.')

function Decide({ studentId, pending }: { studentId: string; pending: boolean }) {
  const d = useDecide(studentId)
  return (
    <div className="flex flex-wrap gap-2">
      {pending && <Button size="sm" className="min-h-10" disabled={d.isPending} data-testid="stop-confirm" onClick={async () => { if (await ask(SURE(), { danger: true })) d.mutate(true) }}>{L('Confirm', 'أكّد')}</Button>}
      <Button size="sm" variant="outline" className="min-h-10" disabled={d.isPending} data-testid="stop-undo" onClick={async () => { if (await ask(L('Written by mistake? The child goes back to the groups and the messages start again.', 'اتسجّل بالغلط؟ الطفل هيرجع لجروباته والرسايل هترجع تتبعت.'))) d.mutate(false) }}>{L('Written by mistake', 'اتسجّل بالغلط')}</Button>
    </div>
  )
}

/** The line every staff member sees at the top of the file. */
export function StudentStopBanner({ studentId }: { studentId: string }) {
  const { data } = useStop(studentId)
  const { role } = useMyPermissions()
  if (data?.kind !== 'DECEASED') return null
  return (
    <div className="space-y-2 rounded-2xl border border-slate-300 bg-slate-100 p-4 text-slate-900" data-testid="stop-banner">
      <p className="font-bold">{L('Do not contact the family. Go back to the manager.', 'ماتتواصلوش مع الأسرة، ارجعوا للمدير.')}</p>
      <p className="text-sm text-slate-600">{data.state === 'PENDING' ? L('The child passed away (waiting for the manager to confirm). All messages are already stopped.', 'الطفل اتوفى (مستني تأكيد المدير). كل الرسايل واقفة من دلوقتي.') : L('The child passed away. All messages and new invoices are stopped.', 'الطفل اتوفى. كل الرسايل والفواتير الجديدة واقفة.')}</p>
      {data.note && <p className="text-sm text-slate-600">{data.note}</p>}
      {isStopManager(role) && <Decide studentId={studentId} pending={data.state === 'PENDING'} />}
    </div>
  )
}

export function StudentStopCard({ studentId }: { studentId: string }) {
  const { data, isLoading } = useStop(studentId)
  const { role } = useMyPermissions()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<StopKind | null>(null)
  const [note, setNote] = useState('')
  const done = (m: string) => { notify.success(m); setOpen(false); setKind(null); setNote(''); qc.invalidateQueries() }
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/students/${studentId}/stop`, { method: 'PUT', body: JSON.stringify({ kind, note: note.trim() || null }) }),
    onSuccess: () => done(kind === 'DECEASED' && !isStopManager(role) ? L('Saved. Messages stopped; the manager will confirm.', 'اتسجّل. الرسايل وقفت، والمدير هيأكد.') : L('Saved', 'اتحفظ')),
    onError: (e: Error) => notify.error(e.message),
  })
  const clear = useMutation({ mutationFn: () => fetchApi(`/api/students/${studentId}/stop`, { method: 'DELETE' }), onSuccess: () => done(L('Taken off', 'اتشال')), onError: (e: Error) => notify.error(e.message) })
  if (!mayRecordStop(role) || isLoading || data?.kind === 'DECEASED') return null
  return (
    <Card data-testid="stop-card">
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><UserX className="h-4 w-4 text-slate-500" aria-hidden /> {L('Stopped?', 'وقف؟')}</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {data ? (
          <>
            <p><b className="text-slate-900">{L(...STOP_LABEL[data.kind])}</b> <span className="text-xs text-slate-500">· {day(data.createdAt)}{data.by ? ` · ${data.by}` : ''}</span></p>
            {data.note && <p className="text-slate-600">{data.note}</p>}
            {data.kind === 'NO_CONTACT' && <p className="text-xs text-slate-500">{L('No offers and no follow-up messages.', 'العروض ورسايل المتابعة واقفة.')}</p>}
          </>
        ) : <p className="text-xs text-slate-500">{L('Write the reason yourselves. The family is not asked and does not see it.', 'السبب بتسجلوه انتوا. الأسرة مابتتسألش ومابتشوفهوش.')}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="min-h-10" onClick={() => setOpen(true)} data-testid="stop-open">{data ? L('Change', 'غيّر') : L('Write the reason', 'سجّل السبب')}</Button>
          {data && <Button size="sm" variant="ghost" className="min-h-10" disabled={clear.isPending} onClick={() => clear.mutate()} data-testid="stop-clear">{L('Take it off', 'شيل السبب')}</Button>}
        </div>
      </CardContent>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={L('Why did the child stop?', 'الطفل وقف ليه؟')}>
        <div className="space-y-2 text-sm">
          {STOP_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`stop-${k}`} className={`flex min-h-12 w-full items-center rounded-xl border px-3 text-start font-medium ${kind === k ? 'border-sky-600 bg-sky-50 text-sky-900' : 'border-slate-200 text-slate-800'}`}>{L(...STOP_LABEL[k])}</button>
          ))}
          {kind === 'NO_CONTACT' && <p className="text-xs text-slate-500">{L('Offers and follow-up messages stop. Money and session times still arrive.', 'العروض ورسايل المتابعة هتقف. رسايل الفلوس ومواعيد الحصص هتفضل توصل.')}</p>}
          {kind === 'DECEASED' && <p className="rounded-xl bg-slate-100 p-3 text-slate-700">{L('All messages and new invoices for this child stop now, silently. The file and the photos stay. The brothers and sisters carry on.', 'كل الرسايل والفواتير الجديدة للطفل ده هتقف دلوقتي في هدوء. الملف والصور هيفضلوا، والإخوات مكمّلين عادي.')}{!isStopManager(role) && ` ${L('A manager will confirm.', 'والمدير هيأكد.')}`}</p>}
          <textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Note (optional)', 'ملاحظة (اختياري)')} className="w-full rounded-xl border border-slate-300 bg-white p-3" />
          <Button className="min-h-11 w-full" disabled={!kind || save.isPending} data-testid="stop-save" onClick={async () => { if (kind !== 'DECEASED' || (await ask(SURE(), { danger: true }))) save.mutate() }}>{L('Save', 'احفظ')}</Button>
        </div>
      </BottomSheet>
    </Card>
  )
}

/** On «student requests»: what the front desk wrote and waits for the manager. */
export function StopsToConfirm() {
  const { role } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['student-stops'], queryFn: () => fetchApi<{ studentId: string; name: string; note: string | null; createdAt: string }[]>('/api/student-stops'), enabled: isStopManager(role), retry: false })
  if (!data?.length) return null
  return (
    <section className="space-y-2 rounded-2xl border border-slate-300 bg-slate-100 p-4 text-sm" data-testid="stops-to-confirm">
      <h2 className="font-bold text-slate-900">{L('Waiting for you to confirm: passed away', 'مستني تأكيدك: اتوفى')}</h2>
      {data.map((r) => (
        <div key={r.studentId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
          <span className="min-w-0"><Link href={`/dashboard/students/${r.studentId}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline">{r.name}</Link><span className="block text-xs text-slate-500">{day(r.createdAt)}{r.note ? ` · ${r.note}` : ''}</span></span>
          <Decide studentId={r.studentId} pending />
        </div>
      ))}
    </section>
  )
}
