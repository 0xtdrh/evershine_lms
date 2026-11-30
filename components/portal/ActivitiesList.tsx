'use client'

/**
 * S75 reports (owner 29/11): the parent sees each interactive activity of the child — videos with questions, lesson
 * HTML files, H5P — with the score, finished or not, the tries, and (on a tap) every question with the child's answer.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { CheckCircle2, ChevronDown, Loader2, PencilLine, XCircle } from 'lucide-react'

type Row = {
  blockId: string; kind: 'VIDEO' | 'HTML' | 'H5P'; titleEn: string; titleAr: string
  session: { number: number; titleEn: string; titleAr: string } | null
  percent: number | null; completed: boolean; attempts: number; flagged: boolean; at: string
  answers: { question: string; answer: string; correct: boolean; firstCorrect: boolean; tries: number; written?: boolean }[]
}
const ICON = { VIDEO: '🎬', HTML: '🧩', H5P: '🧩' } as const

export function ActivitiesList({ studentId, enabled }: { studentId: string; enabled: boolean }) {
  const { pick } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const { data, isLoading, error } = useQuery({ queryKey: ['child-activities', studentId], queryFn: () => fetchApi<Row[]>(`/api/guardian-portal/children/${studentId}/activities`), enabled: enabled && !!studentId })
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  if (error) return null // lessons switched off: nothing to show
  if (!data?.length) return <p className="text-sm text-slate-500">{L('No interactive activities yet.', 'لسه مفيش أنشطة تفاعلية.')}</p>
  return (
    <div className="space-y-2">
      {data.map((r) => {
        const isOpen = open === r.blockId
        const tone = r.percent == null ? 'text-slate-500' : r.percent >= 75 ? 'text-emerald-700' : r.percent >= 50 ? 'text-amber-700' : 'text-rose-700'
        return (
          <div key={r.blockId} className="rounded-xl border border-slate-200 bg-white">
            <button type="button" onClick={() => setOpen(isOpen ? null : r.blockId)} disabled={!r.answers.length} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-start">
              <span className="text-2xl">{ICON[r.kind]}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-800">{pick(r.titleEn, r.titleAr)}</span>
                <span className="block text-xs text-slate-500">
                  {r.session ? L(`Session ${r.session.number}`, `الحصة ${r.session.number}`) : ''}
                  {' · '}{r.completed ? L('finished', 'خلّصه') : L('not finished yet', 'لسه ما خلّصش')}
                  {r.attempts > 1 ? L(` · ${r.attempts} tries`, ` · ${r.attempts} محاولات`) : ''}
                </span>
              </span>
              <span className={`text-base font-bold ${tone}`}>{r.flagged ? '—' : r.percent != null ? `${Math.round(r.percent)}%` : '✓'}</span>
              {!!r.answers.length && <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${isOpen ? 'rotate-180' : ''}`} />}
            </button>
            {r.flagged && <p className="px-3 pb-2 text-[11px] text-slate-500">{L('This score is not counted (it needs the instructor to check it).', 'الدرجة دي مش محسوبة (محتاجة المدرب يراجعها).')}</p>}
            {isOpen && (
              <ul className="space-y-2 border-t border-slate-100 px-3 py-2">
                {r.answers.map((a, k) => (
                  <li key={k} className="text-sm">
                    <p className="font-medium text-slate-700">{a.question}</p>
                    <p className={`flex items-center gap-1 ${a.written ? 'text-slate-600' : a.correct ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {a.written ? <PencilLine className="h-4 w-4" /> : a.correct ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                      {a.answer || '—'}
                      {!a.written && a.tries > 1 && <span className="text-xs text-slate-500">{a.firstCorrect ? '' : L(` (right after ${a.tries} tries)`, ` (صح بعد ${a.tries} محاولات)`)}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
