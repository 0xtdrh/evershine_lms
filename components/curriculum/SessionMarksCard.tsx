'use client'

/**
 * S2478 (owner 24/12): the session's marks in the curriculum — up to 3 things the child should do ALONE this session
 * (✓ in the attendance screen). A setting, so it can change on a published version too. PUT /api/curriculum/sessions/[id]/marks.
 * No grade, no ranking; the skill link is only a label for now (no automatic skill score until the owner approves a method).
 */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2, Plus, Trash2 } from 'lucide-react'

interface Mark { key: string; ar: string; en: string; noteAr?: string; noteEn?: string; skillId?: string | null }
const slug = (n: number, en: string) => `s${String(n).padStart(2, '0')}_${en.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'mark'}`

export function SessionMarksCard({ sessionId, sessionNumber, marks, canEdit, onSaved }: { sessionId: string; sessionNumber: number; marks: Mark[] | null; canEdit: boolean; onSaved: () => void }) {
  const [list, setList] = useState<Mark[]>(marks ?? [])
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/curriculum/sessions/${sessionId}/marks`, { method: 'PUT', body: JSON.stringify({ marks: list.map((m, i) => ({ ...m, key: m.key || slug(sessionNumber, m.en || `mark ${i + 1}`) })) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const put = (i: number, p: Partial<Mark>) => setList((x) => x.map((m, j) => (j === i ? { ...m, ...p } : m)))
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">✅ {L('Session marks', 'علامات الحصة')}</CardTitle>
        <CardDescription>{L('Up to 3 things the child should do ALONE this session. The instructor ticks ✓ after the session; empty = we follow it up (never a fail).', 'لحد 3 حاجات الطفل يعملها لوحده في الحصة دي. المدرب بيعلّم ✓ بعد الحصة؛ الفاضي = هنتابعه (مش رسوب).')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!list.length && <p className="text-xs text-slate-500">{L('No marks yet.', 'مفيش علامات لسه.')}</p>}
        {list.map((m, i) => (
          <div key={i} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-2">
            <Input disabled={!canEdit} placeholder={L('Arabic — e.g. moved Bibo square by square', 'بالعربي — مثلًا حرّك بيبو مربع مربع')} value={m.ar} onChange={(e) => put(i, { ar: e.target.value })} maxLength={80} dir="rtl" />
            <Input disabled={!canEdit} placeholder={L('English — e.g. moved square by square', 'بالإنجليزي — مثلًا moved square by square')} value={m.en} onChange={(e) => put(i, { en: e.target.value })} maxLength={80} dir="ltr" />
            <Input disabled={!canEdit} placeholder={L('Note for the instructor (optional)', 'ملاحظة للمدرب (اختياري)')} value={m.noteAr ?? ''} onChange={(e) => put(i, { noteAr: e.target.value })} maxLength={200} className="sm:col-span-2" />
            {canEdit && <Button type="button" variant="ghost" size="sm" className="justify-self-start text-red-600" onClick={() => setList((x) => x.filter((_, j) => j !== i))}><Trash2 className="me-1 h-4 w-4" />{L('Remove', 'شيل')}</Button>}
          </div>
        ))}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {list.length < 3 && <Button type="button" variant="outline" size="sm" onClick={() => setList((x) => [...x, { key: '', ar: '', en: '' }])}><Plus className="me-1 h-4 w-4" />{L('Add a mark', 'ضيف علامة')}</Button>}
            <Button type="button" size="sm" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
