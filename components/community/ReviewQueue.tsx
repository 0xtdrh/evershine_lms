'use client'

/** S144: the instructor / manager reviews what students wrote (share or not, with a note) and handles reports. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ExternalLink } from 'lucide-react'

interface Q {
  posts: { id: string; kind: string; scope: string; title: string; body: string | null; link: string | null; anonymous: boolean; author: string; createdAt: string }[]
  replies: { id: string; body: string; question: string; author: string; createdAt: string }[]
  reports: { id: string; targetType: string; targetId: string; reason: string; text: string; author: string; hidden: boolean; createdAt: string }[]
}
const KIND: Record<string, [string, string]> = { PROJECT: ['Project', 'مشروع'], QUESTION: ['Question', 'سؤال'], ENTRY: ['Challenge entry', 'مشاركة في تحدي'] }

export function ReviewQueue() {
  const qc = useQueryClient()
  const [notes, setNotes] = useState<Record<string, string>>({})
  const { data, isLoading } = useQuery({ queryKey: ['community-review'], queryFn: () => fetchApi<Q>('/api/community/review') })
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi('/api/community/review', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Done', 'تمام')); qc.invalidateQueries({ queryKey: ['community-review'] }); qc.invalidateQueries({ queryKey: ['community'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const empty = !data.posts.length && !data.replies.length && !data.reports.length
  const btn = 'min-h-10 rounded-full px-3 text-xs font-semibold'
  return (
    <div className="space-y-3">
      {empty && <p className="py-8 text-center text-sm text-slate-500">{L('Nothing waiting 👏', 'مفيش حاجة مستنية 👏')}</p>}
      {data.posts.map((p) => (
        <div key={p.id} className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="text-[11px] text-slate-500">{L(KIND[p.kind]?.[0] ?? p.kind, KIND[p.kind]?.[1] ?? p.kind)} · {p.author}{p.anonymous ? ` · ${L('asked without the name', 'سأل من غير اسمه')}` : ''} · {p.scope === 'COMPANY' ? L('all TechNova', 'TechNova كلها') : p.scope.startsWith('TRACK') ? L('track community', 'مجتمع المسار') : L('place community', 'مجتمع الفرع')}</p>
          <p className="font-semibold text-slate-900">{p.title}</p>
          {p.body && <p className="whitespace-pre-wrap text-slate-700">{p.body}</p>}
          {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700" dir="ltr"><ExternalLink className="h-3.5 w-3.5" />{p.link}</a>}
          <input className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" placeholder={L('A note to the student (if not shared)', 'ملحوظة للطالب (لو مش هيتنشر)')} value={notes[p.id] ?? ''} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} />
          <div className="flex gap-2">
            <button type="button" disabled={act.isPending} className={`${btn} bg-emerald-600 text-white`} onClick={() => act.mutate({ type: 'POST', id: p.id, approve: true })}>{L('Share it', 'انشره')}</button>
            <button type="button" disabled={act.isPending} className={`${btn} border border-rose-200 bg-white text-rose-700`} onClick={() => act.mutate({ type: 'POST', id: p.id, approve: false, note: notes[p.id] || null })}>{L('Do not share', 'ماتنشرش')}</button>
          </div>
        </div>
      ))}
      {data.replies.map((r) => (
        <div key={r.id} className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="text-[11px] text-slate-500">{L('Reply by', 'رد من')} {r.author} · {L('on', 'على')} «{r.question}»</p>
          <p className="whitespace-pre-wrap text-slate-700">{r.body}</p>
          <div className="flex gap-2">
            <button type="button" disabled={act.isPending} className={`${btn} bg-emerald-600 text-white`} onClick={() => act.mutate({ type: 'REPLY', id: r.id, approve: true })}>{L('Share it', 'انشره')}</button>
            <button type="button" disabled={act.isPending} className={`${btn} border border-rose-200 bg-white text-rose-700`} onClick={() => act.mutate({ type: 'REPLY', id: r.id, approve: false })}>{L('Do not share', 'ماتنشرش')}</button>
          </div>
        </div>
      ))}
      {!!data.reports.length && <h3 className="pt-2 text-sm font-bold text-rose-700">⚑ {L('Reports', 'البلاغات')}</h3>}
      {data.reports.map((r) => (
        <div key={r.id} className="space-y-2 rounded-2xl border border-rose-200 bg-white p-3 text-sm">
          <p className="text-[11px] text-slate-500">{r.targetType === 'POST' ? L('Post', 'منشور') : L('Reply', 'رد')} · {r.author}{r.reason && r.reason !== '—' ? ` · ${r.reason}` : ''}</p>
          <p className="whitespace-pre-wrap text-slate-700">{r.text}</p>
          <div className="flex gap-2">
            <button type="button" disabled={act.isPending} className={`${btn} bg-rose-600 text-white`} onClick={() => act.mutate({ report: r.id, hide: true })}>{L('Hide it', 'اخفيه')}</button>
            <button type="button" disabled={act.isPending} className={`${btn} border border-slate-200 bg-white text-slate-700`} onClick={() => act.mutate({ report: r.id, hide: false })}>{L('It is fine — keep it', 'سليم — سيبه')}</button>
          </div>
        </div>
      ))}
    </div>
  )
}
