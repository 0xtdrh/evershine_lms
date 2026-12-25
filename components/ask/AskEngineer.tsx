'use client'
/** S2769 «ask the engineer» under a lesson: common questions first, then the child's own, then the box. A parent only reads. */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { MessageCircleQuestion } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface Mine { id: string; body: string; answer: string | null; status: string; dueAt: string; helped: boolean | null }
interface Data { on: boolean; replyHours?: number; mine: Mine[]; fixed: { id: string; body: string; answer: string }[] }

export function AskEngineer({ sessionId, groupId, studentId, kid }: { sessionId: string; groupId: string; studentId?: string; kid?: boolean }) {
  const [text, setText] = useState('')
  const q = useQuery({ queryKey: ['lesson-ask', sessionId, groupId, studentId], queryFn: () => fetchApi<Data>(`/api/lesson-questions/mine?session=${sessionId}&g=${groupId}${studentId ? `&s=${studentId}` : ''}`), retry: false })
  const send = useMutation({ mutationFn: () => fetchApi('/api/lesson-questions/mine', { method: 'POST', body: JSON.stringify({ sessionId, groupId, body: text }) }), onSuccess: () => { setText(''); notify.success(L('Your question reached the engineer', 'سؤالك وصل للمهندس')); void q.refetch() }, onError: (e: Error) => notify.error(e.message) })
  const helped = useMutation({ mutationFn: (b: { id: string; helped: boolean }) => fetchApi(`/api/lesson-questions/${b.id}`, { method: 'PATCH', body: JSON.stringify({ helped: b.helped }) }), onSuccess: () => q.refetch(), onError: (e: Error) => notify.error(e.message) })
  const d = q.data
  if (!d || (!d.on && !d.mine.length && !d.fixed.length) || (studentId && !d.mine.length)) return null
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="ask-engineer">
      <h2 className={`flex items-center gap-2 font-semibold text-slate-900 ${kid ? 'text-xl' : 'text-base'}`}><MessageCircleQuestion className="h-5 w-5 text-indigo-600" aria-hidden />{studentId ? L('Questions to the engineer', 'أسئلته للمهندس') : L('Ask the engineer', 'اسأل المهندس')}</h2>
      {!studentId && d.fixed.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-500">{L('Others asked before you', 'غيرك سأل قبلك')}</p>
          {d.fixed.map((f) => <details key={f.id} className="rounded-xl bg-slate-50 px-3"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-slate-800">{f.body}</summary><p className="whitespace-pre-line pb-3 text-sm text-slate-700">{f.answer}</p></details>)}
        </div>
      )}
      {d.mine.map((m) => (
        <div key={m.id} className="space-y-1 rounded-xl border border-slate-100 p-3 text-sm">
          <p className="font-medium text-slate-800">{m.body}</p>
          {m.answer ? <p className="whitespace-pre-line rounded-lg bg-emerald-50 p-2 text-emerald-900">{m.answer}</p>
            : <p className="text-xs text-slate-500">{L('The answer comes by', 'الرد هيوصل لحد')} {new Date(m.dueAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}</p>}
          {m.answer && !studentId && (m.helped == null
            ? <div className="flex items-center gap-2 text-xs text-slate-600">{L('Did it help?', 'فهمت؟')}<Button size="sm" variant="outline" className="min-h-9" disabled={helped.isPending} onClick={() => helped.mutate({ id: m.id, helped: true })}>{L('Yes', 'أيوه')}</Button><Button size="sm" variant="outline" className="min-h-9" disabled={helped.isPending} onClick={() => helped.mutate({ id: m.id, helped: false })}>{L('Not yet', 'لسه')}</Button></div>
            : !m.helped && <p className="text-xs text-slate-500">{L('Ask again in other words, or tell the engineer in class.', 'اسأل تاني بطريقة تانية، أو قول للمهندس في الحصة.')}</p>)}
        </div>
      ))}
      {!studentId && d.on && (
        <div className="space-y-2">
          <Textarea value={text} maxLength={600} onChange={(e) => setText(e.target.value)} rows={2} className={kid ? 'text-lg' : 'text-base'} placeholder={L('What did you not understand?', 'إيه اللي مش فاهمه؟')} aria-label={L('Your question', 'سؤالك')} />
          <Button className="min-h-11" disabled={send.isPending || text.trim().length < 5} onClick={() => send.mutate()}>{L('Send the question', 'ابعت السؤال')}</Button>
        </div>
      )}
    </section>
  )
}
