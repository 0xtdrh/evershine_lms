'use client'

/**
 * 3-أ (S193 S200 S212) — the lesson plan in the curriculum editor: the parts in order (minutes, must / important / optional, what
 * the instructor and the children do, the exact words), materials, safety, faults, challenges. The curriculum team's file fills it.
 * Changes on a draft only.
 */
import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, FileUp, Loader2, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PlanRehearsal } from './PlanRehearsal'
import { isTeamPart, NEEDS, NEED_LABEL, newPartId, PART_LABEL, PART_TYPES, plannedMinutes, planSchema, practiceMinutes, readPlan, type LessonPlan, type PlanPart } from '@/lib/lesson-plan/rules'

const area = 'min-h-[60px] w-full rounded-md border border-slate-200 bg-white p-2 text-sm'
const pickBox = 'h-10 rounded-md border border-slate-200 bg-white px-2 text-sm'
const empty = (): LessonPlan => planSchema.parse({ parts: [] })
const lines = (s: string) => s.split('\n')

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1 text-xs text-slate-600"><span>{label}</span>{children}</label>
}

export function LessonPlanCard({ sessionId, plan: raw, duration, canEdit, canPrint = false, title = '', marks = [], blocks, onSaved }: { sessionId: string; plan: unknown; duration: number | null; canEdit: boolean; canPrint?: boolean; title?: string; marks?: { key: string; ar: string; en: string }[]; blocks: { id: string; type: string; titleEn: string | null; titleAr: string | null }[]; onSaved: () => void }) {
  const { pick } = useI18n()
  const saved = readPlan(raw)
  const [plan, setPlan] = useState<LessonPlan | null>(saved)
  const [open, setOpen] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [practise, setPractise] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const change = (p: LessonPlan) => { setPlan(p); setDirty(true) }
  const put = (v: Partial<LessonPlan>) => plan && change({ ...plan, ...v })
  const part = (i: number, v: Partial<PlanPart>) => plan && put({ parts: plan.parts.map((p, j) => (j === i ? { ...p, ...v } : p)) })
  const move = (i: number, d: number) => { if (!plan) return; const a = [...plan.parts]; [a[i], a[i + d]] = [a[i + d], a[i]]; put({ parts: a }) }
  const save = useMutation({
    mutationFn: (p: LessonPlan | null) => fetchApi<{ problems: { en: string; ar: string }[] }>(`/api/curriculum/sessions/${sessionId}/plan`, { method: 'PUT', body: JSON.stringify({ plan: p }) }),
    onSuccess: (r) => { setDirty(false); if (r.problems.length) notify.warning(`${L('Saved. Before publishing:', 'اتحفظت. قبل النشر:')} ${r.problems.map((x) => pick(x.en, x.ar)).join(' · ')}`); else notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const load = async (f: File) => {
    try {
      if (f.size > 2_000_000) throw new Error(L('The file is too big', 'الملف كبير'))
      const r = await fetchApi<{ plan: LessonPlan }>(`/api/curriculum/sessions/${sessionId}/plan`, { method: 'PUT', body: JSON.stringify({ file: JSON.parse(await f.text()) }) })
      change(r.plan); notify.success(L(`${r.plan.parts.length} parts read — look at them, then save`, `اتقرا ${r.plan.parts.length} أجزاء — راجعهم وبعدين احفظ`))
    } catch (e) { notify.error(e instanceof SyntaxError ? L('This is not a session file', 'ده مش ملف حصة') : (e as Error).message) }
  }
  const total = plan ? plannedMinutes(plan) : 0, practice = plan && total ? Math.round((practiceMinutes(plan) / total) * 100) : 0
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">🧭 {L('Lesson plan', 'خطة الحصة')}</CardTitle>
        <CardDescription>{L('The instructor follows these parts on his phone during the live lesson. «Must» parts cannot be skipped. The time is a guide.', 'المدرب بيمشي على الأجزاء دي من موبايله في الحصة المباشرة. الجزء «لازم» مالوش تخطي، والوقت دليل بس.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!plan && <p className="text-sm text-slate-500">{L('This session has no plan yet.', 'الحصة دي مالهاش خطة لسه.')}</p>}
        {saved && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPractise(true)}>🎬 {L('Practise the session', 'اتدرّب على الحصة')}</Button>
            {canPrint && <Button type="button" size="sm" variant="outline" asChild><a href={`/reports/lesson-guide/${sessionId}`} target="_blank" rel="noopener noreferrer">🖨️ {L('Teacher’s guide + children’s cards', 'دليل المدرّسة + كارت الحصة')}</a></Button>}
          </div>
        )}
        {practise && saved && <PlanRehearsal plan={saved} title={title} marks={marks} onClose={() => setPractise(false)} />}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {!plan && <Button type="button" size="sm" onClick={() => change({ ...empty(), parts: [blank()] })}><Plus className="me-1 h-4 w-4" />{L('Write a plan', 'اكتب خطة')}</Button>}
            <Button type="button" size="sm" variant="outline" onClick={() => file.current?.click()}><FileUp className="me-1 h-4 w-4" />{L('From the team’s file (JSON)', 'من ملف الفريق (JSON)')}</Button>
            <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f) }} />
          </div>
        )}
        {plan && (
          <>
            <p className="rounded-xl bg-slate-50 p-2 text-sm text-slate-700">⏱ {total} {L('minutes', 'دقيقة')}{duration ? ` / ${duration}` : ''} · 🛠️ {L('practical', 'عملي')} {practice}% · {plan.parts.length} {L('parts', 'أجزاء')}</p>
            <div className="space-y-2">
              {plan.parts.map((p, i) => (
                <div key={p.id} className="rounded-xl border border-slate-200">
                  <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} className="flex min-h-12 w-full items-center gap-2 p-2 text-start text-sm">
                    <span className="text-lg">{PART_LABEL[p.type][2]}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{p.title || pick(PART_LABEL[p.type][0], PART_LABEL[p.type][1])}</span>
                    <span className="text-xs text-slate-500">{p.minutes}′ · {pick(...NEED_LABEL[p.need])}</span>
                  </button>
                  {open === p.id && (
                    <fieldset disabled={!canEdit} className="space-y-2 border-t border-slate-100 p-2">
                      <div className="flex flex-wrap gap-2">
                        <select aria-label={L('Kind', 'النوع')} className={pickBox} value={p.type} onChange={(e) => part(i, { type: e.target.value as PlanPart['type'] })}>{PART_TYPES.map((x) => <option key={x} value={x}>{PART_LABEL[x][2]} {pick(PART_LABEL[x][0], PART_LABEL[x][1])}</option>)}</select>
                        <select aria-label={L('Need', 'الأهمية')} className={pickBox} value={p.need} onChange={(e) => part(i, { need: e.target.value as PlanPart['need'] })}>{NEEDS.map((x) => <option key={x} value={x}>{pick(...NEED_LABEL[x])}</option>)}</select>
                        <Input aria-label={L('Minutes', 'الدقايق')} type="number" min={1} max={240} className="w-20" value={p.minutes} onChange={(e) => part(i, { minutes: Math.min(240, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
                        <label className="flex min-h-10 items-center gap-1 text-xs"><input type="checkbox" checked={p.safety} onChange={(e) => part(i, { safety: e.target.checked })} />🦺 {L('Safety check first', 'مراجعة أمان الأول')}</label>
                      </div>
                      <Input placeholder={L('Title', 'العنوان')} maxLength={120} value={p.title} onChange={(e) => part(i, { title: e.target.value })} />
                      <Field label={L('The instructor does', 'المدرب يعمل')}><textarea className={area} maxLength={1500} value={p.teacher} onChange={(e) => part(i, { teacher: e.target.value })} /></Field>
                      <Field label={L('The children do', 'الأطفال يعملوا')}><textarea className={area} maxLength={1500} value={p.student} onChange={(e) => part(i, { student: e.target.value })} /></Field>
                      <Field label={L('Say it like this (only the instructor sees it)', 'قولها كده (المدرب بس يشوفها)')}><textarea className={area} maxLength={4000} value={p.script} onChange={(e) => part(i, { script: e.target.value })} /></Field>
                      <Field label={L('Common mistakes', 'أخطاء بتتكرر')}><textarea className={area} maxLength={1500} value={p.mistakes} onChange={(e) => part(i, { mistakes: e.target.value })} /></Field>
                      {isTeamPart(p.type) && <Field label={L('Points the instructor confirms, one per line', 'نقط المدرب يأكدها، كل نقطة في سطر')}><textarea className={area} value={p.points.join('\n')} onChange={(e) => part(i, { points: lines(e.target.value).slice(0, 8).map((x) => x.slice(0, 160)) })} /></Field>}
                      {isTeamPart(p.type) && (
                        <>
                          <Field label={L('Steps for the children', 'خطوات الأطفال')}><textarea className={area} maxLength={2000} value={p.steps} onChange={(e) => part(i, { steps: e.target.value })} /></Field>
                          <Field label={L('Ready code (they copy or download it)', 'كود جاهز (ينسخوه أو ينزّلوه)')}><textarea dir="ltr" className={`${area} font-mono text-xs`} maxLength={20000} value={p.code} onChange={(e) => part(i, { code: e.target.value, codeLang: p.codeLang || 'ino' })} /></Field>
                          <select aria-label={L('File kind', 'نوع الملف')} className={pickBox} value={p.codeLang} onChange={(e) => part(i, { codeLang: e.target.value as PlanPart['codeLang'] })}><option value="">—</option><option value="ino">Arduino (.ino)</option><option value="py">Python (.py)</option><option value="js">JavaScript (.js)</option><option value="txt">Text (.txt)</option></select>
                        </>
                      )}
                      {!!blocks.length && (
                        <div className="space-y-1 text-xs text-slate-600"><p>{L('What the screen shows in this part', 'الشاشة تعرض إيه في الجزء ده')}</p>
                          <div className="flex flex-wrap gap-1.5">{blocks.map((b) => { const on = p.blockIds.includes(b.id); return <button key={b.id} type="button" onClick={() => part(i, { blockIds: on ? p.blockIds.filter((x) => x !== b.id) : [...p.blockIds, b.id] })} className={`min-h-9 rounded-full px-3 ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{pick(b.titleEn, b.titleAr) || b.type}</button> })}</div>
                        </div>
                      )}
                      {!!marks.length && (
                        <div className="space-y-1 text-xs text-slate-600"><p>{L('Session marks the children show here', 'علامات الحصة اللي بتبان في الجزء ده')}</p>
                          <div className="flex flex-wrap gap-1.5">{marks.map((m) => { const on = p.markKeys.includes(m.key); return <button key={m.key} type="button" aria-pressed={on} onClick={() => part(i, { markKeys: on ? p.markKeys.filter((x) => x !== m.key) : [...p.markKeys, m.key].slice(-3) })} className={`min-h-9 rounded-full px-3 ${on ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{pick(m.en, m.ar)}</button> })}</div>
                        </div>
                      )}
                      {canEdit && (
                        <div className="flex gap-1">
                          <Button type="button" size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={L('Up', 'لفوق')}><ArrowUp className="h-4 w-4" /></Button>
                          <Button type="button" size="sm" variant="ghost" disabled={i === plan.parts.length - 1} onClick={() => move(i, 1)} aria-label={L('Down', 'لتحت')}><ArrowDown className="h-4 w-4" /></Button>
                          <Button type="button" size="sm" variant="ghost" className="ms-auto text-rose-600" disabled={plan.parts.length === 1} onClick={() => put({ parts: plan.parts.filter((_, j) => j !== i) })}><Trash2 className="me-1 h-4 w-4" />{L('Remove', 'شيل')}</Button>
                        </div>
                      )}
                    </fieldset>
                  )}
                </div>
              ))}
              {canEdit && plan.parts.length < 30 && <Button type="button" size="sm" variant="outline" onClick={() => { const n = blank(); put({ parts: [...plan.parts, n] }); setOpen(n.id) }}><Plus className="me-1 h-4 w-4" />{L('Add a part', 'ضيف جزء')}</Button>}
            </div>
            <details className="rounded-xl border border-slate-200 p-2">
              <summary className="cursor-pointer text-sm font-semibold">{L('Preparation, safety and challenges', 'التجهيز والأمان والتحديات')}</summary>
              <fieldset disabled={!canEdit} className="mt-2 space-y-2">
                <Field label={L('What the session teaches', 'هدف الحصة')}><textarea className={area} maxLength={600} value={plan.objective} onChange={(e) => put({ objective: e.target.value })} /></Field>
                <Field label={L('Children in a team', 'كام طفل في الفريق')}><Input type="number" min={1} max={10} className="w-24" value={plan.perTeam} onChange={(e) => put({ perTeam: Math.min(10, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} /></Field>
                <div className="space-y-1.5"><p className="text-xs text-slate-600">{L('Materials', 'الخامات')}</p>
                  {plan.materials.map((m, i) => (
                    <div key={i} className="flex flex-wrap gap-1.5">
                      <Input className="min-w-40 flex-1" maxLength={160} value={m.item} onChange={(e) => put({ materials: plan.materials.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)) })} />
                      <Input aria-label={L('How many', 'كام')} type="number" min={1} max={99} className="w-16" value={m.count} onChange={(e) => put({ materials: plan.materials.map((x, j) => (j === i ? { ...x, count: Math.min(99, Math.max(1, Math.round(Number(e.target.value)) || 1)) } : x)) })} />
                      <select aria-label={L('For', 'لكل')} className={pickBox} value={m.per} onChange={(e) => put({ materials: plan.materials.map((x, j) => (j === i ? { ...x, per: e.target.value as 'TEAM' } : x)) })}><option value="TEAM">{L('each team', 'لكل فريق')}</option><option value="STUDENT">{L('each child', 'لكل طفل')}</option><option value="GROUP">{L('the whole group', 'للجروب كله')}</option></select>
                      <Button type="button" size="sm" variant="ghost" aria-label={L('Remove', 'شيل')} onClick={() => put({ materials: plan.materials.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-rose-600" /></Button>
                    </div>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={() => put({ materials: [...plan.materials, { item: '', count: 1, per: 'TEAM' }] })}><Plus className="me-1 h-4 w-4" />{L('Add', 'ضيف')}</Button>
                </div>
                <Field label={L('Before the session, one per line', 'قبل الحصة، كل حاجة في سطر')}><textarea className={area} value={plan.setup.join('\n')} onChange={(e) => put({ setup: lines(e.target.value).slice(0, 20) })} /></Field>
                <Field label={L('Safety list, one per line', 'قايمة الأمان، كل حاجة في سطر')}><textarea className={area} value={plan.safety.join('\n')} onChange={(e) => put({ safety: lines(e.target.value).slice(0, 20) })} /></Field>
                <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={plan.newPiece} onChange={(e) => put({ newPiece: e.target.checked })} />{L('A new piece: each team tests it alone before building', 'فيه قطعة جديدة: كل فريق يختبرها لوحدها قبل التركيب')}</label>
                {plan.newPiece && (['piece', 'program', 'expect', 'ifNot'] as const).map((k) => <Field key={k} label={{ piece: L('The piece', 'القطعة'), program: L('The small test program', 'برنامج الاختبار الصغير'), expect: L('What should happen', 'المفروض يحصل إيه'), ifNot: L('If it does not', 'لو محصلش') }[k]}><textarea className={area} value={plan.pieceTest[k]} onChange={(e) => put({ pieceTest: { ...plan.pieceTest, [k]: e.target.value } })} /></Field>)}
                <Field label={L('Common faults: problem | cause | fix (one per line)', 'أعطال متوقعة: العطل | السبب | الحل (كل عطل في سطر)')}><textarea className={area} defaultValue={plan.errors.map((e) => [e.problem, e.cause, e.fix].join(' | ')).join('\n')} onBlur={(e) => put({ errors: lines(e.target.value).filter((x) => x.trim()).slice(0, 20).map((x) => { const [a = '', b = '', c = ''] = x.split('|').map((y) => y.trim()); return { problem: a.slice(0, 200), cause: b.slice(0, 200), fix: c.slice(0, 300) } }) })} /></Field>
                {(['basic', 'harder', 'extra'] as const).map((k) => <Field key={k} label={{ basic: L('Challenge: basic', 'التحدي الأساسي'), harder: L('Harder', 'أصعب'), extra: L('Expert', 'خبير') }[k]}><Input maxLength={500} value={plan.challenges[k]} onChange={(e) => put({ challenges: { ...plan.challenges, [k]: e.target.value } })} /></Field>)}
                <Field label={L('Homework', 'الواجب')}><textarea className={area} maxLength={1000} value={plan.homework} onChange={(e) => put({ homework: e.target.value })} /></Field>
                <Field label={L('To the parent (in the session report)', 'رسالة لولي الأمر (في تقرير الحصة)')}><textarea className={area} maxLength={1000} value={plan.parentMessage} onChange={(e) => put({ parentMessage: e.target.value })} /></Field>
              </fieldset>
            </details>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={save.isPending || !dirty} onClick={() => save.mutate(plan)}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save the plan', 'احفظ الخطة')}</Button>
                {saved && <Button type="button" size="sm" variant="ghost" className="text-rose-600" disabled={save.isPending} onClick={async () => { if (await ask(L('Remove the whole plan of this session?', 'تشيل خطة الحصة كلها؟'))) { save.mutate(null); setPlan(null) } }}>{L('Remove the plan', 'شيل الخطة')}</Button>}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
const blank = (): PlanPart => ({ id: newPartId(), type: 'LEARN', title: '', minutes: 10, need: 'MUST', teacher: '', student: '', script: '', mistakes: '', blockIds: [], safety: false, markKeys: [], points: [], code: '', codeLang: '', steps: '' })
