'use client'

/**
 * S316 (screens batch 2, owner 4/12): the order of the menu sections for people with this job title (Home always first).
 * Tap the sections in the order wanted; nothing chosen = the base role's order. Super Admin (the job titles page).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Data = { hubs: { key: string; en: string; ar: string }[]; titles: Record<string, string[]> }

export function TitleMenuOrder({ titleId }: { titleId: string }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['jt-menu-order'], queryFn: () => fetchApi<Data>('/api/job-titles/menu-order'), enabled: open })
  const save = useMutation({
    mutationFn: (order: string[]) => fetchApi('/api/job-titles/menu-order', { method: 'PUT', body: JSON.stringify({ titleId, order }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['jt-menu-order'] }); qc.invalidateQueries({ queryKey: ['my-permissions'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const order = (data?.titles[titleId] ?? []).filter((k) => k !== 'home')
  const toggle = (k: string) => save.mutate(order.includes(k) ? order.filter((x) => x !== k) : [...order, k])
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="jt-menu-order">
      <button type="button" className="flex w-full items-center justify-between text-start" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <span className="block text-sm font-semibold text-slate-800">{L('Order of the menu', 'ترتيب القايمة')}</span>
          <span className="block text-xs text-slate-500">{L('Which sections come first for this title (Home is always first). Nothing chosen = the base role’s order.', 'أنهي أقسام تيجي الأول لأصحاب المسمّى ده (الرئيسية دايمًا الأول). لو ماختارتش = ترتيب الدور الأساسي.')}</span>
        </span>
        <span className="text-xs text-indigo-700">{open ? L('Hide', 'اقفل') : L('Choose', 'اختار')}</span>
      </button>
      {open && data && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            {order.length ? (
              <button disabled={save.isPending} type="button" className="flex items-center gap-1 text-xs text-indigo-700" onClick={() => save.mutate([])}><RotateCcw className="h-3 w-3" />{L('Back to the base role', 'رجّع للأساسي')}</button>
            ) : <span className="text-xs text-slate-400">{L('(base role)', '(زي الدور الأساسي)')}</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            {data.hubs.filter((h) => h.key !== 'home').map((h) => {
              const i = order.indexOf(h.key)
              return (
                <button key={h.key} type="button" disabled={save.isPending} onClick={() => toggle(h.key)} data-hub={h.key} data-on={i >= 0 ? '1' : '0'}
                  className={`rounded-full border px-2.5 py-1 text-xs ${i >= 0 ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                  {i >= 0 && <span className="me-1">{i + 1}.</span>}{ar ? h.ar : h.en}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
