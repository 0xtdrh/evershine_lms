'use client'

/** S144: one community post — project / question / challenge entry, encouragement buttons, replies under questions, report. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ExternalLink, Flag, Loader2, Send } from 'lucide-react'

export interface Post {
  id: string; kind: string; title: string; body: string | null; link: string | null; status: string; reviewNote: string | null
  mine: boolean; author: string | null; anonymous: boolean; challenge: { id: string; titleEn: string; titleAr: string } | null; winnerPlace: number | null; createdAt: string
  reactions: { emoji: string; count: number; mine: boolean }[]
  replies: { id: string; body: string; status: string; mine: boolean; staff: boolean; author: string; createdAt: string }[]
  canReply: boolean
}

const KIND: Record<string, [string, string, string]> = { PROJECT: ['Project', 'مشروع', '🛠️'], QUESTION: ['Question', 'سؤال', '❓'], ENTRY: ['Challenge entry', 'مشاركة في تحدي', '🏆'] }
const STATE: Record<string, [string, string, string]> = { PENDING: ['Waiting for review', 'مستني المراجعة', 'bg-amber-100 text-amber-800'], REJECTED: ['Not shared', 'مااتنشرش', 'bg-rose-100 text-rose-700'], HIDDEN: ['Hidden', 'مخفي', 'bg-slate-200 text-slate-600'] }
const when = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

export function PostCard({ p, canReact, queryKey }: { p: Post; canReact: boolean; queryKey: unknown[] }) {
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/community/${p.id}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r: unknown, body) => {
      if (body.action === 'reply') { setText(''); notify.success((r as { status?: string })?.status === 'PENDING' ? L('Sent — the instructor or the branch team looks at it first', 'اتبعت — المدرب أو الفرع هيشوفه الأول') : L('Sent', 'اتبعت')) }
      if (body.action === 'report') notify.success(L('Thank you — we will look at it', 'شكرًا — هنراجعها'))
      qc.invalidateQueries({ queryKey })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const reportReply = useMutation({
    mutationFn: (id: string) => fetchApi('/api/community/review', { method: 'POST', body: JSON.stringify({ type: 'REPLY_REPORT', id, reason: '' }) }),
    onSuccess: () => notify.success(L('Thank you — we will look at it', 'شكرًا — هنراجعها')),
    onError: (e: Error) => notify.error(e.message),
  })
  const k = KIND[p.kind] ?? KIND.PROJECT
  const st = STATE[p.status]
  return (
    <article className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-slate-500">{k[2]} {L(k[0], k[1])} · {p.author ?? L('a student', 'طالب')} · {when(p.createdAt)}{p.challenge ? ` · ${L(p.challenge.titleEn, p.challenge.titleAr)}` : ''}</p>
          <h3 className="font-semibold text-slate-900">{p.winnerPlace ? `🏆 ${p.winnerPlace} · ` : ''}{p.title}</h3>
        </div>
        {st && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st[2]}`}>{L(st[0], st[1])}</span>}
      </div>
      {p.body && <p className="whitespace-pre-wrap text-sm text-slate-700">{p.body}</p>}
      {p.reviewNote && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{L('Instructor', 'المدرب')}: {p.reviewNote}</p>}
      {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-9 items-center gap-1 rounded-full bg-indigo-50 px-3 text-xs font-semibold text-indigo-700"><ExternalLink className="h-3.5 w-3.5" />{L('Open the project', 'افتح المشروع')}</a>}
      {p.status === 'APPROVED' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {p.reactions.map((r) => (
            <button key={r.emoji} type="button" disabled={!canReact || act.isPending} onClick={() => act.mutate({ action: 'react', emoji: r.emoji })} className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-2.5 text-sm ${r.mine ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200'} disabled:opacity-70`}>
              {r.emoji}{r.count > 0 && <span className="text-xs text-slate-600">{r.count}</span>}
            </button>
          ))}
          {!p.mine && <button disabled={act.isPending} type="button" onClick={() => act.mutate({ action: 'report', reason: '' })} className="ms-auto inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs text-slate-400 hover:text-rose-600" aria-label={L('Report', 'بلّغ')}><Flag className="h-3.5 w-3.5" />{L('Report', 'بلّغ')}</button>}
        </div>
      )}
      {(p.replies.length > 0 || p.canReply) && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2">
          {p.replies.map((r) => (
            <div key={r.id} className={`rounded-xl p-2 text-sm ${r.staff ? 'bg-emerald-50' : 'bg-slate-50'}`}>
              <p className="flex items-center justify-between gap-2 text-[11px] text-slate-500"><span>{r.staff ? '🎓 ' : ''}{r.author}{r.status === 'PENDING' ? ` · ${L('waiting for review', 'مستني المراجعة')}` : r.status === 'REJECTED' ? ` · ${L('not shared', 'مااتنشرش')}` : ''}</span>
                {!r.mine && r.status === 'APPROVED' && <button disabled={reportReply.isPending} type="button" onClick={() => reportReply.mutate(r.id)} className="text-slate-400 hover:text-rose-600" aria-label={L('Report', 'بلّغ')}><Flag className="h-3 w-3" /></button>}
              </p>
              <p className="whitespace-pre-wrap text-slate-700">{r.body}</p>
            </div>
          ))}
          {p.canReply && (
            <div className="flex items-end gap-1.5">
              <textarea className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white p-2 text-sm" maxLength={2000} placeholder={L('Write an answer…', 'اكتب إجابة…')} value={text} onChange={(e) => setText(e.target.value)} />
              <button type="button" disabled={text.trim().length < 2 || act.isPending} onClick={() => act.mutate({ action: 'reply', body: text })} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-indigo-600 text-white disabled:opacity-50" aria-label={L('Send', 'ابعت')}>{act.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
            </div>
          )}
        </div>
      )}
    </article>
  )
}
