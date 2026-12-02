'use client'

/** S142: while someone writes a request, show the help answers that match (from the help page) — many questions end here. */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ChevronDown, Lightbulb } from 'lucide-react'

interface Hit { id: string; questionEn: string; questionAr: string; answerEn: string; answerAr: string; requestKind: string | null }

export function AnswerSuggestions({ text, onAnswered }: { text: string; onAnswered: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 600); return () => clearTimeout(t) }, [text])
  const { data } = useQuery({ queryKey: ['help-suggest', q], queryFn: () => fetchApi<Hit[]>(`/api/help/suggest?q=${encodeURIComponent(q)}`), enabled: q.length >= 4, staleTime: 60_000 })
  if (!data?.length) return null
  const answered = async (id: string) => {
    try { await fetchApi(`/api/help/${id}/count`, { method: 'POST', body: JSON.stringify({ what: 'deflect' }) }) } catch { /* only a counter */ }
    notify.success(L('Glad it helped!', 'مبسوطين إنها ساعدتك!'))
    onAnswered()
  }
  return (
    <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-800"><Lightbulb className="h-4 w-4" /> {L('Before you send — the answer may be here:', 'قبل ما تبعت — ممكن الإجابة تكون هنا:')}</p>
      {data.map((a) => (
        <div key={a.id} className="rounded-lg bg-white">
          <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} className="flex min-h-10 w-full items-center justify-between gap-2 px-2.5 text-start text-sm font-medium text-slate-800">
            {L(a.questionEn, a.questionAr)} <ChevronDown className={`h-4 w-4 shrink-0 transition ${open === a.id ? 'rotate-180' : ''}`} />
          </button>
          {open === a.id && (
            <div className="space-y-2 px-2.5 pb-2.5">
              <p className="whitespace-pre-wrap text-sm text-slate-600">{L(a.answerEn, a.answerAr)}</p>
              <button type="button" onClick={() => answered(a.id)} className="min-h-9 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white">{L('This answered me — no need to send', 'دي جاوبتني — مش محتاج أبعت')}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
