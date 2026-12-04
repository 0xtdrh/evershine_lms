'use client'

/** Owner 5/12 — first week of a new family: «how was the first session?» on the parent home (3 answers, one tap). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

interface Q { studentId: string; firstName: string; groupName: string }

export function FirstWeekCard() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['first-week-q'], queryFn: () => fetchApi<{ items: Q[] }>('/api/guardian-portal/first-week'), staleTime: 60_000, retry: false })
  const [open, setOpen] = useState<{ q: Q; answer: 'TALK' | 'UNHAPPY' } | null>(null)
  const [note, setNote] = useState('')
  const send = useMutation({
    mutationFn: (b: object) => fetchApi<{ told: boolean }>('/api/guardian-portal/first-week', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => {
      setOpen(null)
      qc.invalidateQueries({ queryKey: ['first-week-q'] })
      notify.success(r?.told ? L('Thank you — we will call you today', 'شكراً — هنكلّمك النهارده') : L('Thank you — happy to have you!', 'شكراً — مبسوطين إنكم معانا!'))
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.items.length) return null
  return (
    <section className="space-y-2" data-testid="first-week-card">
      {data.items.map((q) => (
        <div key={q.studentId} className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
          <p className="font-bold text-sky-950">{L(`How was ${q.firstName}'s first session?`, `أول حصة لـ ${q.firstName} كانت إزاي؟`)}</p>
          {q.groupName && <p className="text-xs text-sky-900/80">{q.groupName}</p>}
          {open?.q.studentId === q.studentId ? (
            <div className="space-y-2">
              <textarea aria-label={L('Tell us more (optional)', 'قولنا أكتر (اختياري)')} placeholder={L('Tell us more (optional)', 'قولنا أكتر (اختياري)')} className="min-h-16 w-full rounded-xl border border-slate-200 p-3 text-sm" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpen(null)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
                <button type="button" disabled={send.isPending} onClick={() => send.mutate({ studentId: q.studentId, answer: open.answer, note: note || null })} className="min-h-11 flex-1 rounded-xl bg-sky-600 text-sm font-bold text-white">{L('Send', 'ابعت')}</button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2">
              <button type="button" disabled={send.isPending} onClick={() => send.mutate({ studentId: q.studentId, answer: 'HAPPY' })} className="min-h-12 rounded-xl bg-emerald-600 font-semibold text-white">😊 {L('Great — happy', 'كانت حلوة — مبسوطين')}</button>
              <button type="button" onClick={() => { setOpen({ q, answer: 'TALK' }); setNote('') }} className="min-h-12 rounded-xl border border-amber-300 bg-white font-semibold text-amber-900">💬 {L('We want to talk to you', 'عايزين نتكلم معاكم')}</button>
              <button type="button" onClick={() => { setOpen({ q, answer: 'UNHAPPY' }); setNote('') }} className="min-h-12 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700">😕 {L('Not happy', 'مش مبسوطين')}</button>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
