'use client'

/**
 * Events batch 3 (owner 19/12, design-events §16) — the marketing of one event, in three short parts:
 *  Post      = what to post now (the plan), the design and the text ready for it, for each channel
 *  Results   = what every channel and version brought, its cost, the two versions side by side
 *  Choices   = who it is sent to by itself, offers, second version, photos, families' words, questions
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, Loader2, Megaphone, SlidersHorizontal } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import type { kit } from '@/lib/events/marketing'
import type { Marketing, PostKind } from '@/lib/events/marketing-rules'
import { Choices } from './Choices'
import { PostPart } from './PostPart'
import { ResultsPart } from './ResultsPart'

export type Kit = Awaited<ReturnType<typeof kit>>
export interface Tools { id: string; data: Kit; save: (v: Partial<Marketing>, done?: () => void) => void; act: (body: unknown, done?: () => void) => void; busy: boolean }

type Part = 'POST' | 'RESULTS' | 'CHOICES'
export function MarketingPanel({ id, post }: { id: string; post?: PostKind | null }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['event-marketing', id]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Kit>(`/api/events/${id}/marketing`) })
  const [part, setPart] = useState<Part>('POST')
  const send = useMutation({
    mutationFn: ({ method, body }: { method: 'PUT' | 'POST'; body: unknown; done?: () => void }) => fetchApi(`/api/events/${id}/marketing`, { method, body: JSON.stringify(body) }),
    onSuccess: (_r, v) => { notify.success(L('Saved', 'اتحفظ')); v.done?.(); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (error) return <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{(error as Error).message}</p>
  if (isLoading || !data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const tools: Tools = { id, data, busy: send.isPending, save: (body, done) => send.mutate({ method: 'PUT', body, done }), act: (body, done) => send.mutate({ method: 'POST', body, done }) }
  const tabs: { key: Part; icon: typeof Megaphone; label: string }[] = [
    { key: 'POST', icon: Megaphone, label: L('Post', 'انشر') },
    ...(data.results ? [{ key: 'RESULTS' as const, icon: BarChart3, label: L('Results', 'النتايج') }] : []),
    { key: 'CHOICES', icon: SlidersHorizontal, label: L('Choices', 'الاختيارات') },
  ]
  return (
    <section className="space-y-3">
      <div role="tablist" aria-label={L('Marketing', 'التسويق')} className="flex gap-2">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={part === t.key} onClick={() => setPart(t.key)} className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-semibold ${part === t.key ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>
      {part === 'POST' ? <PostPart t={tools} post={post ?? null} /> : part === 'RESULTS' && data.results ? <ResultsPart t={tools} /> : <Choices t={tools} />}
    </section>
  )
}
