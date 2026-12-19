'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Check, Loader2, Lock, Send, Star, ThumbsDown, ThumbsUp } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'

/** Two-language label map: reading a key gives the text in the current language (lookups, Object.entries keys stay codes). */
const bi = (m: Record<string, [string, string]>): Record<string, string> =>
  new Proxy({} as Record<string, string>, { get: (_t, k) => (typeof k === 'string' && m[k] ? L(m[k][0], m[k][1]) : undefined) })

export const STATUS_STEPS = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const
export const STATUS_LABEL = bi({ NEW: ['New', 'جديدة'], IN_PROGRESS: ['Being handled', 'جاري الحل'], RESOLVED: ['Solved', 'اتحلّت'], CLOSED: ['Closed', 'اتقفلت'] })
export const KIND_LABEL = bi({ TECH: ['Technical help', 'مساعدة تقنية'], MONEY: ['Money', 'فلوس'], ADMIN: ['Admin request', 'طلب إداري'], COMPLAINT: ['Complaint', 'شكوى'], SUGGESTION: ['Suggestion', 'اقتراح'], PRAISE: ['Thank you', 'شكر'] })
/** S142: the request types with an icon, in the order shown to families. */
export const KIND_ICON: Record<string, string> = { TECH: '🛠️', MONEY: '💳', ADMIN: '🗂️', COMPLAINT: '😟', SUGGESTION: '💡', PRAISE: '🙏' }
export const TOPIC_LABEL = bi({ INSTRUCTOR: ['Instructor', 'المدرب'], SCHEDULE: ['Schedule', 'المواعيد'], PAYMENT: ['Payments', 'الدفع'], PLACE: ['Place', 'المكان'], SESSION: ['Sessions', 'الحصص'], EVENT: ['Events', 'الفعاليات'], OTHER: ['Other', 'حاجة تانية'] })

interface Detail {
  id: string; number: string | null; kind: string; topic: string | null; status: string; source: string; text: string
  sender: string; senderRole: string; student: { id: string; name: string; registrationNumber: string } | null; group: string | null
  assignedToId: string | null; dueAt: string | null; escalatedAt: string | null; satisfied: boolean | null; handlingRating: number | null; createdAt: string
  legacyRemarks: string | null
  replies: { id: string; body: string; internal: boolean; fromStaff: boolean; author: string; createdAt: string }[]
  handlers: { id: string; name: string }[]
  canHandle: boolean
}

const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' })

/** Phase D: one complaint — stage tracker, conversation, actions (staff) or "solved?" (sender). */
export function ComplaintThread({ id, staff }: { id: string; staff: boolean }) {
  useI18n() // re-render on a language switch
  const qc = useQueryClient()
  const [reply, setReply] = useState('')
  const [internal, setInternal] = useState(false)
  const [stars, setStars] = useState(0)
  const [showReplies, setShowReplies] = useState(false)
  const { data: quick } = useQuery({ queryKey: ['complaint-replies', id], queryFn: () => fetchApi<{ id: string; key: string | null; nameEn: string; nameAr: string; textEn: string; textAr: string }[]>(`/api/complaints/${id}/replies`), enabled: staff && showReplies })
  const { data: c, isLoading } = useQuery({ queryKey: ['complaint', id], queryFn: () => fetchApi<Detail>(`/api/complaints/${id}`) })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['complaint', id] }); qc.invalidateQueries({ queryKey: ['complaints'] }) }
  const send = useMutation({
    mutationFn: () => fetchApi(`/api/complaints/${id}`, { method: 'POST', body: JSON.stringify({ body: reply, internal: staff && internal }) }),
    onSuccess: () => { setReply(''); setInternal(false); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const patch = useMutation({
    mutationFn: (body: { status?: string; assignedToId?: string | null }) => fetchApi(`/api/complaints/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const confirm = useMutation({
    mutationFn: (satisfied: boolean) => fetchApi(`/api/complaints/${id}/confirm`, { method: 'POST', body: JSON.stringify({ satisfied, rating: stars || null }) }),
    onSuccess: (_r, satisfied) => { notify.success(satisfied ? L('Thank you!', 'شكرًا!') : L('Sorry — we will follow up again', 'آسفين — هنتابع تاني')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !c) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  const stepIdx = STATUS_STEPS.indexOf(c.status as (typeof STATUS_STEPS)[number])

  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-xs text-slate-500">{c.number} · {KIND_LABEL[c.kind] ?? c.kind}{c.topic ? ` · ${TOPIC_LABEL[c.topic] ?? c.topic}` : ''}{c.source === 'PHONE' ? L(' · recorded by phone', ' · اتسجلت بالتليفون') : c.source === 'AUTO_RATING' ? L(' · from a low rating', ' · من تقييم قليل') : ''}</p>
        <p className="font-semibold text-slate-800">{c.sender}{c.student ? ` · ${L('about', 'بخصوص')} ${c.student.name}` : ''}{c.group ? ` · ${c.group}` : ''}</p>
        {staff && c.escalatedAt && <p className="text-xs font-semibold text-rose-600">{L('Escalated to the branch manager (no reply before the deadline)', 'اتصعّدت لمدير الفرع (مفيش رد قبل الميعاد)')}</p>}
      </div>

      {/* stage tracker */}
      <div className="flex items-center gap-1">
        {STATUS_STEPS.map((s, i) => (
          <div key={s} className="flex flex-1 items-center gap-1">
            <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${i <= stepIdx ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{i < stepIdx ? <Check className="h-3.5 w-3.5" /> : i + 1}</div>
            <span className={`text-[11px] ${i <= stepIdx ? 'font-semibold text-indigo-700' : 'text-slate-400'}`}>{STATUS_LABEL[s]}</span>
            {i < STATUS_STEPS.length - 1 && <div className={`h-0.5 flex-1 ${i < stepIdx ? 'bg-indigo-600' : 'bg-slate-200'}`} />}
          </div>
        ))}
      </div>

      {/* conversation */}
      <div className="space-y-2">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">{c.sender} · {when(c.createdAt)}</p>
          <p className="whitespace-pre-wrap text-slate-800">{c.text}</p>
        </div>
        {c.legacyRemarks && <div className="rounded-lg bg-indigo-50 p-3"><p className="text-xs text-indigo-600">{L('TechNova team', 'فريق TechNova')}</p><p>{c.legacyRemarks}</p></div>}
        {c.replies.map((r) => (
          <div key={r.id} className={`rounded-lg p-3 ${r.internal ? 'border border-dashed border-amber-300 bg-amber-50' : r.fromStaff ? 'ml-6 bg-indigo-50' : 'mr-6 bg-slate-50'}`}>
            <p className="flex items-center gap-1 text-xs text-slate-500">{r.internal && <Lock className="h-3 w-3" />}{r.internal ? L('Internal note · ', 'ملاحظة داخلية · ') : ''}<bdi>{r.author}</bdi> · <bdi dir="ltr">{when(r.createdAt)}</bdi></p>
            <p className="whitespace-pre-wrap text-slate-800">{r.body}</p>
          </div>
        ))}
      </div>

      {/* sender: was it solved? */}
      {!staff && c.status === 'RESOLVED' && (
        <div className="space-y-2 rounded-lg border-2 border-emerald-200 bg-emerald-50 p-3">
          <p className="font-semibold text-emerald-800">{L('Is the problem really solved?', 'المشكلة اتحلّت فعلًا؟')}</p>
          <div className="flex items-center gap-1">
            <span className="mr-1 text-xs text-slate-600">{L('How did we handle it?', 'إيه رأيك في تعاملنا؟')}</span>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setStars(n)}><Star className={`h-5 w-5 ${n <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="gap-1 bg-emerald-600 hover:bg-emerald-700" disabled={confirm.isPending} onClick={() => confirm.mutate(true)}><ThumbsUp className="h-4 w-4" /> {L('Yes, thank you', 'أيوه، شكرًا')}</Button>
            <Button size="sm" variant="outline" className="gap-1 text-rose-600" disabled={confirm.isPending} onClick={() => confirm.mutate(false)}><ThumbsDown className="h-4 w-4" /> {L('No, not yet', 'لأ، لسه')}</Button>
          </div>
        </div>
      )}
      {c.status === 'CLOSED' && c.satisfied != null && <p className="text-xs text-slate-500">{L('Sender said', 'صاحب الرسالة قال')}: {c.satisfied ? L('solved 👍', 'اتحلّت 👍') : L('not solved 👎', 'ماتحلّتش 👎')}{c.handlingRating ? ` · ${c.handlingRating}/5` : ''}</p>}

      {/* staff actions */}
      {staff && c.canHandle && c.status !== 'CLOSED' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
          <Select value={c.assignedToId ?? 'none'} onValueChange={(v) => patch.mutate({ assignedToId: v === 'none' ? null : v })}>
            <SelectTrigger className="h-8 w-48"><SelectValue placeholder={L('Responsible', 'المسؤول')} /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{L('Nobody yet', 'لسه محدش')}</SelectItem>
              {c.handlers.map((h) => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {c.status === 'NEW' && <Button disabled={patch.isPending} size="sm" variant="outline" className="h-8" onClick={() => patch.mutate({ status: 'IN_PROGRESS' })}>{L('Start handling', 'ابدأ الحل')}</Button>}
          {c.status !== 'RESOLVED' && <Button disabled={patch.isPending} size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700" onClick={() => patch.mutate({ status: 'RESOLVED' })}>{L('Mark as solved', 'اتحلّت')}</Button>}
          <Button disabled={patch.isPending} size="sm" variant="ghost" className="h-8" onClick={() => patch.mutate({ status: 'CLOSED' })}>{L('Close', 'اقفل')}</Button>
        </div>
      )}

      {/* reply */}
      {c.status !== 'CLOSED' && (!staff || c.canHandle) && (
        <div className="space-y-2">
          {staff && (
            <div className="space-y-1.5">
              <button type="button" onClick={() => setShowReplies(!showReplies)} className="flex min-h-9 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700">⚡ {L('Quick replies', 'ردود جاهزة')}</button>
              {showReplies && (
                <div className="flex max-h-44 flex-col gap-1 overflow-y-auto rounded-lg border border-slate-200 p-1.5">
                  {!quick ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : !quick.length ? <p className="text-xs text-slate-400">{L('No templates yet (Message templates page).', 'مفيش قوالب لسه (صفحة قوالب الرسايل).')}</p> : quick.map((q) => (
                    <button key={q.id} type="button" onClick={() => { setReply(L(q.textEn, q.textAr)); setShowReplies(false) }} className="rounded-md px-2 py-1.5 text-start text-xs hover:bg-slate-50">
                      <b className="block text-slate-700">{L(q.nameEn || q.nameAr, q.nameAr)}</b><span className="line-clamp-2 text-slate-500">{L(q.textEn, q.textAr)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <textarea className="min-h-[70px] w-full rounded-md border border-slate-200 bg-white p-2" maxLength={5000} placeholder={staff ? L('Reply to the sender…', 'رد على صاحب الرسالة…') : L('Add a message…', 'اكتب رسالة…')} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="flex items-center justify-between gap-2">
            {staff ? <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> {L('Internal note (staff only)', 'ملاحظة داخلية (للموظفين بس)')}</label> : <span />}
            <Button size="sm" className="gap-1" disabled={!reply.trim() || send.isPending} onClick={() => send.mutate()}>{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {L('Send', 'ابعت')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
