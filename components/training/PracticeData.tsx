'use client'

/** S2792: «بيانات التمرين» on the training notes page — made-up data for the new screens, one press (Super Admin, training copy). */
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { STEPS, STEP_TEXT, type SeedStep } from '@/lib/training/seed-steps'

type State = Partial<Record<SeedStep, { note: string; ids?: { groupId?: string } }>>

export function PracticeData() {
  const { data: session } = useSession(), qc = useQueryClient(), sa = session?.user?.role === 'SUPER_ADMIN'
  const { data } = useQuery({ queryKey: ['training-seed'], queryFn: () => fetchApi<State>('/api/training-seed'), retry: false, enabled: sa })
  const [now, setNow] = useState<SeedStep | null>(null)
  if (!sa || !data) return null
  const left = STEPS.filter((s) => !data[s])

  const fill = async () => {
    try {
      for (const step of left) {
        setNow(step)
        qc.setQueryData(['training-seed'], await fetchApi<State>('/api/training-seed', { method: 'POST', body: JSON.stringify({ step }) }))
      }
      notify.success(L('The practice data is ready', 'بيانات التمرين جاهزة'))
    } catch (e) { notify.error((e as Error).message) } finally { setNow(null) }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="practice-data">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900">🧪 {L('Practice data', 'بيانات التمرين')}</h2>
          <p className="text-sm text-slate-500">{L('Made-up data for the new screens. It is added once and nothing is deleted.', 'بيانات وهمية للشاشات الجديدة. بتتضاف مرة واحدة ومفيش حاجة بتتمسح.')}</p>
        </div>
        {left.length > 0 && <button type="button" disabled={!!now} onClick={fill} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-50">{now ? L('Preparing…', 'بيجهّز…') : left.length === STEPS.length ? L('Add it', 'ضيفها') : L('Finish the rest', 'كمّل الباقي')}</button>}
      </div>
      <ul className="divide-y divide-slate-100">
        {STEPS.map((s) => {
          const [en, ar, href] = STEP_TEXT[s], done = data[s]
          return (
            <li key={s} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span aria-hidden>{done ? '✅' : now === s ? '⏳' : '⬜'}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-slate-800">{L(en, ar)}</span>
                {done && <span className="block text-xs text-slate-500">{done.note}</span>}
              </span>
              {done && <Link href={done.ids?.groupId ? `${href}?group=${done.ids.groupId}` : href} className="inline-flex min-h-10 items-center text-xs font-semibold text-indigo-700 underline">{L('Open', 'افتحها')}</Link>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
