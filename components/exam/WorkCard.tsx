'use client'
/** S2771: what this lecture is — an explanation, a homework or an exam (curriculum page). */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { readWork, WORK_KINDS, WORK_TEXT, type WorkKind } from '@/lib/exam/rules'

const ABOUT: Record<WorkKind, [string, string]> = {
  EXPLAIN: ['Hints, and the right answer shows at once.', 'فيه تلميح، والإجابة الصح بتظهر على طول.'],
  HOMEWORK: ['Hints are there; he is told right or wrong, never the right answer.', 'فيه تلميح، وبيعرف صح ولا غلط، من غير ما نقوله الإجابة الصح.'],
  EXAM: ['Hidden until he presses «start», a clock, one try, nothing said until the end. The mark goes into the level result.', 'مستخبي لحد ما يدوس «ابدأ»، بوقت، محاولة واحدة، ومفيش حاجة بتتقال غير في الآخر. الدرجة بتدخل نتيجة المستوى.'],
}
type Check = { questions: number; warnings: { en: string; ar: string }[] }

export function WorkCard({ sessionId, work, onSaved }: { sessionId: string; work: unknown; onSaved: () => void }) {
  const { pick } = useI18n()
  const [w, setW] = useState(readWork(work))
  const check = useQuery({ queryKey: ['exam-check', sessionId], queryFn: () => fetchApi<Check>(`/api/curriculum/sessions/${sessionId}/work`), enabled: w.kind === 'EXAM' })
  const save = useMutation({ mutationFn: () => fetchApi<Check>(`/api/curriculum/sessions/${sessionId}/work`, { method: 'PUT', body: JSON.stringify(w) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void check.refetch(); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{L('This lecture is', 'المحاضرة دي')}</CardTitle><CardDescription>{pick(...ABOUT[w.kind])}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={L('This lecture is', 'المحاضرة دي')}>
          {WORK_KINDS.map((k) => <Button key={k} type="button" role="radio" aria-checked={w.kind === k} variant={w.kind === k ? 'default' : 'outline'} className="min-h-11" onClick={() => setW({ ...w, kind: k })}>{pick(...WORK_TEXT[k])}</Button>)}
          {w.kind === 'EXAM' && <label className="flex items-center gap-2 text-sm">{L('Minutes', 'الدقايق')} <Input type="number" min={5} max={240} className="h-11 w-24" value={w.minutes} onChange={(e) => setW({ ...w, minutes: Number(e.target.value) })} /></label>}
        </div>
        {w.kind === 'EXAM' && check.data && (
          <div className="space-y-1 text-sm">
            {check.data.questions > 0 && <p className="text-emerald-700">{L(`${check.data.questions} question(s) marked by the server`, `أسئلة السيرفر هيصحّحها: ${check.data.questions}`)}</p>}
            {check.data.warnings.map((x) => <p key={x.en} className="text-amber-700">⚠ {pick(x.en, x.ar)}</p>)}
          </div>
        )}
        <Button size="sm" className="min-h-9" disabled={save.isPending || (w.kind === 'EXAM' && !(w.minutes >= 5 && w.minutes <= 240))} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
      </CardContent>
    </Card>
  )
}
