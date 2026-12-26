'use client'

import { waHref } from '@/lib/ui/whatsapp'
import Link from 'next/link'
import { localizeMessage, browserLang } from '@/lib/i18n/api-messages'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CHANNEL_LABEL, REASON_LABEL } from '@/components/students/StudentContactLogCard'
import { Check, Loader2, PhoneCall } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { FamilyBoard } from '@/components/family/FamilyBoard'
import { useUrlTab } from '@/hooks/use-url-tab'
import { L, useI18n } from '@/lib/i18n/client'

interface Row {
  id: string
  followUpAt: string
  channel: string
  reason: string
  summary: string
  createdAt: string
  by: string | null
  student: { id: string; name: string; registrationNumber: string } | null
  guardian: { name: string; phone: string } | null
}
interface Data { overdue: Row[]; today: Row[]; upcoming: Row[]; counts: { overdue: number; today: number; upcoming: number } }

const wa = waHref

/** Parent follow-ups: overdue, today and the next two weeks (phase A). */
export default function FollowUpsPage() {
  useI18n() // re-render on a language switch
  const qc = useQueryClient()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading, error } = useQuery({ queryKey: ['follow-ups'], queryFn: () => fetchApi<Data>('/api/contact-logs/follow-ups'), enabled: tab === 'dates' })
  const done = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/contact-logs/${id}`, { method: 'PATCH', body: JSON.stringify({ followUpDone: true }) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); qc.invalidateQueries({ queryKey: ['follow-ups'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not save', 'ماتحفظش')),
  })
  // `total` = the real number from the server (the rows are capped)
  const section = (title: string, rows: Row[], tone: string, total = rows.length) => (
    <Card>
      <CardHeader className="pb-2"><CardTitle className={`text-sm ${tone}`}>{title} ({total})</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {rows.length === 0 && <p className="text-slate-500">{L('Nothing here.', 'مفيش حاجة هنا.')}</p>}
        {total > rows.length && <p className="text-xs text-slate-500">{L(`Showing the first ${rows.length} of ${total}.`, `ظاهر أول ${rows.length} من ${total}.`)}</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
            <div className="min-w-0">
              <p className="font-medium text-slate-800">
                {r.student ? <Link href={`/dashboard/students/${r.student.id}`} className="hover:underline">{r.student.name}</Link> : '—'}
                <span className="ml-1 text-xs text-slate-400">{r.student?.registrationNumber}</span>
              </p>
              <p className="text-xs text-slate-500">
                {L('Follow-up', 'متابعة')} {new Date(r.followUpAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))} · {CHANNEL_LABEL[r.channel] ?? r.channel} · {REASON_LABEL[r.reason] ?? r.reason}{r.by ? ` · ${L('by', 'من')} ${r.by}` : ''}
              </p>
              <p className="mt-0.5 text-slate-700">{localizeMessage(r.summary, browserLang())}</p>
              {r.guardian && <p className="text-xs text-slate-500">{r.guardian.name} · {r.guardian.phone}</p>}
            </div>
            <div className="flex gap-1.5">
              {r.guardian && (
                <a href={wa(r.guardian.phone)} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline" className="h-7 text-xs">WhatsApp</Button>
                </a>
              )}
              <Button size="sm" className="h-7 gap-1 text-xs" disabled={done.isPending} onClick={() => done.mutate(r.id)}><Check className="h-3.5 w-3.5" /> {L('Done', 'تم')}</Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
  const board = tab !== 'dates'
  return (
    <PageFrame>
      <PageHeader icon={PhoneCall} title={L('Families to follow', 'متابعة العائلات')} help={L('Every family that needs you now is one row: a call you promised, a task, a child who went quiet, a family at risk. Press «Talked» after the call.', 'كل عيلة محتاجاك دلوقتي سطر واحد: مكالمة وعدت بيها، مهمة، طفل بطّل يفتح المنصة، عيلة في خطر. بعد المكالمة دوس «كلمتهم».')} />
      <div className="flex gap-2" role="tablist">
        {([['board', L('Families', 'العائلات')], ['dates', L('Calls by date', 'المكالمات بالتاريخ')]] as const).map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={board === (k === 'board')} onClick={() => setTab(k)} className={`min-h-10 rounded-lg border px-4 text-sm font-semibold ${board === (k === 'board') ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{t}</button>)}
      </div>
      {board ? <FamilyBoard /> : <>
      {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
      {error && <p className="text-sm text-rose-600">{(error as Error).message}</p>}
      {data && (
        <>
          {section(L('Overdue', 'متأخرة'), data.overdue, 'text-rose-700', data.counts?.overdue)}
          {section(L('Today', 'النهارده'), data.today, 'text-indigo-700', data.counts?.today)}
          {section(L('Next two weeks', 'الأسبوعين الجايين'), data.upcoming, 'text-slate-700', data.counts?.upcoming)}
        </>
      )}
      </>}
    </PageFrame>
  )
}
