'use client'

/**
 * S639 «do it at home» (owner 9/12): curriculum editors write a 5-minute activity for the parent with the child after this
 * session + one question to ask him. Families see it in «My children» after the session is held (also when absent).
 * Saved through /api/curriculum/sessions/[id]/home-activity (a setting: also on a published version, like the gate).
 */

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Home, Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { readHomeActivity } from '@/lib/home-activity/rules'

export function HomeActivityCard({ sessionId, value, canEdit, onSaved }: { sessionId: string; value: unknown; canEdit: boolean; onSaved: () => void }) {
  const cur = readHomeActivity(value)
  const [f, setF] = useState({ textAr: cur?.textAr ?? '', askAr: cur?.askAr ?? '', textEn: cur?.textEn ?? '', askEn: cur?.askEn ?? '' })
  const save = useMutation({
    mutationFn: (activity: typeof f | null) => fetchApi(`/api/curriculum/sessions/${sessionId}/home-activity`, { method: 'PUT', body: JSON.stringify({ activity }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const ok = f.textAr.trim().length >= 5
  return (
    <Card data-testid="home-activity-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Home className="h-4 w-4 text-emerald-600" aria-hidden />{L('Do it at home', 'اعملوها في البيت')}</CardTitle>
        <CardDescription>{L('5 minutes for the parent with the child after this session, with what is at home. Families see it after the session (also when the child was absent).', '5 دقايق لولي الأمر مع ابنه بعد الحصة دي، بحاجات موجودة في البيت. العيلة بتشوفه بعد الحصة (حتى لو الطفل غاب).')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <label className="block space-y-1"><span className="font-medium">{L('The activity (Arabic)', 'النشاط (عربي)')}</span>
          <Textarea disabled={!canEdit} rows={3} maxLength={600} value={f.textAr} onChange={(e) => setF({ ...f, textAr: e.target.value })} placeholder={L('e.g. Build a tower of 10 cups together and count…', 'مثلاً: ابنوا مع بعض برج من 10 كوبايات وعدّوا…')} /></label>
        <label className="block space-y-1"><span className="font-medium">{L('Ask him (Arabic, optional)', 'اسأله (عربي، اختياري)')}</span>
          <Input disabled={!canEdit} maxLength={200} value={f.askAr} onChange={(e) => setF({ ...f, askAr: e.target.value })} placeholder={L('e.g. What does a loop do?', 'مثلاً: الـ Loop بيعمل إيه؟')} /></label>
        <details className="text-slate-600"><summary className="cursor-pointer">{L('English (optional)', 'إنجليزي (اختياري)')}</summary>
          <div className="mt-2 space-y-2">
            <Textarea disabled={!canEdit} rows={2} maxLength={600} value={f.textEn} onChange={(e) => setF({ ...f, textEn: e.target.value })} />
            <Input disabled={!canEdit} maxLength={200} value={f.askEn} onChange={(e) => setF({ ...f, askEn: e.target.value })} />
          </div>
        </details>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="sm" disabled={!ok || save.isPending} onClick={() => save.mutate(f)}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>
            {cur && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => { setF({ textAr: '', askAr: '', textEn: '', askEn: '' }); save.mutate(null) }}>{L('Remove', 'شيله')}</Button>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
