'use client'

/**
 * S1131 (owner 18/12: «كل فصل او كل الفصول تاخد برنامج معين للمدرسة»): the plan of a school programme — which level each
 * school year takes («كل الفصول» = every class) — and «apply to every class» (classes that began keep their level).
 */
import { useState } from 'react'
import { ListChecks, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { L } from '@/lib/i18n/client'

export interface PlanRow { grade: string; levelId: string }
type Act = (body: Record<string, unknown>, opts?: { onSuccess?: (r: unknown) => void }) => void

export const gradeLabel = (g: string) => (g === 'ALL' ? L('Every class', 'كل الفصول') : g)

export function ProgrammePlan({ prog, levels, act, busy, canEdit, groups }: {
  prog: { id: string; name: string; shape: string; plan?: PlanRow[] }
  levels: { id: string; name: string }[]
  act: Act
  busy: boolean
  canEdit: boolean
  groups: { id: string; name: string }[]
}) {
  const plan = prog.plan ?? []
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<PlanRow[]>(plan.length ? plan : [{ grade: 'ALL', levelId: '' }])
  const [result, setResult] = useState<string | null>(null)
  const [pick, setPick] = useState<string[] | null>(null) // S1131: apply to chosen classes only
  const name = (id: string) => levels.find((l) => l.id === id)?.name ?? '?'
  const box = 'h-8 rounded-md border border-slate-300 bg-white px-2 text-xs'

  return (
    <div className="w-full rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-2 py-1.5 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-2">
        <ListChecks className="h-3.5 w-3.5 text-indigo-600" />
        <span className="font-semibold">{L('Plan', 'الخطة')}:</span>
        {plan.length
          // ZG01 test (18/12): one chip per row, so Arabic grade + English level names never mix up their order; the arrow follows the language
          ? <span className="flex flex-wrap gap-1">{plan.map((r) => <span key={r.grade} className="rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200"><bdi>{gradeLabel(r.grade)}</bdi> {L('→', '←')} <bdi>{name(r.levelId)}</bdi></span>)}</span>
          : <span className="text-slate-400">{L('free — every class chooses its level', 'حرّة — كل فصل يختار مستواه')}</span>}
        {canEdit && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { setRows(plan.length ? plan : [{ grade: 'ALL', levelId: '' }]); setOpen(!open) }}>{open ? L('Close', 'اقفل') : L('Edit the plan', 'عدّل الخطة')}</Button>}
        {canEdit && plan.length > 0 && groups.length > 0 && (
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setPick(pick ? null : [])}>{pick ? L('Cancel the choice', 'الغي الاختيار') : L('Choose classes', 'اختار فصول')}</Button>
        )}
        {canEdit && plan.length > 0 && groups.length > 0 && (
          <Button size="sm" className="h-7 px-2 text-xs" disabled={busy || (!!pick && !pick.length)} onClick={() => act({ action: 'programme.apply', programmeId: prog.id, ...(pick && { groupIds: pick }) }, {
            onSuccess: (r) => {
              const v = (r ?? {}) as { set?: number; same?: number; started?: number; noRow?: number; refused?: number }
              setPick(null)
              setResult(L(`${v.set ?? 0} class(es) changed · ${v.same ?? 0} already right · ${v.started ?? 0} began (kept) · ${v.noRow ?? 0} without a school year · ${v.refused ?? 0} refused`,
                `${v.set ?? 0} اتغيّر · ${v.same ?? 0} مظبوط أصلاً · ${v.started ?? 0} بدأ (فضل زي ما هو) · ${v.noRow ?? 0} من غير صف · ${v.refused ?? 0} مارضيش`))
            },
          })}>{pick ? L(`Apply to ${pick.length} chosen class(es)`, `طبّق على ${pick.length} فصل مختار`) : L('Apply to every class', 'طبّق على كل الفصول')}</Button>
        )}
      </div>
      {pick && (
        <div className="mt-1 flex flex-wrap gap-2">
          {groups.map((g) => (
            <label key={g.id} className="flex items-center gap-1 rounded bg-white px-2 py-1">
              <input type="checkbox" checked={pick.includes(g.id)} onChange={(e) => setPick(e.target.checked ? [...pick, g.id] : pick.filter((x) => x !== g.id))} />{g.name}
            </label>
          ))}
        </div>
      )}
      {result && <p className="mt-1 rounded bg-emerald-50 px-2 py-1 text-emerald-800">{result}</p>}
      {open && canEdit && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[11px] text-slate-500">{L('Write each school year as the school says it (KG1, Grade 3…) and its level. «Every class» covers the years not written. A class that began keeps its level until its next cycle.', 'اكتب كل صف زي ما المدرسة بتقوله (KG1، تالتة ابتدائي…) والمستوى بتاعه. «كل الفصول» بتغطّي الصفوف اللي مش مكتوبة. الفصل اللي بدأ بيفضل على مستواه لحد الدورة الجاية.')}</p>
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5">
              {r.grade === 'ALL'
                ? <span className="w-36 rounded-md bg-white px-2 py-1.5 font-semibold">{L('Every class', 'كل الفصول')}</span>
                : <Input className="h-8 w-36 text-xs" value={r.grade} maxLength={40} placeholder={L('School year', 'الصف')} aria-label={L('School year', 'الصف')} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, grade: e.target.value } : x))} />}
              <select className={`${box} min-w-48 flex-1`} value={r.levelId} aria-label={L('Level', 'المستوى')} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, levelId: e.target.value } : x))}>
                <option value="">{L('— choose the level —', '— اختار المستوى —')}</option>
                {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button type="button" className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-red-600" aria-label={L('Remove', 'شيل')} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setRows([...rows, { grade: '', levelId: '' }])}><Plus className="me-1 h-3 w-3" />{L('A school year', 'صف')}</Button>
            {!rows.some((r) => r.grade === 'ALL') && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setRows([...rows, { grade: 'ALL', levelId: '' }])}><Plus className="me-1 h-3 w-3" />{L('Every class', 'كل الفصول')}</Button>}
            <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act({ action: 'programme.save', id: prog.id, name: prog.name, shape: prog.shape, plan: rows }, { onSuccess: () => setOpen(false) })}>{L('Save the plan', 'احفظ الخطة')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
