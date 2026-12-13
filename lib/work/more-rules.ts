/**
 * Tasks development batch 3-b (owner 3/12) — pure rules.
 *  S151  templates edited on the screen: a saved template (or a change to a built-in one) on top of the built-in list
 *  S162  projects the system suggests: a new branch, a new track, a new staff member, the month end
 *  S164  open / close the branch lists (a daily task with steps, from the settings)
 *  S169  points for tasks done on time + «employee of the month»
 * Tests: tests/work-more.test.ts.
 */
import { TEMPLATES, type ProjectTemplate, type TemplateRole } from './rules'

const ROLES: TemplateRole[] = ['OWNER', 'SECRETARY', 'BRANCH_MANAGER', 'ACCOUNTANT', 'MARKETING', 'TEACHER', 'ADMIN']
const PRI = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const

/** S151: a template as typed on the screen → a clean one (or the problems). */
export function cleanTemplate(raw: unknown): { ok: true; value: ProjectTemplate } | { ok: false; problems: string[] } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const problems: string[] = []
  const key = typeof r.key === 'string' && /^[A-Z0-9_]{3,30}$/.test(r.key) ? r.key : ''
  if (!key) problems.push('KEY')
  const ar = typeof r.ar === 'string' ? r.ar.trim().slice(0, 120) : ''
  if (ar.length < 2) problems.push('NAME')
  const days = Math.round(Number(r.days))
  if (!Number.isFinite(days) || days < 1 || days > 365) problems.push('DAYS')
  const tasks = (Array.isArray(r.tasks) ? r.tasks : []).slice(0, 40).flatMap((x) => {
    const t = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const tar = typeof t.ar === 'string' ? t.ar.trim().slice(0, 200) : ''
    if (!tar) return []
    const day = Math.max(0, Math.min(Number.isFinite(days) ? days : 365, Math.round(Number(t.day) || 0)))
    const role = ROLES.includes(t.role as TemplateRole) ? (t.role as TemplateRole) : 'OWNER'
    const priority = PRI.includes(t.priority as (typeof PRI)[number]) ? (t.priority as (typeof PRI)[number]) : 'NORMAL'
    return [{ ar: tar, en: typeof t.en === 'string' && t.en.trim() ? t.en.trim().slice(0, 200) : tar, day, role, priority }]
  })
  if (!tasks.length) problems.push('TASKS')
  if (problems.length) return { ok: false, problems }
  return { ok: true, value: { key, icon: typeof r.icon === 'string' && r.icon ? r.icon.slice(0, 4) : '📁', ar, en: typeof r.en === 'string' && r.en.trim() ? r.en.trim().slice(0, 120) : ar, days, tasks: tasks.sort((a, b) => a.day - b.day) } }
}

/** S151: the templates people see — the built-in ones (changed if a saved one has the same key, hidden if switched off) + new ones. */
export function mergeTemplates(saved: { key: string; data: unknown; active: boolean }[], builtIn: ProjectTemplate[] = TEMPLATES): (ProjectTemplate & { builtIn: boolean; active: boolean; changed: boolean })[] {
  const byKey = new Map(saved.map((s) => [s.key, s]))
  const out = builtIn.map((t) => {
    const s = byKey.get(t.key)
    const c = s ? cleanTemplate({ ...(s.data as object), key: t.key }) : null
    return { ...(c?.ok ? c.value : t), builtIn: true, active: s ? s.active : true, changed: !!(c?.ok) }
  })
  for (const s of saved) {
    if (builtIn.some((t) => t.key === s.key)) continue
    const c = cleanTemplate({ ...(s.data as object), key: s.key })
    if (c.ok) out.push({ ...c.value, builtIn: false, active: s.active, changed: false })
  }
  return out
}

/** S162: projects the system suggests (each once): a new branch / track / staff member in the last 14 days, the month end from day 25. */
export interface Suggestion { key: string; template: string; title: string; ref: string }
export function projectSuggestions(input: {
  today: string
  campuses: { id: string; name: string; createdAt: Date; kind?: string }[]
  tracks: { id: string; name: string; createdAt: Date }[]
  staff: { id: string; name: string; createdAt: Date }[]
  existingRefs: Set<string>
}): Suggestion[] {
  const since = Date.parse(`${input.today}T00:00:00Z`) - 14 * 86_400_000
  const out: Suggestion[] = []
  const add = (s: Suggestion) => { if (!input.existingRefs.has(s.key)) out.push(s) }
  for (const c of input.campuses) if (c.createdAt.getTime() >= since) add(c.kind === 'PARTNER'
    ? { key: `NEW_BRANCH:${c.id}`, template: 'SCHOOL_PARTNER', title: `بداية الشغل في ${c.name}`, ref: c.id } // a partner's place is not a branch of ours
    : { key: `NEW_BRANCH:${c.id}`, template: 'NEW_BRANCH', title: `فتح ${/^فرع\s/.test(c.name) ? '' : 'فرع '}${c.name}`, ref: c.id })
  for (const t of input.tracks) if (t.createdAt.getTime() >= since) add({ key: `NEW_TRACK:${t.id}`, template: 'NEW_TRACK', title: `إطلاق مسار ${t.name}`, ref: t.id })
  for (const p of input.staff) if (p.createdAt.getTime() >= since) add({ key: `STAFF_ONBOARDING:${p.id}`, template: 'STAFF_ONBOARDING', title: `موظف جديد: ${p.name}`, ref: p.id })
  if (Number(input.today.slice(8, 10)) >= 25) add({ key: `MONTH_END:${input.today.slice(0, 7)}`, template: 'MONTH_END', title: `آخر شهر ${input.today.slice(0, 7)}`, ref: input.today.slice(0, 7) })
  return out
}

/** S164: the open / close lists (the owner changes the steps). */
export const DEFAULT_SHIFT_LISTS: Record<'OPEN_BRANCH' | 'CLOSE_BRANCH', string[]> = {
  OPEN_BRANCH: ['افتح الباب والنور والتكييف', 'شغّل الأجهزة والنت', 'جهّز الكيتات لحصص النهارده', 'افتح الخزنة واجرد', 'راجع حصص النهارده والمدربين'],
  CLOSE_BRANCH: ['رجّع الكيتات مكانها وعدّها', 'اقفل الأجهزة والتكييف', 'اجرد الخزنة وسلّم الفلوس', 'نضّف الفصول', 'اقفل الباب وصوّر الخزنة'],
}
export function cleanShiftList(raw: unknown, fallback: string[]): string[] {
  const list = (Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 25)
  return list.length ? list : fallback
}

/** Hunt 8/12: a manual task a person gave themselves earns nothing (no making «urgent» tasks for yourself to win the month). */
export const selfGiven = (t: { autoKind: string | null; assigneeId?: string; createdById?: string | null }) => !t.autoKind && !!t.assigneeId && t.createdById === t.assigneeId

/** S169: points — a task done on time 1, urgent / high on time +1, an automatic task on time +1; late or not done 0. */
export function taskPoints(t: { onTime: boolean | null; priority: string; autoKind: string | null; assigneeId?: string; createdById?: string | null }): number {
  if (!t.onTime) return 0
  if (selfGiven(t)) return 0
  return 1 + (t.priority === 'URGENT' || t.priority === 'HIGH' ? 1 : 0) + (t.autoKind ? 1 : 0)
}
export function leaderboard(rows: { assigneeId: string; points: number }[], limit = 10) {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.assigneeId, (m.get(r.assigneeId) ?? 0) + r.points)
  return [...m.entries()].map(([id, points]) => ({ id, points })).filter((x) => x.points > 0).sort((a, b) => b.points - a.points).slice(0, limit)
}
