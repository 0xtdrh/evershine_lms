'use client'

/**
 * S142 «Support» (owner 2/12): the help page — questions and answers by section, a search box, «did this help?», and
 * «didn't find your answer? send a request» (opens the request form with the right type). Staff with help_center rights
 * add / edit / hide answers here (the first version was written by Claude for the owner to review).
 */
import { useUndo } from '@/hooks/use-undo'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { KIND_ICON, KIND_LABEL } from '@/components/complaints/ComplaintThread'
import { ChevronDown, Pencil, Plus, Search, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import { searchArticles } from '@/lib/support/rules'

interface Article {
  id: string; key: string | null; category: string; audience: string; questionEn: string; questionAr: string; answerEn: string; answerAr: string
  keywords: string | null; requestKind: string | null; sort: number; isActive: boolean; views: number; helpful: number; notHelpful: number
}
interface Data { articles: Article[]; manage: boolean; kinds: string[] }

const CATS: Record<string, [string, string, string]> = {
  ACCOUNT: ['Account & sign-in', 'الحساب والدخول', '🔑'], PAYMENT: ['Payments & wallet', 'الدفع والمحفظة', '💳'], ATTENDANCE: ['Attendance', 'الحضور والغياب', '✅'], REGISTER: ['Registration', 'التسجيل', '📝'],
  LESSONS: ['Lessons & homework', 'الدروس والواجبات', '📚'], SCHEDULE: ['Schedule & groups', 'المواعيد والجروبات', '🗓️'], TECH: ['Technical', 'مشاكل تقنية', '🛠️'], OTHER: ['Other', 'حاجات تانية', '💬'],
}
const AUD: Record<string, [string, string]> = { ALL: ['Everyone', 'الكل'], PARENT: ['Parents', 'أولياء الأمور'], STUDENT: ['Students', 'الطلاب'], PARTNER: ['Partners (schools)', 'الشركاء (المدارس)'] }
const EMPTY = { category: 'OTHER', audience: 'ALL', questionAr: '', questionEn: '', answerAr: '', answerEn: '', keywords: '', requestKind: '', sort: 100, isActive: true }

function Editor({ a, onDone }: { a: Article | null; onDone: () => void }) {
  const [f, setF] = useState(a ? { ...a, keywords: a.keywords ?? '', requestKind: a.requestKind ?? '' } : EMPTY)
  const save = useMutation({
    mutationFn: () => fetchApi(a ? `/api/help/${a.id}` : '/api/help', { method: a ? 'PATCH' : 'POST', body: JSON.stringify({ ...f, requestKind: f.requestKind || null, keywords: f.keywords || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظت')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const box = 'w-full rounded-md border border-slate-200 bg-white p-2 text-sm'
  return (
    <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-3">
        <select className={box} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v[2]} {L(v[0], v[1])}</option>)}</select>
        <select className={box} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>{Object.entries(AUD).map(([k, v]) => <option key={k} value={k}>{L('For', 'لـ')}: {L(v[0], v[1])}</option>)}</select>
        <select className={box} value={f.requestKind} onChange={(e) => setF({ ...f, requestKind: e.target.value })}>
          <option value="">{L('«Send a request» button: choose', 'زرار «ابعت طلب»: يختار هو')}</option>
          {['TECH', 'MONEY', 'ADMIN', 'COMPLAINT'].map((k) => <option key={k} value={k}>{KIND_ICON[k]} {KIND_LABEL[k]}</option>)}
        </select>
      </div>
      <Input placeholder={L('Question (Arabic)', 'السؤال (عربي)')} value={f.questionAr} onChange={(e) => setF({ ...f, questionAr: e.target.value })} />
      <textarea className={`${box} min-h-[80px]`} placeholder={L('Answer (Arabic)', 'الإجابة (عربي)')} value={f.answerAr} onChange={(e) => setF({ ...f, answerAr: e.target.value })} />
      <Input placeholder={L('Question (English, optional)', 'السؤال (إنجليزي، اختياري)')} value={f.questionEn} onChange={(e) => setF({ ...f, questionEn: e.target.value })} />
      <textarea className={`${box} min-h-[60px]`} placeholder={L('Answer (English, optional)', 'الإجابة (إنجليزي، اختياري)')} value={f.answerEn} onChange={(e) => setF({ ...f, answerEn: e.target.value })} />
      <Input placeholder={L('Words people may write (comma separated) — the answer shows up while they write a request', 'كلمات ممكن الناس تكتبها (بينهم فاصلة) — الإجابة بتظهر وهو بيكتب طلب')} value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> {L('Shown', 'ظاهرة')}</label>
        <label className="flex items-center gap-1.5">{L('Order', 'الترتيب')} <Input type="number" className="h-9 w-20" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) || 0 })} /></label>
        <Button size="sm" disabled={f.questionAr.trim().length < 3 || f.answerAr.trim().length < 3 || save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </div>
  )
}

export default function HelpPage() {
  useI18n()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['help'], queryFn: () => fetchApi<Data>('/api/help') })
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [voted, setVoted] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<Article | 'new' | null>(null)
  const list = useMemo(() => {
    const rows = (data?.articles ?? []).filter((a) => !cat || a.category === cat)
    return q.trim() ? searchArticles(q, rows) : rows
  }, [data, q, cat])
  const count = (id: string, what: 'view' | 'yes' | 'no') => fetchApi(`/api/help/${id}/count`, { method: 'POST', body: JSON.stringify({ what }) }).catch(() => null)
  const remove = useMutation({ meta: { quiet: true },
    mutationFn: (id: string) => fetchApi(`/api/help/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['help'] }) },
  })
  const undo = useUndo() // S326
  if (isLoading || !data) return <PageSkeleton variant="list" rows={6} />
  const cats = Object.keys(CATS).filter((c) => data.articles.some((a) => a.category === c))
  const canSend = data.kinds.length > 0
  const done = () => { setEditing(null); qc.invalidateQueries({ queryKey: ['help'] }) }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">📖 {L('Help & FAQ', 'مساعدة وأسئلة شائعة')}</h1>
        <p className="text-sm text-slate-500">{L('Quick answers to the common questions. Didn’t find yours? Send us a request.', 'إجابات سريعة على الأسئلة المتكررة. مالقيتش إجابتك؟ ابعتلنا طلب.')}</p>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 ltr:left-3 rtl:right-3" />
        <Input className="h-11 ltr:pl-9 rtl:pr-9" placeholder={L('Search: password, pay, absent, video…', 'دوّر: باسورد، دفع، غياب، فيديو…')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <button type="button" onClick={() => setCat('')} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${!cat ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{L('All', 'الكل')}</button>
        {cats.map((c) => <button key={c} type="button" onClick={() => setCat(c)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${cat === c ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{CATS[c][2]} {L(CATS[c][0], CATS[c][1])}</button>)}
      </div>
      {data.manage && (editing === 'new' ? <Editor a={null} onDone={done} /> : <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> {L('Add an answer', 'ضيف إجابة')}</Button>)}

      <div className="space-y-2 tn-stagger">
        {!list.length && <p className="py-6 text-center text-sm text-slate-500">{L('No answer matches. Send us a request and we will reply.', 'مفيش إجابة مناسبة. ابعتلنا طلب وهنرد عليك.')}</p>}
        {list.filter((a) => !undo.hidden(a.id)).map((a) => editing !== 'new' && editing?.id === a.id ? <Editor key={a.id} a={a} onDone={done} /> : (
          <div key={a.id} className={`rounded-2xl border bg-white ${a.isActive ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-70'}`}>
            <button type="button" onClick={() => { const o = open === a.id ? null : a.id; setOpen(o); if (o) count(a.id, 'view') }} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-start">
              <span className="font-medium text-slate-900">{CATS[a.category]?.[2]} {L(a.questionEn || a.questionAr, a.questionAr)}{!a.isActive && <span className="ms-2 text-xs text-slate-400">({L('hidden', 'مخفية')})</span>}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open === a.id ? 'rotate-180' : ''}`} />
            </button>
            {open === a.id && (
              <div className="space-y-3 border-t border-slate-100 px-3 py-3 text-sm">
                <p className="whitespace-pre-wrap leading-relaxed text-slate-700">{L(a.answerEn || a.answerAr, a.answerAr)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {voted[a.id] === undefined ? (
                    <>
                      <span className="text-xs text-slate-500">{L('Did this help?', 'الإجابة فادتك؟')}</span>
                      <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-full border border-emerald-200 px-3 text-xs text-emerald-700" onClick={() => { setVoted({ ...voted, [a.id]: true }); count(a.id, 'yes') }}><ThumbsUp className="h-3.5 w-3.5" /> {L('Yes', 'أيوه')}</button>
                      <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-full border border-rose-200 px-3 text-xs text-rose-700" onClick={() => { setVoted({ ...voted, [a.id]: false }); count(a.id, 'no') }}><ThumbsDown className="h-3.5 w-3.5" /> {L('No', 'لأ')}</button>
                    </>
                  ) : <span className="text-xs text-slate-500">{voted[a.id] ? L('Thank you!', 'شكرًا!') : L('Sorry — send us a request and we will help.', 'آسفين — ابعتلنا طلب وهنساعدك.')}</span>}
                  {canSend && (voted[a.id] === false || a.requestKind) && (
                    <Link href={`/dashboard/complaints?new=${a.requestKind && data.kinds.includes(a.requestKind) ? a.requestKind : data.kinds[0]}`} className="ms-auto inline-flex min-h-9 items-center rounded-full bg-indigo-600 px-3 text-xs font-semibold text-white">{L('Send a request', 'ابعت طلب')}</Link>
                  )}
                </div>
                {data.manage && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-slate-200 pt-2 text-xs text-slate-500">
                    <span>{L('For', 'لـ')}: {L(AUD[a.audience]?.[0] ?? a.audience, AUD[a.audience]?.[1] ?? a.audience)} · 👁 {a.views} · 👍 {a.helpful} · 👎 {a.notHelpful}</span>
                    <button type="button" className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 hover:bg-slate-100" onClick={() => setEditing(a)}><Pencil className="h-3.5 w-3.5" /> {L('Edit', 'عدّل')}</button>
                    <button disabled={remove.isPending} type="button" className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-rose-600 hover:bg-rose-50" onClick={() => undo.run(a.id, L('Answer deleted', 'الإجابة اتمسحت'), () => remove.mutateAsync(a.id))}><Trash2 className="h-3.5 w-3.5" /> {L('Delete', 'امسح')}</button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {canSend && (
        <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="font-semibold text-indigo-900">{L('Didn’t find your answer?', 'مالقيتش إجابتك؟')}</p>
          <div className="flex flex-wrap gap-2">
            {data.kinds.map((k) => <Link key={k} href={`/dashboard/complaints?new=${k}`} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-indigo-200 bg-white px-3 text-sm font-medium text-indigo-800">{KIND_ICON[k]} {KIND_LABEL[k]}</Link>)}
          </div>
        </div>
      )}
    </div>
  )
}
