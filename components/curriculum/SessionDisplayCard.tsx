'use client'

/**
 * S102 (owner 29/11): how this lesson is shown to students — one under the other / one at a time / pages (a few items
 * together, then the next page) — and whether the next step waits until this one is done. A setting (works on a
 * published version too). PUT /api/curriculum/sessions/[id]/display.
 */

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type { DisplayMode, SessionDisplay } from '@/lib/lms/display'
import { LayoutList, Loader2 } from 'lucide-react'

export function SessionDisplayCard({ sessionId, display, blocks, canEdit, onSaved }: {
  sessionId: string; display: SessionDisplay | null; blocks: { id: string; type: string; titleEn?: string | null; titleAr?: string | null }[]; canEdit: boolean; onSaved: () => void
}) {
  const { pick } = useI18n()
  const [mode, setMode] = useState<DisplayMode | 'AGE'>(display?.mode ?? 'AGE')
  const [stepGate, setStepGate] = useState(!!display?.stepGate)
  const [pages, setPages] = useState<Record<string, number>>(display?.pages ?? {})
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/curriculum/sessions/${sessionId}/display`, { method: 'PUT', body: JSON.stringify({ display: mode === 'AGE' ? null : { mode, stepGate, pages: mode === 'PAGES' ? pages : {} } }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const opts: [DisplayMode | 'AGE', string, string][] = [['AGE', 'By age (young: one at a time)', 'حسب السن (الصغيرين: خطوة خطوة)'], ['SCROLL', 'One under the other', 'تحت بعض'], ['STEPS', 'One at a time', 'خطوة خطوة'], ['PAGES', 'Pages', 'صفحات']]
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><LayoutList className="h-4 w-4 text-indigo-600" /> {L('How students see this lesson', 'الطالب بيشوف الدرس ده إزاي')}</CardTitle>
        <CardDescription>{L('The instructor may change it for a group unless it is locked (Permissions page per instructor, or on the group).', 'المدرب يقدر يغيّرها لجروبه إلا لو مقفولة (صفحة الصلاحيات لكل مدرب، أو من الجروب).')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex flex-wrap gap-1">
          {opts.map(([m, en, ar]) => <button key={m} type="button" disabled={!canEdit} onClick={() => setMode(m)} className={`min-h-9 rounded-full border px-3 text-xs ${mode === m ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200'}`}>{L(en, ar)}</button>)}
        </div>
        {mode !== 'AGE' && mode !== 'SCROLL' && <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!canEdit} checked={stepGate} onChange={(e) => setStepGate(e.target.checked)} /> {L('«Next» waits until the student ticks what is on the screen', '«التالي» يستنى لحد ما الطالب يعلّم اللي على الشاشة')}</label>}
        {mode === 'PAGES' && (
          <div className="space-y-1 rounded-lg bg-slate-50 p-2">
            <p className="text-xs text-slate-600">{L('Page of each item (same number = shown together):', 'صفحة كل جزء (نفس الرقم = بيظهروا مع بعض):')}</p>
            {blocks.map((b, i) => (
              <label key={b.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">{i + 1}. {pick(b.titleEn ?? '', b.titleAr ?? '') || b.type}</span>
                <select disabled={!canEdit} className="h-8 rounded border px-1" value={pages[b.id] ?? ''} onChange={(e) => setPages({ ...pages, [b.id]: Number(e.target.value) })}>
                  <option value="">—</option>
                  {Array.from({ length: Math.max(blocks.length, 1) }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{L(`page ${n}`, `صفحة ${n}`)}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        {canEdit && <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>}
      </CardContent>
    </Card>
  )
}
