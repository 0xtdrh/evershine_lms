'use client'
/** S2771: who took the exam of this lecture, with what mark — and «another try» with a reason (the group's lessons panel). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Row = { studentId: string; name: string; state: 'NOT_STARTED' | 'RUNNING' | 'OVER'; endedBy: string | null; percent: number | null; score: number | null; maxScore: number | null; again: number }
export function ExamSheet({ groupId, sessionId }: { groupId: string; sessionId: string }) {
  const qc = useQueryClient(), key = ['group-exam', groupId, sessionId]
  const [who, setWho] = useState<string | null>(null), [reason, setReason] = useState('')
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<{ minutes: number; average: number | null; students: Row[] }>(`/api/groups/${groupId}/lessons/exam?session=${sessionId}`), refetchInterval: 20_000 })
  const again = useMutation({ mutationFn: (studentId: string) => fetchApi(`/api/groups/${groupId}/lessons/exam`, { method: 'POST', body: JSON.stringify({ sessionId, studentId, reason }) }), onSuccess: () => { setWho(null); setReason(''); notify.success(L('He may take it again', 'يقدر يدخله تاني')); void qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  return (
    <div className="w-full space-y-1 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2 text-xs" data-testid="exam-sheet">
      <p className="font-semibold text-indigo-800">{L(`Exam · ${data.minutes} min`, `امتحان · ${data.minutes} دقيقة`)}{data.average != null && ` · ${L('average', 'المتوسط')} ${data.average}%`}</p>
      {data.students.map((s) => (
        <div key={s.studentId} className="space-y-1 border-t border-indigo-100 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{s.name}{s.again > 0 && <span className="text-slate-500"> · {L('another try given', 'اتاخد محاولة تانية')}</span>}</span>
            <span className="flex items-center gap-2">
              {s.state === 'OVER' ? <b className="text-slate-800">{s.percent == null ? '—' : `${s.percent}%`}{s.endedBy === 'TIME' && <span className="font-normal text-slate-500"> ({L('time ran out', 'الوقت خلص')})</span>}</b> : <span className="text-slate-500">{s.state === 'RUNNING' ? L('in it now', 'جواه دلوقتي') : L('not yet', 'لسه')}</span>}
              {s.state === 'OVER' && <Button size="sm" variant="outline" className="min-h-9 text-xs" onClick={() => setWho(who === s.studentId ? null : s.studentId)}>{L('Another try', 'محاولة تانية')}</Button>}
            </span>
          </div>
          {who === s.studentId && <div className="flex gap-2"><Input className="h-9" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={L('Why? e.g. the net cut', 'ليه؟ مثلًا: النت قطع')} /><Button size="sm" className="min-h-9" disabled={reason.trim().length < 3 || again.isPending} onClick={() => again.mutate(s.studentId)}>{L('Give it', 'اديله')}</Button></div>}
        </div>
      ))}
    </div>
  )
}
