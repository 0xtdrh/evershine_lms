'use client'
/** 2-د (S2783): group page → Settings: the printed files of the sessions (only a partner whose setting asks for them). Print, print again, or a number by phone. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, Phone, Printer } from 'lucide-react'

export interface WeekFiles { on: boolean; group: string; place: string; sessions: { number: number; titleAr: string; titleEn: string; date: string | null; code: string | null; openedAt: string | null; wrongScans: number; emergency: { code: string | null; openedAt: string | null } | null }[] }
const day = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short' })

export function WeekFilesPanel({ groupId }: { groupId: string }) {
  const qc = useQueryClient(), key = ['week-files', groupId]
  const q = useQuery({ queryKey: key, queryFn: () => fetchApi<WeekFiles>(`/api/week-files?groupId=${groupId}`), retry: false })
  const [picked, setPicked] = useState<number[]>([])
  const [phone, setPhone] = useState<{ n: number; note: string; code: string | null } | null>(null)
  const post = (b: object) => fetchApi<{ code?: string }>('/api/week-files', { method: 'POST', body: JSON.stringify({ groupId, ...b }) })
  const make = useMutation({
    mutationFn: () => post({ numbers: picked }),
    onSuccess: () => { window.open(`/reports/week-files/${groupId}?n=${picked.join(',')}`, '_blank', 'noopener'); setPicked([]); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const call = useMutation({ mutationFn: () => post({ emergency: phone!.n, note: phone!.note }), onSuccess: (r) => { setPhone({ ...phone!, code: r.code ?? null }); qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  if (!q.data?.on) return null
  return (
    <section className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid="week-files">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-sm font-semibold">{L('Files of the sessions', 'ملفات الحصص المطبوعة')}</p><p className="text-xs text-slate-500">{L('Each file’s code opens its guide once for the partner’s teacher.', 'كود كل ملف بيفتح دليل حصته مرة واحدة لمدرّسة الشريك.')}</p></div>
        <Button size="sm" disabled={!picked.length || make.isPending} onClick={() => make.mutate()}>{make.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Printer className="me-1 h-4 w-4" />}{L(`Print (${picked.length})`, `اطبع (${picked.length})`)}</Button>
      </div>
      <ul className="divide-y text-sm">{q.data.sessions.map((s) => (
        <li key={s.number} className="flex flex-wrap items-center gap-2 py-2">
          <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" className="h-5 w-5" disabled={!!s.openedAt} checked={picked.includes(s.number)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.number] : p.filter((x) => x !== s.number)))} />
            <span className="min-w-0 truncate">{s.number}. {L(s.titleEn || s.titleAr, s.titleAr || s.titleEn)}{s.date && <span className="text-xs text-slate-500"> · {day(s.date)}</span>}</span></label>
          <StatusPill tone={s.openedAt ? 'good' : s.code ? 'wait' : 'off'}>{s.openedAt ? L('Opened', 'اتفتح') : s.code ? L('Printed', 'اتطبع') : L('No file yet', 'لسه')}</StatusPill>
          {!s.openedAt && <Button size="sm" variant="ghost" aria-label={L('A number by phone', 'رقم بالتليفون')} title={L('A number by phone', 'رقم بالتليفون')} onClick={() => setPhone({ n: s.number, note: '', code: null })}><Phone className="h-4 w-4" /></Button>}
        </li>
      ))}</ul>
      {phone && (
        <Dialog open onOpenChange={(o) => !o && setPhone(null)}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>{L(`Session ${phone.n}: a number by phone`, `حصة ${phone.n}: رقم بالتليفون`)}</DialogTitle></DialogHeader>
          {phone.code ? <div className="space-y-2 text-center"><p className="font-mono text-3xl font-bold tracking-widest" dir="ltr">{phone.code}</p><p className="text-sm text-slate-600">{L('Tell it to the teacher: one use, open today and tomorrow.', 'قوله للمدرّسة: مرة واحدة، ويفضل مفتوح النهارده وبكرة.')}</p></div>
            : <div className="space-y-2"><Input value={phone.note} onChange={(e) => setPhone({ ...phone, note: e.target.value })} placeholder={L('Why? e.g. the file was lost', 'ليه؟ مثلًا الملف ضاع')} /><Button className="w-full" disabled={call.isPending || phone.note.trim().length < 3} onClick={() => call.mutate()}>{L('Make a number', 'طلّع رقم')}</Button></div>}
        </DialogContent></Dialog>
      )}
    </section>
  )
}
