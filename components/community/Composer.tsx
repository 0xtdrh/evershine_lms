'use client'

/** S144: a student shares a project, asks a question or enters a challenge — it waits for the instructor. */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function Composer({ kind, scope, challengeId, onDone }: { kind: 'PROJECT' | 'QUESTION' | 'ENTRY'; scope: string; challengeId?: string | null; onDone: () => void }) {
  const [f, setF] = useState({ title: '', body: '', link: '', anonymous: false })
  // S1297: what he made at an event is one press away (his own press; the review stays)
  const { data: made } = useQuery({ queryKey: ['community-my-events'], queryFn: () => fetchApi<{ id: string; titleEn: string; titleAr: string; projectUrl: string }[]>('/api/community/my-events'), enabled: kind !== 'QUESTION', staleTime: 300_000 })
  const send = useMutation({
    mutationFn: () => fetchApi('/api/community', { method: 'POST', body: JSON.stringify({ kind, scope, challengeId: challengeId ?? null, title: f.title, body: f.body || null, link: kind === 'QUESTION' ? null : f.link || null, anonymous: f.anonymous }) }),
    onSuccess: () => { notify.success(L('Sent — the instructor or the branch team looks at it first', 'اتبعت — المدرب أو الفرع هيشوفه الأول')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
      <Input className="h-11" maxLength={120} placeholder={kind === 'QUESTION' ? L('Your question (short)', 'سؤالك (باختصار)') : L('Project name', 'اسم المشروع')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="min-h-[80px] w-full rounded-md border border-slate-200 bg-white p-2" maxLength={3000} placeholder={kind === 'QUESTION' ? L('Explain a bit more…', 'اشرح أكتر شوية…') : L('What did you build? What did you learn?', 'عملت إيه؟ واتعلمت إيه؟')} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      {kind !== 'QUESTION' && <Input className="h-11" dir="ltr" placeholder={L('Project link (Scratch, MakeCode, Tinkercad…) — optional', 'لينك المشروع (Scratch, MakeCode, Tinkercad…) — اختياري')} value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} />}
      {kind !== 'QUESTION' && !!made?.length && !f.link && <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-slate-500">{L('From an event:', 'من فعالية:')}</span>{made.map((m) => <button key={m.id} type="button" className="min-h-9 rounded-full border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800" onClick={() => setF({ ...f, link: m.projectUrl, title: f.title || L(`My project at ${m.titleEn}`, `مشروعي في ${m.titleAr}`).slice(0, 120) })}>🎉 {L(m.titleEn, m.titleAr)}</button>)}</div>}
      {kind === 'QUESTION' && <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" className="h-4 w-4" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} />{L('Ask without my name', 'اسأل من غير اسمي')}</label>}
      <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-500">🛡️ {L('The instructor or the branch team reads it before it is shared. No phone numbers, e-mails or photos of faces.', 'المدرب أو الفرع بيقرا قبل ما يتنشر. من غير أرقام تليفونات ولا إيميلات ولا صور وشوش.')}</p>
      <div className="flex gap-2">
        <Button disabled={f.title.trim().length < 3 || send.isPending} onClick={() => send.mutate()}>{L('Send', 'ابعت')}</Button>
        <Button variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </div>
  )
}
