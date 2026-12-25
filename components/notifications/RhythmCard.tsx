'use client'

/** S2764: what rings a parent's phone at once, and what waits for the one Friday message. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EVENT_AR } from '@/lib/notifications/events-ar'
import { MAY_GATHER, type Rhythm } from '@/lib/notifications/rhythm-rules'

export function RhythmCard({ saved, events, canEdit }: { saved: Rhythm; events: { key: string; label: string }[]; canEdit: boolean }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient(), [v, setV] = useState<Rhythm>(saved)
  const save = useMutation({ mutationFn: () => fetchApi('/api/notifications/settings', { method: 'PUT', body: JSON.stringify({ rhythm: v }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['notification-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  const dirty = JSON.stringify(v) !== JSON.stringify(saved)
  return (
    <Card data-testid="rhythm-card">
      <CardHeader className="pb-2"><CardTitle className="text-base">{L('One message a week for the family', 'رسالة واحدة في الأسبوع لولي الأمر')}</CardTitle>
        <CardDescription>{L('What is ticked does not ring the phone: it is in the bell, and it goes out with the Friday message. Absence, money, cancelled sessions, pick-up and incidents always ring at once.', 'اللي عليه علامة مش بيرن على الموبايل: بيبقى في الجرس، وبينزل في رسالة الجمعة. الغياب والفلوس والحصص الملغية والاستلام والحوادث بيرنّوا فورًا دايمًا.')}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium text-slate-800">{L('Gather them', 'اجمعهم')}<input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={v.on} disabled={!canEdit} onChange={(e) => setV({ ...v, on: e.target.checked })} /></label>
        {v.on && <div className="grid gap-x-6 sm:grid-cols-2">{MAY_GATHER.map((k) => <label key={k} className="flex min-h-11 items-center gap-2 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={v.week.includes(k)} disabled={!canEdit} onChange={(e) => setV({ ...v, week: e.target.checked ? [...v.week, k] : v.week.filter((x) => x !== k) })} />{ar ? EVENT_AR[k]?.[0] : events.find((x) => x.key === k)?.label}</label>)}</div>}
        {canEdit && dirty && <Button className="h-11" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>}
      </CardContent>
    </Card>
  )
}
