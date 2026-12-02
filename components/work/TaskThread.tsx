'use client'

/** S166 (owner 3/12): comments on a task with @mentions, and the task's log (who did what). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Loader2, Send } from 'lucide-react'

interface Thread {
  comments: { id: string; body: string; author: string; mine: boolean; mentions: string[]; createdAt: string }[]
  log: { action: string; detail: string | null; who: string; at: string }[]
}
const ACTION: Record<string, [string, string]> = {
  CREATED: ['made it', 'عمل المهمة'], DATE: ['changed the date', 'غيّر الميعاد'], PERSON: ['gave it to someone else', 'حوّلها لحد تاني'], TODO: ['opened it again', 'فتحها تاني'],
  DOING: ['started', 'بدأ'], DONE: ['finished', 'خلّصها'], CHECKED: ['checked it ✔', 'أكدها ✔'], SENT_BACK: ['sent it back', 'رجّعها'], POSTPONED: ['postponed', 'أجّلها'],
  WAITS_FOR: ['set what it waits for', 'حدد مستنية إيه'], COMMENT: ['commented', 'علّق'], AUTO: ['made by the system', 'اتعملت لوحدها'], AUTO_CLOSED: ['closed by itself (solved)', 'اتقفلت لوحدها (اتحلّت)'], CLIMBED: ['climbed (late)', 'اتصعّدت (متأخرة)'],
}
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' })

export function TaskThread({ taskId, people }: { taskId: string; people: { id: string; name: string }[] }) {
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [mentions, setMentions] = useState<string[]>([])
  const [showLog, setShowLog] = useState(false)
  const { data } = useQuery({ queryKey: ['work-thread', taskId], queryFn: () => fetchApi<Thread>(`/api/work/tasks/${taskId}/comments`) })
  const send = useMutation({
    mutationFn: () => fetchApi(`/api/work/tasks/${taskId}/comments`, { method: 'POST', body: JSON.stringify({ body: text, mentions }) }),
    onSuccess: () => { setText(''); setMentions([]); qc.invalidateQueries({ queryKey: ['work-thread', taskId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-1.5">
      {data?.comments.map((c) => (
        <div key={c.id} className={`rounded-lg p-2 ${c.mine ? 'bg-indigo-50' : 'bg-slate-50'}`}>
          <p className="text-[11px] text-slate-500">{c.author} · {when(c.createdAt)}{c.mentions.length ? ` · @${c.mentions.join(' @')}` : ''}</p>
          <p className="whitespace-pre-wrap text-slate-700">{c.body}</p>
        </div>
      ))}
      <div className="flex items-end gap-1.5">
        <textarea className="min-h-[40px] flex-1 rounded-md border border-slate-200 bg-white p-2 text-xs" placeholder={L('Write a comment…', 'اكتب تعليق…')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" disabled={!text.trim() || send.isPending} onClick={() => send.mutate()} className="flex h-10 w-10 items-center justify-center rounded-md bg-indigo-600 text-white disabled:opacity-50" aria-label={L('Send', 'ابعت')}>{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
      </div>
      {people.length > 0 && (
        <select className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs" value="" onChange={(e) => { if (e.target.value && !mentions.includes(e.target.value)) setMentions([...mentions, e.target.value]) }}>
          <option value="">@ {L('Mention someone (they get a notification)', 'اعمل منشن لحد (هيوصله إشعار)')}{mentions.length ? ` — ${mentions.map((m) => people.find((p) => p.id === m)?.name).join('، ')}` : ''}</option>
          {people.map((p) => <option key={p.id} value={p.id}>@{p.name}</option>)}
        </select>
      )}
      {!!data?.log.length && (
        <div>
          <button type="button" onClick={() => setShowLog(!showLog)} className="text-[11px] font-semibold text-slate-500">🕓 {L('What happened', 'حصل إيه')} ({data.log.length})</button>
          {showLog && <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500">{data.log.map((l, i) => <li key={i}>{when(l.at)} — {l.who}: {L(ACTION[l.action]?.[0] ?? l.action, ACTION[l.action]?.[1] ?? l.action)}{l.detail ? ` (${l.detail})` : ''}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}
