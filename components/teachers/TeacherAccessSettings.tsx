'use client'

/** 2026-10-24 (owner): how long an instructor still sees a finished group and its students (Super Admin / Admin).
 *  S2065: + how many days back an instructor may still record attendance (default 7; the office has no limit). */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { L } from '@/lib/i18n/client'

type S = { finishedGroupDays: number; backDays: number }

export function TeacherAccessSettings() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['teacher-access-settings'], queryFn: () => fetchApi<S>('/api/teachers/access/settings') })
  const [days, setDays] = useState('')
  const [back, setBack] = useState('')
  useEffect(() => { if (data) { setDays(String(data.finishedGroupDays)); setBack(String(data.backDays)) } }, [data])
  const save = useMutation({
    mutationFn: (body: Partial<S>) => fetchApi('/api/teachers/access/settings', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['teacher-access-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const row = (value: string, set: (v: string) => void, saved: number, key: keyof S, testId: string) => (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Input type="number" min={0} max={365} className="h-10 w-24" value={value} onChange={(e) => set(e.target.value)} data-testid={testId} />
      <span className="text-slate-600">{L('days', 'يوم')}</span>
      <Button size="sm" disabled={save.isPending || value === '' || Number(value) === saved} onClick={() => save.mutate({ [key]: Number(value) })}>{L('Save', 'احفظ')}</Button>
    </div>
  )
  return (
    <div id="access" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
      <div>
        <p className="font-semibold text-slate-800">{L('What instructors see', 'المدرب بيشوف إيه')}</p>
        <p className="mt-1 text-xs text-slate-500">{L('Instructors see only the students of their own groups and never invoices. After a group finishes, its instructor still sees it for:', 'المدرب بيشوف طلاب جروباته بس ومن غير فواتير. ولما الجروب يخلص، المدرب بيفضل شايفه (علشان الدرجات النهائية والواجبات المتأخرة) لمدة:')}</p>
        {row(days, setDays, data.finishedGroupDays, 'finishedGroupDays', 'access-finished-days')}
      </div>
      <div className="border-t border-slate-100 pt-3">
        <p className="font-semibold text-slate-800">{L('Recording old sessions', 'تسجيل حصص قديمة')}</p>
        <p className="mt-1 text-xs text-slate-500">{L('An instructor may record or change the attendance of a session up to this many days back (the office has no limit; every change is in the change log):', 'المدرب يقدر يسجّل أو يعدّل حضور حصة لحد عدد الأيام ده بس (المكتب مالوش حد، وكل تعديل بيتسجّل في سجل التعديلات):')}</p>
        {row(back, setBack, data.backDays, 'backDays', 'access-back-days')}
      </div>
    </div>
  )
}
