'use client'

/**
 * S639 «do it at home» for the family (owner 9/12): the activity of the last session of each of the child's groups, one
 * question to ask him, and «we did it 👍» (optional; the instructor sees how many families did it). Hidden when there is
 * none. Learning area (X13) is checked by the API.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Home, ThumbsUp } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'

interface Act { groupId: string; group: string; sessionId: string; sessionNumber: number; sessionTitle: string; textAr: string; textEn: string | null; askAr: string | null; askEn: string | null; done: boolean }

export function HomeActivityFamily({ studentId, canMark = true }: { studentId: string; canMark?: boolean }) {
  useI18n()
  const en = L('en', 'ar') === 'en'
  const qc = useQueryClient()
  const key = ['home-activity', studentId]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<Act[]>(`/api/guardian-portal/home-activity?studentId=${studentId}`), staleTime: 120_000, retry: false })
  if (!data?.length) return null
  const done = async (a: Act) => {
    try { await fetchApi('/api/guardian-portal/home-activity', { method: 'POST', body: JSON.stringify({ studentId, sessionId: a.sessionId }) }); qc.invalidateQueries({ queryKey: key }); notify.success(L('Well done! 👏', 'برافو عليكم! 👏')) }
    catch (e) { notify.error(e instanceof Error ? e.message : 'Error') }
  }
  return (
    <div className="space-y-2" data-testid="home-activity">
      {data.map((a) => (
        <div key={a.sessionId} className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-2 font-semibold text-emerald-900"><Home className="h-5 w-5" aria-hidden />{L('Do it at home', 'اعملوها في البيت')}</div>
          <p className="mt-0.5 text-xs text-emerald-800/80">{L(`After session ${a.sessionNumber}`, `بعد حصة ${a.sessionNumber}`)}{a.sessionTitle ? ` · ${a.sessionTitle}` : ''}</p>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{en && a.textEn ? a.textEn : a.textAr}</p>
          {(a.askAr || a.askEn) && <p className="mt-2 text-sm"><b>{L('Ask him: ', 'اسأله: ')}</b>{en && a.askEn ? a.askEn : a.askAr}</p>}
          {canMark && (a.done
            ? <p className="mt-2 text-sm font-semibold text-emerald-700" data-testid="home-activity-done">{L('You did it 👍', 'عملتوها 👍')}</p>
            : <button type="button" onClick={() => done(a)} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-sm font-semibold text-emerald-800" data-testid="home-activity-mark"><ThumbsUp className="h-4 w-4" aria-hidden />{L('We did it', 'عملناها')}</button>)}
        </div>
      ))}
    </div>
  )
}
