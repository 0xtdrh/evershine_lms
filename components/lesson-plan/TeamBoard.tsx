'use client'

/** 3-أ (S203 S205 S208 S213) — the instructor's board of teams: who is stuck, who asks for a check, points, stars, pictures to approve, «finish later». */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { ROLE_LABEL, SCORE_KEYS, SCORE_LABEL, STATUS_LABEL, type Member, type Score, type TeamStatus } from '@/lib/lesson-plan/team-rules'

interface Team { id: string; number: number; members: Member[]; status: TeamStatus; point: number; rung: number; pieceOk: boolean; stuckOn: string | null; since: string | null; score: Score | null; later: string | null; points: string[]; rungs: string[]; evidence: { id: string; kind: string; text: string | null; status: string }[] }
interface Board { teams: Team[]; waiting: { studentId: string; name: string }[]; errors: { problem: string; cause: string; fix: string }[] }

export function TeamBoard({ liveId }: { liveId: string }) {
  const { pick } = useI18n()
  const qc = useQueryClient(), key = ['live-teams', liveId]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<Board>(`/api/live/${liveId}/teams`), refetchInterval: 4000, retry: false })
  const [open, setOpen] = useState<string | null>(null)
  const [moving, setMoving] = useState<{ studentId: string; name: string } | null>(null)
  const act = useMutation({ mutationFn: (v: Record<string, unknown>) => fetchApi(`/api/live/${liveId}/teams`, { method: 'POST', body: JSON.stringify(v) }), onSuccess: () => { setMoving(null); void qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const go = (v: Record<string, unknown>) => act.mutate(v)
  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <p className="font-semibold text-slate-900">🛠️ {L('Teams', 'الفرق')} ({data.teams.length})</p>
      {!data.teams.length && <Button variant="outline" disabled={act.isPending} onClick={() => go({ action: 'SPLIT' })}>{L('Make the teams', 'قسّم الفرق')}</Button>}
      {!!data.teams.length && !!data.waiting.length && <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-sky-50 p-2 text-sky-900"><span>{L('No team yet:', 'من غير فريق:')}</span>{data.waiting.map((k) => <button key={k.studentId} type="button" onClick={() => setMoving(k)} className="min-h-9 rounded-full bg-white px-3">{k.name}</button>)}</div>}
      {moving && <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-indigo-50 p-2"><span>{moving.name} ←</span>{data.teams.map((t) => <Button key={t.id} size="sm" variant="outline" disabled={act.isPending} onClick={() => go({ action: 'MOVE', studentId: moving.studentId, teamId: t.id })}>{L('Team', 'فريق')} {t.number}</Button>)}<button type="button" className="min-h-9 px-2 text-xs" onClick={() => setMoving(null)}>{L('Cancel', 'إلغاء')}</button></div>}
      {data.teams.map((t) => {
        const st = STATUS_LABEL[t.status], files = t.evidence.filter((f) => f.status === 'WAITING'), fault = data.errors.find((e) => e.problem === t.stuckOn)
        return (
          <div key={t.id} className={`space-y-2 rounded-xl border p-2 ${t.status === 'STUCK' ? 'border-rose-300' : t.status === 'ASKING' ? 'border-amber-300' : 'border-slate-200'}`}>
            <button type="button" className="flex w-full items-center gap-2 text-start" onClick={() => setOpen(open === t.id ? null : t.id)}>
              <b className="text-lg">{t.number}</b><span className="min-w-0 flex-1 truncate">{t.members.map((m) => `${m.role ? ROLE_LABEL[m.role][2] : ''}${m.name}`).join(' · ')}</span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${st[2]}`}>{pick(st[0], st[1])}{t.points.length ? ` ${t.point}/${t.points.length}` : ''}</span>
            </button>
            {t.status === 'STUCK' && <div className="space-y-1 text-rose-900"><p>🆘 {t.stuckOn || L('They need you', 'محتاجينك')}</p>{fault && <p className="text-xs">{fault.cause} ← {fault.fix}</p>}<Button size="sm" variant="outline" disabled={act.isPending} onClick={() => go({ action: 'HELPED', teamId: t.id })}>{L('Helped them', 'اتحلّت')}</Button></div>}
            {t.status === 'ASKING' && <div className="space-y-1"><p>✋ {t.points[t.point] ?? L('Check their work', 'شوف شغلهم')}</p><div className="flex gap-2"><Button size="sm" disabled={act.isPending} onClick={() => go({ action: 'YES', teamId: t.id })}>✓ {L('It works', 'تمام')}</Button><Button size="sm" variant="outline" disabled={act.isPending} onClick={() => go({ action: 'NOT_YET', teamId: t.id })}>{L('Not yet', 'لسه')}</Button></div></div>}
            {files.map((f) => <div key={f.id} className="space-y-1 rounded-lg bg-slate-50 p-2">{f.kind === 'PHOTO' ? <img src={`/api/live/evidence/${f.id}`} alt={L('Their work', 'شغلهم')} className="max-h-48 rounded-lg" /> : f.kind === 'LINK' ? <a href={f.text ?? '#'} target="_blank" rel="noopener noreferrer" className="break-all text-indigo-700 underline">{f.text}</a> : <pre dir="ltr" className="max-h-32 overflow-auto text-xs">{f.text}</pre>}<div className="flex gap-2"><Button size="sm" disabled={act.isPending} onClick={() => go({ action: 'FILE', fileId: f.id, ok: true })}>{L('Accept', 'اقبل')}</Button><Button size="sm" variant="outline" disabled={act.isPending} onClick={() => go({ action: 'FILE', fileId: f.id, ok: false })}>{L('Refuse (deleted)', 'ارفض (بتتمسح)')}</Button></div></div>)}
            {open === t.id && (
              <div className="space-y-2 border-t border-slate-100 pt-2">
                {t.status !== 'DONE' && t.status !== 'ASKING' && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => go({ action: 'YES', teamId: t.id })}>✓ {t.points[t.point] ? `${t.points[t.point]}` : L('Finished', 'خلصوا')}</Button>}
                {SCORE_KEYS.map((k) => <div key={k} className="flex items-center gap-2"><span className="flex-1">{pick(...SCORE_LABEL[k])}</span>{[1, 2, 3].map((n) => <button key={n} type="button" aria-label={`${n}`} disabled={act.isPending} className="min-h-9 px-1 text-xl" onClick={() => go({ action: 'SCORE', teamId: t.id, score: { ...(t.score ?? {}), [k]: t.score?.[k] === n ? 0 : n } })}>{(t.score?.[k] ?? 0) >= n ? '⭐' : '☆'}</button>)}</div>)}
                {t.status !== 'DONE' && <div className="flex flex-wrap gap-1.5"><span className="w-full text-xs text-slate-500">{L('No time left?', 'الوقت خلص؟')}</span><Button size="sm" variant={t.later === 'NEXT' ? 'default' : 'outline'} disabled={act.isPending} onClick={() => go({ action: 'LATER', teamId: t.id, later: t.later === 'NEXT' ? null : 'NEXT' })}>{L('Finish next session', 'نكمّل الحصة الجاية')}</Button><Button size="sm" variant={t.later === 'HOME' ? 'default' : 'outline'} disabled={act.isPending || t.later === 'HOME'} onClick={() => go({ action: 'LATER', teamId: t.id, later: 'HOME' })}>{L('Finish at home (we tell the family)', 'يكمّلوا في البيت (بنقول للأهل)')}</Button></div>}
                <div className="flex flex-wrap gap-1.5"><span className="w-full text-xs text-slate-500">{L('Move a child to another team', 'انقل طفل لفريق تاني')}</span>{t.members.map((m) => <button key={m.studentId} type="button" onClick={() => setMoving(m)} className="min-h-9 rounded-full bg-slate-100 px-3">{m.name}</button>)}</div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
