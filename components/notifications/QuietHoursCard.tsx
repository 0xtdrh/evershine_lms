'use client'

/** S1353 (owner 20/12): «no messages at night» — one switch and its hours for every automatic message to a family. */

import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, MoonStar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { fetchApi } from '@/lib/api-client'
import { time12 } from '@/lib/groups/slot-text'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import type { QuietSettings } from '@/lib/quiet/rules'

const field = 'mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm disabled:opacity-60'

export function QuietHoursCard({ saved, canEdit }: { saved: QuietSettings; canEdit: boolean }) {
  const { dir } = useI18n()
  const ar = dir === 'rtl'
  const qc = useQueryClient()
  const [v, setV] = useState(saved)
  useEffect(() => setV(saved), [saved])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/notifications/settings', { method: 'PUT', body: JSON.stringify({ quiet: v }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['notification-settings'] }) },
  })
  const same = v.from === v.to
  const changed = v.on !== saved.on || v.from !== saved.from || v.to !== saved.to
  const hour = (key: 'from' | 'to', label: string) => (
    <label className="block text-sm font-medium text-slate-700">{label}
      <input type="time" step={900} className={field} value={v[key]} disabled={!canEdit} onChange={(e) => e.target.value && setV({ ...v, [key]: e.target.value })} />
    </label>
  )
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base"><MoonStar className="h-5 w-5 text-indigo-600" /> {L('No messages at night', 'مفيش رسايل بالليل')}</CardTitle>
          <input type="checkbox" aria-label={L('No messages at night', 'مفيش رسايل بالليل')} className="h-5 w-5 shrink-0 accent-indigo-600" checked={v.on} disabled={!canEdit} onChange={(e) => setV({ ...v, on: e.target.checked })} />
        </div>
        <CardDescription>{v.on
          ? L(`Nothing rings on a family's phone from ${time12(v.from, false)} to ${time12(v.to, false)}. It waits, then reaches them when the time ends.`, `موبايل الأهل والطلاب مش بيرن من ${time12(v.from, true)} لـ ${time12(v.to, true)}. الرسالة بتستنى، وبتوصلهم أول ما الوقت يخلص.`)
          : L('Off: automatic messages go out at any hour, day or night.', 'مقفول: الرسايل التلقائية بتتبعت في أي ساعة، بالنهار أو بالليل.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {v.on && <div className="grid grid-cols-2 gap-3 sm:max-w-sm">{hour('from', L('From', 'من'))}{hour('to', L('To', 'لحد'))}</div>}
        {v.on && same && <p className="text-sm text-red-600">{L('The end must differ from the start.', 'النهاية لازم تختلف عن البداية.')}</p>}
        <p className="text-xs text-slate-500">{L('Always sent at once: a child waiting to be picked up, and a changed sign-in number. Staff notifications are not affected.', 'بيتبعتوا في وقتهم دايمًا: استلام الطفل، وتغيير رقم الدخول. وإشعارات الموظفين مش بتتأثر.')}</p>
        {canEdit && <Button size="sm" className="h-11 sm:h-9" onClick={() => save.mutate()} disabled={save.isPending || !changed || (v.on && same)}>{save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />} {L('Save the hours', 'احفظ المواعيد')}</Button>}
      </CardContent>
    </Card>
  )
}
