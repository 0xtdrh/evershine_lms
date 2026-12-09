'use client'

/**
 * S366 (owner 4/12): which key numbers people with this job title see above the lists (students, groups, collection,
 * tasks). Nothing chosen = the base role's numbers. Up to 4, in the order tapped. Super Admin (the job titles page).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Def = { key: string; en: string; ar: string }
type Data = { catalog: Record<string, Def[]>; screens: string[]; titles: Record<string, Record<string, string[]>> }

const SCREEN_NAME: Record<string, [string, string]> = { students: ['Students', 'الطلاب'], groups: ['Groups', 'الجروبات'], collection: ['Fee collection', 'التحصيل'], tasks: ['Tasks', 'المهام'], attendance: ['Attendance', 'الحضور'], invoices: ['Invoices', 'الفواتير'], waiting: ['Waiting list', 'قايمة الانتظار'], crm: ['Customer follow-up', 'متابعة العملاء'], complaints: ['Complaints', 'الشكاوى'],
  renewals: ['Renewals', 'التجديدات'], wallet: ['Wallet', 'المحفظة'], refunds: ['Refunds', 'المرتجعات'], expenses: ['Expenses', 'المصاريف'], treasury: ['Accounts & cash', 'الحسابات والخزنة'],
  staff: ['All staff', 'كل الموظفين'], leaves: ['Leaves', 'الإجازات'], announcements: ['Announcements', 'الإعلانات'], sessionReports: ['Session reports', 'تقارير الحصص'], levelResults: ['Level results', 'نتايج المستوى'] }

export function TitleScreenNumbers({ titleId }: { titleId: string }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['jt-screen-numbers'], queryFn: () => fetchApi<Data>('/api/job-titles/screen-numbers'), enabled: open })
  const save = useMutation({
    mutationFn: (b: { screen: string; keys: string[] }) => fetchApi('/api/job-titles/screen-numbers', { method: 'PUT', body: JSON.stringify({ titleId, ...b }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['jt-screen-numbers'] }); qc.invalidateQueries({ queryKey: ['screen-numbers'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const mine = data?.titles[titleId] ?? {}
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="jt-screen-numbers">
      <button type="button" className="flex w-full items-center justify-between text-start" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <span className="block text-sm font-semibold text-slate-800">{L('Numbers at the top of the screens', 'الأرقام اللي فوق الشاشات')}</span>
          <span className="block text-xs text-slate-500">{L('What people with this title see first above each list. Nothing chosen = the base role’s numbers.', 'اللي أصحاب المسمّى ده يشوفوه الأول فوق كل قايمة. لو ماختارتش = أرقام الدور الأساسي.')}</span>
        </span>
        <span className="text-xs text-indigo-700">{open ? L('Hide', 'اقفل') : L('Choose', 'اختار')}</span>
      </button>
      {open && data && (
        <div className="mt-3 space-y-3">
          {data.screens.map((sc) => {
            const keys = mine[sc] ?? []
            const toggle = (k: string) => {
              const next = keys.includes(k) ? keys.filter((x) => x !== k) : [...keys, k]
              if (next.length > 4) { notify.error(L('Up to 4 numbers', 'أقصى حاجة 4 أرقام')); return }
              save.mutate({ screen: sc, keys: next })
            }
            return (
              <div key={sc} data-screen={sc}>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-bold text-slate-700">{ar ? SCREEN_NAME[sc]?.[1] : SCREEN_NAME[sc]?.[0]}</p>
                  {keys.length ? (
                    <button disabled={save.isPending} type="button" className="flex items-center gap-1 text-xs text-indigo-700" onClick={() => save.mutate({ screen: sc, keys: [] })}><RotateCcw className="h-3 w-3" />{L('Back to the base role', 'رجّع للأساسي')}</button>
                  ) : <span className="text-xs text-slate-400">{L('(base role)', '(زي الدور الأساسي)')}</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {data.catalog[sc].map((n) => {
                    const i = keys.indexOf(n.key)
                    return (
                      <button key={n.key} type="button" disabled={save.isPending} onClick={() => toggle(n.key)} data-num={n.key} data-on={i >= 0 ? '1' : '0'}
                        className={`flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium ${i >= 0 ? 'bg-indigo-100 text-indigo-800 ring-2 ring-indigo-400' : 'bg-slate-100 text-slate-600'}`}>
                        {i >= 0 && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] text-white">{i + 1}</span>}
                        {ar ? n.ar : n.en}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
