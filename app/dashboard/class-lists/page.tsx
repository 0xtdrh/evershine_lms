'use client'

/**
 * Schools pack part B (owner 16/12): «ارفع كشف المدرسة» — a school / nursery list in any shape (Excel one sheet or a sheet
 * per class, several files, Word, CSV, pasted names) → check → its children in their classes. Opened from the partner page
 * (?campusId=) or with a place picker. API: /api/class-lists.
 */
import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ClipboardList, FileUp, Loader2, Users } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { PROBLEM_TEXT } from '@/lib/class-lists/rules'
import { guessGrade, levelFor, type PlanRow } from '@/lib/partners/programme-plan'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InvitesPanel } from '@/components/class-lists/InvitesPanel'

interface Candidate { studentId: string; name: string; reg: string; place: string; samePlace: boolean; byPhone: boolean; inGroupIds: string[] }
interface Row { line: number; source: string; name: string; className: string | null; phone: string | null; birthDate: string | null; gender: 'MALE' | 'FEMALE' | null; parentName: string | null; problems: string[]; candidates: Candidate[] }
interface Preview {
  place: string; rows: Row[]; problems: number; repeats: unknown[]
  groups: { id: string; name: string; programmeId: string | null; students: number }[]
  classes: { name: string; count: number; suggestedGroupId: string | null }[]
  levels: { id: string; name: string }[]
  programmes: { id: string; name: string; payer: string; plan?: PlanRow[] }[]
}
interface Result { line: number; name: string; ok: boolean; status?: string; message?: string }
type Choice = { action: 'NEW' | 'LINK' | 'SKIP'; studentId?: string }
type ClassPlan = { groupId: string; levelId: string; programmeId: string; grade: string }
// S1131: a programme with a plan gives the level by the class's school year
const planOf = (pv: Preview | null, programmeId: string) => pv?.programmes.find((x) => x.id === programmeId)?.plan ?? []
const planLevel = (pv: Preview | null, p: ClassPlan) => (p.programmeId ? levelFor(planOf(pv, p.programmeId), p.grade || null) : null)

const sel = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm'

function ClassListsInner() {
  useI18n()
  const params = useSearchParams()
  const [campusId, setCampusId] = useState(params.get('campusId') ?? '')
  const { data: places = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ['campuses'], queryFn: () => fetchApi('/api/campuses') })
  const { data: groups = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ['place-groups', campusId], enabled: !!campusId,
    queryFn: async () => ((await fetchApi<{ id: string; className: string; sectionName: string | null }[]>(`/api/groups?campusId=${campusId}`)) ?? []).map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName ?? ''}`.trim() })),
  })
  const [files, setFiles] = useState<File[]>([])
  const [text, setText] = useState('')
  const [chosenClass, setChosenClass] = useState('')
  const [busy, setBusy] = useState(false)
  const [pv, setPv] = useState<Preview | null>(null)
  const [plans, setPlans] = useState<Record<string, ClassPlan>>({})
  const [choice, setChoice] = useState<Record<number, Choice>>({})
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [results, setResults] = useState<Result[] | null>(null)

  const check = async () => {
    if (!campusId) return notify.error(L('Choose the place first', 'اختار المكان الأول'))
    setBusy(true); setResults(null)
    try {
      const fd = new FormData()
      fd.append('campusId', campusId)
      if (chosenClass.trim()) fd.append('chosenClass', chosenClass.trim())
      if (text.trim()) fd.append('text', text)
      for (const f of files) fd.append('file', f)
      const res = await fetch('/api/class-lists', { method: 'POST', body: fd })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.success) throw new Error(json?.error?.message ?? L('Could not read the list', 'الكشف ماتقراش'))
      const p = json.data as Preview
      setPv(p)
      setPlans(Object.fromEntries(p.classes.map((c) => { const pid = p.programmes[0]?.id ?? ''; return [c.name, { groupId: c.suggestedGroupId ?? '', levelId: '', programmeId: pid, grade: guessGrade(p.programmes[0]?.plan ?? [], c.name) ?? '' }] })))
      // a child that may already be ours: suggest linking when the match is at this place or by the parent's mobile
      setChoice(Object.fromEntries(p.rows.map((r) => [r.line * 1000 + p.rows.indexOf(r), r.problems.some((x) => x !== 'NO_CLASS') ? { action: 'SKIP' } : r.candidates.length === 1 ? { action: 'LINK', studentId: r.candidates[0].studentId } : { action: 'NEW' }])))
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }

  const key = (r: Row) => r.line * 1000 + (pv?.rows.indexOf(r) ?? 0)
  const counts = useMemo(() => {
    if (!pv) return { add: 0, link: 0, skip: 0 }
    let add = 0, link = 0, skip = 0
    pv.rows.forEach((r) => { const c = choice[key(r)]; if (!c || c.action === 'SKIP' || !r.className) skip++; else if (c.action === 'LINK') link++; else add++ })
    return { add, link, skip }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pv, choice])

  const save = async () => {
    if (!pv) return
    const missing = pv.classes.filter((c) => !plans[c.name]?.groupId && !plans[c.name]?.levelId && !planLevel(pv, plans[c.name]))
    if (missing.length) return notify.error(L(`Choose a group (or a level for a new group) for: ${missing.map((c) => c.name).join(', ')}`, `اختار جروب (أو مستوى لجروب جديد) لـ: ${missing.map((c) => c.name).join('، ')}`))
    setBusy(true)
    try {
      // 1) a group for each class that has none
      const classGroups: Record<string, string> = {}
      for (const c of pv.classes) {
        const plan = plans[c.name]
        if (plan.groupId) { classGroups[c.name] = plan.groupId; continue }
        const g = await fetchApi<{ id: string }>('/api/class-lists', { method: 'POST', body: JSON.stringify({ step: 'group', campusId, className: c.name, levelId: planLevel(pv, plan) ?? plan.levelId, programmeId: plan.programmeId || null, ...(plan.grade && { grade: plan.grade }) }) })
        classGroups[c.name] = g.id
      }
      // 2) the children, 25 at a time
      const rows = pv.rows.filter((r) => r.className).map((r) => ({ line: r.line, name: r.name, className: r.className!, phone: r.phone, birthDate: r.birthDate, gender: r.gender, parentName: r.parentName, ...(choice[key(r)] ?? { action: 'NEW' as const }) }))
      const out: Result[] = []
      setProgress({ done: 0, total: rows.length })
      for (let i = 0; i < rows.length; i += 25) {
        const r = await fetchApi<{ results: Result[] }>('/api/class-lists', { method: 'POST', body: JSON.stringify({ step: 'commit', campusId, classGroups, rows: rows.slice(i, i + 25) }) })
        out.push(...r.results)
        setProgress({ done: Math.min(rows.length, i + 25), total: rows.length })
      }
      setResults(out)
      const bad = out.filter((x) => !x.ok).length
      if (bad) notify.error(L(`${bad} row(s) were not saved — see the list`, `${bad} سطر ماتحفظوش — شوف القايمة`))
      else notify.success(L('The list is saved', 'الكشف اتحفظ'))
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false); setProgress(null) }
  }

  return (
    <PageFrame width="max-w-5xl">
      <PageHeader icon={ClipboardList} title={L('Upload a school list', 'ارفع كشف المدرسة')} help={L('Excel (one sheet or a sheet per class), several files, Word, PDF, CSV or names pasted from anywhere. Only the name and the class are needed.', 'إكسل (ورقة واحدة أو ورقة لكل فصل)، أو كذا ملف، أو Word، أو PDF، أو CSV، أو أسامي منسوخة من أي مكان. الاسم والفصل بس هما المطلوبين.')} />

      {!results && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <label className="block space-y-1 text-sm"><span className="font-medium">{L('The school / nursery place', 'مكان المدرسة / الحضانة')}</span>
            <select className={`${sel} w-full max-w-md`} value={campusId} onChange={(e) => { setCampusId(e.target.value); setPv(null) }}>
              <option value="">{L('— choose —', '— اختار —')}</option>
              {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 p-3 text-center text-sm text-slate-600 hover:bg-slate-50">
              <FileUp className="h-6 w-6 text-indigo-600" />
              <span>{files.length ? files.map((f) => f.name).join('، ') : L('Choose files (Excel, Word, PDF, CSV) — several at once is fine', 'اختار الملفات (إكسل، Word، PDF، CSV) — ممكن كذا ملف مرة واحدة')}</span>
              <input type="file" multiple accept=".xlsx,.docx,.pdf,.csv,.txt" className="hidden" onChange={(e) => { setFiles([...(e.target.files ?? [])]); setPv(null) }} />
            </label>
            <textarea className="min-h-28 w-full rounded-lg border border-slate-300 p-2 text-sm" placeholder={L('…or paste the names here (one child per line, a mobile after it is fine)', '…أو الصق الأسامي هنا (طفل في كل سطر، وممكن الموبايل جنبه)')} value={text} onChange={(e) => { setText(e.target.value); setPv(null) }} />
          </div>
          <label className="block max-w-md space-y-1 text-sm"><span>{L('The class, when the list is for ONE class and does not say it', 'الفصل، لو الكشف لفصل واحد ومش مكتوب فيه')}</span>
            <Input value={chosenClass} onChange={(e) => setChosenClass(e.target.value)} placeholder={L('e.g. KG2-A', 'مثلاً KG2-A')} /></label>
          <Button disabled={busy || !campusId || (!files.length && !text.trim())} onClick={check}>{busy && !pv ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : null}{L('Read the list', 'اقرا الكشف')}</Button>
        </section>
      )}

      {pv && !results && (
        <>
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold">{L('Classes found', 'الفصول اللي في الكشف')} · {pv.place}</h2>
            {pv.classes.length === 0 && <p className="text-sm text-rose-700">{L('No class found — write the class above and read again.', 'مفيش فصل — اكتب الفصل فوق واقرا تاني.')}</p>}
            {pv.classes.map((c) => {
              const plan = plans[c.name] ?? { groupId: '', levelId: '', programmeId: '', grade: '' }
              const set = (x: Partial<ClassPlan>) => setPlans({ ...plans, [c.name]: { ...plan, ...x } })
              return (
                <div key={c.name} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
                  <b className="min-w-24">{c.name}</b><span className="text-slate-500">{L(`${c.count} child(ren)`, `${c.count} طفل`)}</span>
                  <select className={sel} value={plan.groupId} onChange={(e) => set({ groupId: e.target.value })}>
                    <option value="">{L('+ a new group for this class', '+ جروب جديد للفصل ده')}</option>
                    {pv.groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.students})</option>)}
                  </select>
                  {!plan.groupId && (() => {
                    const pl = planOf(pv, plan.programmeId)
                    const auto = planLevel(pv, plan)
                    const grades = pl.filter((r) => r.grade !== 'ALL').map((r) => r.grade)
                    return (<>
                      {pv.programmes.length > 0 && <select className={sel} value={plan.programmeId} onChange={(e) => set({ programmeId: e.target.value, grade: guessGrade(planOf(pv, e.target.value), c.name) ?? '' })}>
                        <option value="">{L('— no programme —', '— من غير برنامج —')}</option>
                        {pv.programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>}
                      {/* S1131: the class's school year in the programme → its level by itself */}
                      {grades.length > 0 && <select className={sel} aria-label={L('School year', 'الصف')} value={plan.grade} onChange={(e) => set({ grade: e.target.value })}>
                        <option value="">{pl.some((r) => r.grade === 'ALL') ? L('Every class', 'كل الفصول') : L('— school year —', '— الصف —')}</option>
                        {grades.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>}
                      {auto
                        ? <span className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{L('Level from the programme', 'المستوى من البرنامج')}: {pv.levels.find((l) => l.id === auto)?.name ?? '—'}</span>
                        : <select className={sel} value={plan.levelId} onChange={(e) => set({ levelId: e.target.value })}>
                          <option value="">{L('— level —', '— المستوى —')}</option>
                          {pv.levels.filter((l) => !pl.length || pl.some((r) => r.levelId === l.id)).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                        </select>}
                    </>)
                  })()}
                </div>
              )
            })}
          </section>

          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold"><Users className="me-1 inline h-4 w-4" />{L('The children', 'الأطفال')}</h2>
              <span className="text-xs text-slate-600">{L(`New ${counts.add} · already ours ${counts.link} · left out ${counts.skip}`, `جداد ${counts.add} · عندنا أصلاً ${counts.link} · متساب ${counts.skip}`)}</span>
            </div>
            <div className="max-h-[60vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-xs text-slate-500"><tr><th className="p-1 text-start">#</th><th className="p-1 text-start">{L('Name', 'الاسم')}</th><th className="p-1 text-start">{L('Class', 'الفصل')}</th><th className="p-1 text-start">{L('Mobile', 'الموبايل')}</th><th className="p-1 text-start">{L('What to do', 'هنعمل إيه')}</th></tr></thead>
                <tbody>{pv.rows.map((r) => {
                  const k = key(r), c = choice[k] ?? { action: 'NEW' }
                  return (
                    <tr key={k} className={`border-t ${r.problems.length ? 'bg-amber-50' : ''}`}>
                      <td className="p-1 text-xs text-slate-400">{r.line}</td>
                      <td className="p-1">{r.name || '—'}{r.problems.length > 0 && <div className="text-xs text-amber-800">{r.problems.map((x) => L(PROBLEM_TEXT[x]?.en ?? x, PROBLEM_TEXT[x]?.ar ?? x)).join(' · ')}</div>}</td>
                      <td className="p-1">{r.className ?? '—'}</td>
                      <td className="p-1 text-xs" dir="ltr">{r.phone ?? ''}</td>
                      <td className="p-1">
                        <select className={`${sel} h-8 text-xs`} value={c.action === 'LINK' ? `L:${c.studentId}` : c.action} onChange={(e) => {
                          const v = e.target.value
                          setChoice({ ...choice, [k]: v.startsWith('L:') ? { action: 'LINK', studentId: v.slice(2) } : { action: v as 'NEW' | 'SKIP' } })
                        }}>
                          <option value="NEW">{L('New child', 'طفل جديد')}</option>
                          {r.candidates.map((x) => <option key={x.studentId} value={`L:${x.studentId}`}>{L(`Already ours: ${x.name} (${x.reg}, ${x.place})`, `عندنا أصلاً: ${x.name} (${x.reg}، ${x.place})`)}{x.byPhone ? ' 📱' : ''}</option>)}
                          <option value="SKIP">{L('Leave out', 'سيبه')}</option>
                        </select>
                      </td>
                    </tr>
                  )
                })}</tbody>
              </table>
            </div>
            {progress && <p className="text-sm text-indigo-700"><Loader2 className="me-1 inline h-4 w-4 animate-spin" />{L(`Saving ${progress.done} of ${progress.total}…`, `بيتحفظ ${progress.done} من ${progress.total}…`)}</p>}
            <div className="flex gap-2">
              <Button disabled={busy || counts.add + counts.link === 0} onClick={save}>{busy ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : null}{L(`Save ${counts.add + counts.link} child(ren)`, `احفظ ${counts.add + counts.link} ${counts.add + counts.link >= 3 && counts.add + counts.link <= 10 ? 'أطفال' : 'طفل'}`)}</Button>
              <Button variant="outline" disabled={busy} onClick={() => setPv(null)}>{L('Back', 'رجوع')}</Button>
            </div>
          </section>
        </>
      )}

      {results && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold"><CheckCircle2 className="me-1 inline h-5 w-5 text-emerald-600" />{L('Done', 'خلص')}</h2>
          <p className="text-sm">{L(
            `Added ${results.filter((r) => r.status === 'ADDED').length} · already in the class ${results.filter((r) => r.status === 'ALREADY').length} · waiting ${results.filter((r) => r.status === 'WAITING').length} · left out ${results.filter((r) => r.status === 'SKIPPED').length} · not saved ${results.filter((r) => !r.ok).length}`,
            `اتضاف ${results.filter((r) => r.status === 'ADDED').length} · كان في الفصل ${results.filter((r) => r.status === 'ALREADY').length} · في الانتظار ${results.filter((r) => r.status === 'WAITING').length} · متساب ${results.filter((r) => r.status === 'SKIPPED').length} · ماتحفظش ${results.filter((r) => !r.ok).length}`)}</p>
          {results.filter((r) => !r.ok).map((r) => <p key={`${r.line}-${r.name}`} className="text-sm text-rose-700">{r.line}: {r.name} — {r.message}</p>)}
          <Button variant="outline" onClick={() => { setResults(null); setPv(null); setFiles([]); setText('') }}>{L('Upload another list', 'ارفع كشف تاني')}</Button>
        </section>
      )}
      {/* piece 2: the family codes of this place (activation, approvals, papers for the bags) */}
      {campusId && !pv && <InvitesPanel campusId={campusId} groups={groups} />}
    </PageFrame>
  )
}

export default function ClassListsPage() {
  return <Suspense fallback={null}><ClassListsInner /></Suspense>
}
