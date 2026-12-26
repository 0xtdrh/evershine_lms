'use client'

/**
 * 6-6: build one test — questions (text, picture, answers; points per result for a track test, the right answer + level for a
 * placement test), results (title, text, emoji, picture, course to book), settings, publish / close, share link, who took it.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { use, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import type { TestOutcome, TestQuestion, TestSettings } from '@/lib/tests/rules'

type T = { id: string; kind: 'TRACK' | 'LEVEL'; slug: string; titleEn: string; titleAr: string; introEn: string | null; introAr: string | null; status: string; questions: TestQuestion[]; outcomes: TestOutcome[]; settings: TestSettings; problems: { en: string; ar: string }[] }
type Results = { started: number; finished: number; byOutcome: { key: string; titleEn: string; titleAr: string; count: number }[]; rows: { id: string; name: string | null; childName: string | null; phone: string | null; age: number | null; outcomeKey: string | null; finishedAt: string | null; createdAt: string; shareToken: string | null }[] }
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const area = 'min-h-16 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm'
const nid = (p: string) => `${p}${Math.random().toString(36).slice(2, 7)}`

export default function TestBuilder({ params }: { params: Promise<{ id: string }> }) {
  useI18n()
  const { id } = use(params)
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading } = useQuery({ queryKey: ['test', id], queryFn: () => fetchApi<T>(`/api/tests/${id}`), enabled: ready && can('tests', 'read') })
  const [t, setT] = useState<T | null>(null)
  useEffect(() => { if (data) setT(data) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi<T>(`/api/tests/${id}`, { method: 'PATCH', body: JSON.stringify({ titleEn: t!.titleEn, titleAr: t!.titleAr, introEn: t!.introEn, introAr: t!.introAr, slug: t!.slug, questions: t!.questions, outcomes: t!.outcomes, settings: t!.settings }) }),
    onSuccess: (x) => { qc.setQueryData(['test', id], x); setT(x); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const status = useMutation({
    mutationFn: async (s: string) => {
      try { return await fetchApi(`/api/tests/${id}/status`, { method: 'POST', body: JSON.stringify({ status: s }) }) } catch (e) {
        // S934: another published track test for the same ages → say it will be replaced in registration, publish only on «yes»
        if ((e as { code?: string }).code !== 'OTHER_MAIN') throw e
        // FB16 (22/12): «no» is a choice, not an error — nothing changes and no red message repeats the question
        if (!(await ask((e as Error).message, { title: L('Publish this track test?', 'تنشر اختبار المسار ده؟') }))) return 'KEPT' as const
        return fetchApi(`/api/tests/${id}/status`, { method: 'POST', body: JSON.stringify({ status: s, replace: true }) })
      }
    },
    onSuccess: (r) => { if (r === 'KEPT') return; qc.invalidateQueries({ queryKey: ['test', id] }); qc.invalidateQueries({ queryKey: ['tests'] }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('tests', 'read')) return <AccessDenied title={L('Tests', 'الاختبارات')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  if (isLoading || !t) return <div className="p-4"><PageSkeleton variant="list" rows={4} /></div>
  const edit = can('tests', 'update')
  const link = typeof window !== 'undefined' ? `${window.location.origin}/t/${t.slug}` : `/t/${t.slug}`
  const setQ = (i: number, q: Partial<TestQuestion>) => setT({ ...t, questions: t.questions.map((x, j) => (j === i ? { ...x, ...q } : x)) })
  const setO = (i: number, o: Partial<TestOutcome>) => setT({ ...t, outcomes: t.outcomes.map((x, j) => (j === i ? { ...x, ...o } : x)) })

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-slate-900">{t.kind === 'TRACK' ? '🧭' : '🎯'} {L(t.titleEn || t.titleAr, t.titleAr || t.titleEn)}</h1>
          <p className="text-sm text-slate-500">{t.kind === 'TRACK' ? L('Track test', 'اختبار اختيار مسار') : L('Placement test', 'اختبار تحديد مستوى')} · {t.status === 'PUBLISHED' ? L('Published', 'منشور') : t.status === 'CLOSED' ? L('Closed', 'مقفول') : L('Draft', 'مسودة')}</p>
        </div>
        {can('tests', 'approve') && (t.status === 'PUBLISHED'
          ? <button disabled={status.isPending} type="button" onClick={() => status.mutate('CLOSED')} className="min-h-11 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700">{L('Close', 'اقفله')}</button>
          : <button type="button" disabled={status.isPending} onClick={() => status.mutate('PUBLISHED')} className="min-h-11 rounded-xl bg-emerald-600 px-4 font-semibold text-white">{L('Publish', 'انشره')}</button>)}
      </div>
      {t.problems.length > 0 && <ul className="space-y-1 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{t.problems.map((p, i) => <li key={i}>⚠️ {L(p.en, p.ar)}</li>)}</ul>}
      {t.status === 'PUBLISHED' && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <span className="min-w-0 flex-1 truncate font-mono text-emerald-900" dir="ltr">{link}</span>
          <button type="button" onClick={() => navigator.clipboard?.writeText(link).then(() => notify.success(L('Copied', 'اتنسخ')))} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-white px-3 font-semibold text-emerald-800"><Copy className="h-4 w-4" />{L('Copy', 'انسخ')}</button>
        </div>
      )}
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max min-w-full gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
          {[['', L('Questions', 'الأسئلة')], ['results', L('Results', 'النتايج')], ['settings', L('Settings', 'الإعدادات')], ['answers', L('Who took it', 'مين عمله')]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 ${(tab ?? '') === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>
          ))}
        </div>
      </div>

      {!tab && (
        <div className="space-y-3">
          {t.questions.map((q, i) => (
            <section key={q.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">{i + 1}</span>
                {t.kind === 'LEVEL' && <label className="flex items-center gap-1 text-xs text-slate-600">{L('Level', 'المستوى')}<input type="number" min={0} max={20} disabled={!edit} className="h-9 w-16 rounded-lg border border-slate-200 px-2" value={q.level} onChange={(e) => setQ(i, { level: Number(e.target.value) })} /></label>}
                {edit && <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setT({ ...t, questions: t.questions.filter((_, j) => j !== i) })} className="ms-auto p-2 text-slate-400 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <textarea aria-label={L('Question in Arabic', 'السؤال عربي')} dir="rtl" disabled={!edit} className={area} value={q.textAr} onChange={(e) => setQ(i, { textAr: e.target.value })} />
              <textarea aria-label={L('Question in English', 'السؤال إنجليزي')} dir="ltr" disabled={!edit} placeholder={L('English', 'إنجليزي')} className={area} value={q.textEn} onChange={(e) => setQ(i, { textEn: e.target.value })} />
              <input aria-label={L('Picture link (optional)', 'لينك صورة (اختياري)')} placeholder={L('Picture link (optional)', 'لينك صورة (اختياري)')} dir="ltr" disabled={!edit} className={inp} value={q.imageUrl ?? ''} onChange={(e) => setQ(i, { imageUrl: e.target.value || null })} />
              <div className="space-y-2">
                {q.options.map((o, k) => (
                  <div key={o.id} className="space-y-1.5 rounded-xl bg-slate-50 p-2">
                    <div className="flex gap-2">
                      <input aria-label={L('Answer in Arabic', 'الإجابة عربي')} dir="rtl" disabled={!edit} className={inp} value={o.textAr} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === k ? { ...x, textAr: e.target.value } : x)) })} />
                      <input aria-label={L('Answer in English', 'الإجابة إنجليزي')} dir="ltr" disabled={!edit} placeholder={L('English', 'إنجليزي')} className={inp} value={o.textEn} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === k ? { ...x, textEn: e.target.value } : x)) })} />
                      {edit && q.options.length > 2 && <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setQ(i, { options: q.options.filter((_, m) => m !== k) })} className="p-2 text-slate-400"><Trash2 className="h-4 w-4" /></button>}
                    </div>
                    {t.kind === 'LEVEL' ? (
                      <label className="flex items-center gap-2 text-xs font-semibold text-emerald-700"><input type="radio" name={`c-${q.id}`} disabled={!edit} checked={o.correct} onChange={() => setQ(i, { options: q.options.map((x, m) => ({ ...x, correct: m === k })) })} className="h-4 w-4 accent-emerald-600" />{L('Right answer', 'الإجابة الصح')}</label>
                    ) : (
                      <div className="flex flex-wrap gap-2 text-xs">
                        {t.outcomes.map((out) => (
                          <label key={out.key} className="flex items-center gap-1 rounded-lg bg-white px-2 py-1">{out.emoji} {L(out.titleEn || out.titleAr, out.titleAr || out.titleEn)}
                            <input type="number" min={0} max={10} disabled={!edit} className="h-8 w-12 rounded border border-slate-200 px-1" value={o.points[out.key] ?? 0} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === k ? { ...x, points: { ...x.points, [out.key]: Number(e.target.value) } } : x)) })} />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {edit && q.options.length < 6 && <button type="button" onClick={() => setQ(i, { options: [...q.options, { id: nid('o'), textEn: '', textAr: '', imageUrl: null, points: {}, correct: false }] })} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-indigo-700"><Plus className="h-3.5 w-3.5" />{L('Add an answer', 'ضيف إجابة')}</button>}
              </div>
            </section>
          ))}
          {edit && <button type="button" onClick={() => setT({ ...t, questions: [...t.questions, { id: nid('q'), textEn: '', textAr: '', imageUrl: null, level: 0, options: [{ id: 'a', textEn: '', textAr: '', imageUrl: null, points: {}, correct: true }, { id: 'b', textEn: '', textAr: '', imageUrl: null, points: {}, correct: false }] }] })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-4 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{L('Add a question', 'ضيف سؤال')}</button>}
        </div>
      )}

      {tab === 'results' && (
        <div className="space-y-3">
          {t.kind === 'LEVEL' && <p className="text-sm text-slate-500">{L('In order: the first = nothing passed, then one result per level passed.', 'بالترتيب: الأولى = ماعداش أي مستوى، وبعدها نتيجة لكل مستوى عدّاه.')}</p>}
          {t.outcomes.map((o, i) => (
            <section key={i} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex gap-2">
                <input aria-label={L('Emoji', 'إيموجي')} disabled={!edit} className={`${inp} w-16 text-center text-lg`} value={o.emoji ?? ''} onChange={(e) => setO(i, { emoji: e.target.value || null })} />
                <input aria-label={L('Title in Arabic', 'العنوان عربي')} dir="rtl" disabled={!edit} className={inp} value={o.titleAr} onChange={(e) => setO(i, { titleAr: e.target.value })} />
                {edit && t.outcomes.length > 1 && <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setT({ ...t, outcomes: t.outcomes.filter((_, j) => j !== i) })} className="p-2 text-slate-400"><Trash2 className="h-4 w-4" /></button>}
              </div>
              <input aria-label={L('Title in English', 'العنوان إنجليزي')} dir="ltr" placeholder={L('English', 'إنجليزي')} disabled={!edit} className={inp} value={o.titleEn} onChange={(e) => setO(i, { titleEn: e.target.value })} />
              <textarea aria-label={L('Text in Arabic', 'الكلام عربي')} dir="rtl" disabled={!edit} className={area} value={o.textAr} onChange={(e) => setO(i, { textAr: e.target.value })} />
              <textarea aria-label={L('Text in English', 'الكلام إنجليزي')} dir="ltr" placeholder={L('English', 'إنجليزي')} disabled={!edit} className={area} value={o.textEn} onChange={(e) => setO(i, { textEn: e.target.value })} />
              <input aria-label={L('Picture link (optional)', 'لينك صورة (اختياري)')} placeholder={L('Picture link (optional)', 'لينك صورة (اختياري)')} dir="ltr" disabled={!edit} className={inp} value={o.imageUrl ?? ''} onChange={(e) => setO(i, { imageUrl: e.target.value || null })} />
              <input aria-label={L('Course page to book (website course link name)', 'صفحة الكورس للحجز (اسم لينك الكورس في الموقع)')} placeholder={L('Course to book: its website link name, e.g. robotics-kids', 'الكورس للحجز: اسم لينكه في الموقع، مثلاً robotics-kids')} dir="ltr" disabled={!edit} className={inp} value={o.courseSlug ?? ''} onChange={(e) => setO(i, { courseSlug: e.target.value || null })} />
            </section>
          ))}
          {edit && t.outcomes.length < 12 && <button type="button" onClick={() => setT({ ...t, outcomes: [...t.outcomes, { key: nid('r'), titleEn: '', titleAr: '', textEn: '', textAr: '', imageUrl: null, emoji: '⭐', courseSlug: null, levelId: null }] })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-4 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{L('Add a result', 'ضيف نتيجة')}</button>}
        </div>
      )}

      {tab === 'settings' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Title (Arabic)', 'العنوان عربي')}<input dir="rtl" disabled={!edit} className={inp} value={t.titleAr} onChange={(e) => setT({ ...t, titleAr: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Title (English)', 'العنوان إنجليزي')}<input dir="ltr" disabled={!edit} className={inp} value={t.titleEn} onChange={(e) => setT({ ...t, titleEn: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Intro (Arabic)', 'المقدمة عربي')}<textarea dir="rtl" disabled={!edit} className={area} value={t.introAr ?? ''} onChange={(e) => setT({ ...t, introAr: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Link name', 'اسم اللينك')}<input dir="ltr" disabled={!edit} className={inp} value={t.slug} onChange={(e) => setT({ ...t, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Who answers', 'مين يجاوب')}
            <select disabled={!edit} className={inp} value={t.settings.answeredBy} onChange={(e) => setT({ ...t, settings: { ...t.settings, answeredBy: e.target.value as TestSettings['answeredBy'] } })}>
              <option value="AGE">{L('By age', 'حسب السن')}</option><option value="PARENT">{L('The parent', 'ولي الأمر')}</option><option value="CHILD">{L('The child', 'الطفل')}</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([['childFromAge', L('Child answers from age', 'الطفل يجاوب من سن')], ['minAge', L('Min age', 'أقل سن')], ['maxAge', L('Max age', 'أكبر سن')], ['maxQuestions', L('Max questions', 'أقصى عدد أسئلة')]] as const).map(([k, label]) => (
              <label key={k} className="block space-y-1 text-xs font-medium text-slate-700">{label}<input type="number" disabled={!edit} className={inp} value={(t.settings[k] as number | null | undefined) ?? ''} onChange={(e) => setT({ ...t, settings: { ...t.settings, [k]: e.target.value === '' ? null : Number(e.target.value) } })} /></label>
            ))}
          </div>
          {t.kind === 'LEVEL' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([['startLevel', L('Start at level', 'يبدأ من مستوى')], ['perLevel', L('Questions per level', 'أسئلة لكل مستوى')], ['passRight', L('Right to pass', 'صح علشان يعدّي')], ['stopAfterWrong', L('Stop after wrong', 'يقف بعد غلط')]] as const).map(([k, label]) => (
                <label key={k} className="block space-y-1 text-xs font-medium text-slate-700">{label}<input type="number" min={0} disabled={!edit} className={inp} value={t.settings[k]} onChange={(e) => setT({ ...t, settings: { ...t.settings, [k]: Number(e.target.value) } })} /></label>
              ))}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" disabled={!edit} checked={t.settings.askPhone} onChange={(e) => setT({ ...t, settings: { ...t.settings, askPhone: e.target.checked } })} className="h-5 w-5 accent-indigo-600" />{L("Ask the parent's mobile (saved in customer follow-up)", 'اطلب موبايل ولي الأمر (بيتسجل في متابعة العملاء)')}</label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('The result is', 'النتيجة')}
            <select disabled={!edit} className={inp} value={t.settings.resultMode} onChange={(e) => setT({ ...t, settings: { ...t.settings, resultMode: e.target.value as TestSettings['resultMode'] } })}>
              <option value="SUGGEST">{L('A suggestion (staff confirm)', 'اقتراح (الموظف بيأكد)')}</option><option value="FINAL">{L('Final', 'نهائية')}</option>
            </select>
          </label>
        </section>
      )}

      {tab === 'answers' && <Answers id={id} outcomes={t.outcomes} />}

      {edit && tab !== 'answers' && <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="sticky bottom-20 min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white shadow-lg disabled:opacity-50 md:bottom-4">{L('Save', 'احفظ')}</button>}
      {can('tests', 'delete') && t.status !== 'PUBLISHED' && <button type="button" onClick={async () => { if (await ask(L('Delete this test?', 'تمسح الاختبار ده؟'), { yes: L('Delete', 'امسح'), danger: true })) fetchApi(`/api/tests/${id}`, { method: 'DELETE' }).then(() => { window.location.href = '/dashboard/tests' }).catch((e: Error) => notify.error(e.message)) }} className="min-h-10 text-sm font-semibold text-rose-600">{L('Delete', 'امسح')}</button>}
    </div>
  )
}

function Answers({ id, outcomes }: { id: string; outcomes: TestOutcome[] }) {
  const { data } = useQuery({ queryKey: ['test-results', id], queryFn: () => fetchApi<Results>(`/api/tests/${id}/results`) })
  if (!data) return <PageSkeleton variant="list" rows={3} title={false} />
  const title = (k: string | null) => { const o = outcomes.find((x) => x.key === k); return o ? `${o.emoji ?? ''} ${L(o.titleEn || o.titleAr, o.titleAr || o.titleEn)}` : '—' }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-center"><div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{L('Started', 'بدأوا')}</p><p className="text-lg font-bold">{data.started}</p></div><div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{L('Finished', 'خلّصوا')}</p><p className="text-lg font-bold">{data.finished}</p></div></div>
      <div className="flex flex-wrap gap-2">{data.byOutcome.map((o) => <span key={o.key} className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{title(o.key)}: {o.count}</span>)}</div>
      {data.started > data.rows.length && <p className="text-xs text-slate-500">{L(`Showing the newest ${data.rows.length} of ${data.started}`, `بيظهر أحدث ${data.rows.length} من ${data.started}`)}</p>}
      {!data.rows.length ? <p className="py-6 text-center text-sm text-slate-400">{L('Nobody yet.', 'لسه محدش.')}</p> : data.rows.map((r) => (
        <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <p className="flex justify-between gap-2"><b className="text-slate-900">{r.childName ?? '—'}{r.age != null ? ` · ${L(`${r.age} y`, `${arCount(r.age, AR_NOUN.year)}`)}` : ''}</b><span>{r.finishedAt ? title(r.outcomeKey) : <span className="text-amber-700">{L('Did not finish', 'ماخلّصش')}</span>}</span></p>
          <p className="text-xs text-slate-500">{r.name ?? ''} {r.phone ? <span dir="ltr">{r.phone}</span> : null} · {new Date(r.createdAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
        </div>
      ))}
    </div>
  )
}
