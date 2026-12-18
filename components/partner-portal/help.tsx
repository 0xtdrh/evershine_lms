'use client'

/**
 * S1130 (owner 18/12): help inside the partner portal — the help-centre answers written for partners (audience PARTNER),
 * edited by the team on /dashboard/help like every other answer. TechNova staff looking (?as=) see the same partner answers.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, MessageCircle, Search } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { Failed, get, Loading } from './bits'

interface Article { id: string; audience: string; questionEn: string; questionAr: string; answerEn: string; answerAr: string; keywords?: string | null }

export function HelpScreen({ as }: { as: string | null }) {
  const ar = useI18n().locale === 'ar'
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const { data, isLoading, error } = useQuery({ queryKey: ['pp-help', as], queryFn: () => get<{ articles: Article[]; contact?: { name: string | null; link: string | null } }>('/api/partner-portal/help', as) })
  if (isLoading) return <Loading />
  if (error) return <Failed error={error} />
  const words = q.trim().toLowerCase()
  const list = (data?.articles ?? []).filter((a) => a.audience === 'PARTNER')
    .filter((a) => !words || `${a.questionAr} ${a.questionEn} ${a.answerAr} ${a.answerEn} ${a.keywords ?? ''}`.toLowerCase().includes(words))
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Help', 'مساعدة')}</h2>
      <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Search className="h-4 w-4 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search: statement, cancel, register…', 'ابحث: كشف، إلغاء، تسجيل…')} className="w-full bg-transparent text-sm outline-none" />
      </label>
      {!list.length && <p className="rounded-xl bg-white p-4 text-sm text-slate-500">{L('No answer found — send us a request from «Requests».', 'مالقيناش إجابة — ابعتلنا طلب من «الطلبات».')}</p>}
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)} className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-3 text-start text-sm font-semibold text-slate-800">
              <span>{ar ? a.questionAr : a.questionEn || a.questionAr}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open === a.id ? 'rotate-180' : ''}`} />
            </button>
            {open === a.id && (
              <div className="px-4 pb-4">
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{ar ? a.answerAr : a.answerEn || a.answerAr}</p>
                {/* S1339 (owner 18/12): still stuck → WhatsApp the account manager (else the branch) */}
                {data?.contact?.link && (
                  <a href={`${data.contact.link}${encodeURIComponent(ar ? a.questionAr : a.questionEn || a.questionAr)}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100">
                    <MessageCircle className="h-4 w-4" />
                    {data.contact.name ? L(`Still need help? Message ${data.contact.name}, your account manager`, `لسه محتاج مساعدة؟ كلّم ${data.contact.name} مدير الحساب`) : L('Still need help? Message us on WhatsApp', 'لسه محتاج مساعدة؟ كلّمنا على واتساب')}
                  </a>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
