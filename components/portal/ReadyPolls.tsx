'use client'

/**
 * «جاهزين تبدأوا؟» on the parent home (docs/design-waiting-list.md, batch 2): a new group is being planned — which times
 * suit the child? Tick all that suit, or «none». Inside «needs your answer» until answered; `answered` = it can be changed.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { compactSlots } from '@/lib/groups/slot-text'
import type { FamilyPoll } from '@/lib/waiting/polls'

export const useReadyPolls = () => useQuery({ queryKey: ['family-ready-polls'], queryFn: () => fetchApi<FamilyPoll[]>('/api/guardian-portal/waiting-poll'), staleTime: 60_000, retry: false })

function ReadyPoll({ p }: { p: FamilyPoll }) {
  const { dir } = useI18n()
  const qc = useQueryClient()
  const [edit, setEdit] = useState(!p.answer)
  const [picks, setPicks] = useState<string[]>(p.answer ?? (p.options.length === 1 ? [p.options[0].id] : []))
  const send = useMutation({
    mutationFn: (v: string[]) => fetchApi('/api/guardian-portal/waiting-poll', { method: 'POST', body: JSON.stringify({ pollId: p.pollId, studentId: p.studentId, picks: v }) }),
    onSuccess: async (_r, v) => {
      notify.success(v.length ? L('Thank you. We tell you when the group opens.', 'شكرًا. هنبلغكم أول ما الجروب يتفتح.') : L('Thank you. Your place in line is the same.', 'شكرًا. دوركم زي ما هو.'))
      setPicks(v); setEdit(false)
      await qc.invalidateQueries({ queryKey: ['family-ready-polls'] })
    },
    onError: (e: Error) => { notify.error(e.message); void qc.invalidateQueries({ queryKey: ['family-ready-polls'] }) },
  })
  const text = (slots: { dayOfWeek: number; time: string }[]) => compactSlots(slots, dayName, dir === 'rtl')
  const until = new Date(p.until).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4" data-testid="ready-poll">
      <div>
        <p className="font-bold text-sky-950">{L(`Ready to start? A new group for ${p.child}`, `جاهزين تبدأوا؟ جروب جديد لـ ${p.child}`)}</p>
        <p className="text-sm text-sky-900">{p.course} · {p.branch}</p>
        {p.away && <p className="mt-1 text-sm font-medium text-amber-800">{L('In this branch, not yours. If it is far, say no: your place in your branch stays.', 'في الفرع ده، مش في فرعكم. لو بعيد عليكم قولوا مش مناسب، ودوركم في فرعكم زي ما هو.')}</p>}
      </div>
      {edit ? (
        <>
          <div className="space-y-2">
            {p.options.map((o) => (
              <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-sky-200 bg-white px-3 text-sm font-medium">
                <input type="checkbox" className="h-5 w-5 accent-sky-700" checked={picks.includes(o.id)} onChange={(e) => setPicks(e.target.checked ? [...picks, o.id] : picks.filter((x) => x !== o.id))} />
                {text(o.slots)}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={send.isPending || !picks.length} onClick={() => send.mutate(picks)} className="min-h-11 flex-1 rounded-xl bg-sky-700 text-sm font-bold text-white disabled:opacity-50">{L('This suits us', 'ده يناسبنا')}</button>
            <button type="button" disabled={send.isPending} onClick={() => send.mutate([])} className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 disabled:opacity-50">{L('Does not suit', 'مش مناسب')}</button>
          </div>
          <p className="text-xs text-sky-900">{L(`Answer until ${until}. No money now, and your place in line stays the same.`, `الرد لحد ${until}. مفيش دفع دلوقتي، ودوركم زي ما هو في كل الأحوال.`)}</p>
        </>
      ) : (
        <div className="flex items-center justify-between gap-2 text-sm text-sky-900">
          <span>{picks.length ? `${L('You said:', 'ردكم:')} ${p.options.filter((o) => picks.includes(o.id)).map((o) => text(o.slots)).join(L(' or ', ' أو '))}` : L('You said: no time suits', 'ردكم: مفيش ميعاد مناسب')}</span>
          <button type="button" onClick={() => setEdit(true)} className="min-h-11 shrink-0 font-semibold text-sky-800 underline">{L('Change', 'غيّره')}</button>
        </div>
      )}
    </div>
  )
}

export function ReadyPolls({ answered = false }: { answered?: boolean }) {
  useI18n()
  const { data } = useReadyPolls()
  return <>{data?.filter((p) => !!p.answer === answered).map((p) => <ReadyPoll key={`${p.pollId}-${p.studentId}`} p={p} />)}</>
}
