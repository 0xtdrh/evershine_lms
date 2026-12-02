/**
 * Tasks development batch 3-a (owner 3/12) — pure rules.
 *  S156  each person's tasks: done, done on time, late now, on-time %
 *  S175  «why are we late»: the kinds of task that are late most, by branch and by person (fix the cause, not the person)
 *  S168  a project's time line (week by week) and «at risk» (too many late, or far behind the time gone)
 *  S166  @mentions in a comment
 *  S155  which tasks get a reminder (due tomorrow, not reminded yet)
 * Tests: tests/work-report.test.ts.
 */

export interface ReportTask {
  assigneeId: string; status: string; dueDate: string | null; doneAt: Date | null; deadlineAt: Date | null
  autoKind: string | null; campusId: string | null; createdAt: Date
}

const cairoDay = (d: Date) => new Date(d.getTime() + 2 * 3_600_000).toISOString().slice(0, 10)

/** Done on time: before the deadline (automatic tasks) or on / before the due day. Done with no date = on time. */
export function doneOnTime(t: ReportTask): boolean | null {
  if (t.status !== 'DONE' || !t.doneAt) return null
  if (t.deadlineAt) return t.doneAt <= t.deadlineAt
  if (!t.dueDate) return true
  return cairoDay(t.doneAt) <= t.dueDate
}
export const lateNow = (t: ReportTask, now: Date, today: string) => t.status !== 'DONE' && (t.deadlineAt ? t.deadlineAt < now : !!t.dueDate && t.dueDate < today)

/** S156: per person. */
export function perPerson(tasks: ReportTask[], now: Date, today: string) {
  const m = new Map<string, { done: number; onTime: number; lateNow: number; open: number }>()
  for (const t of tasks) {
    const r = m.get(t.assigneeId) ?? { done: 0, onTime: 0, lateNow: 0, open: 0 }
    if (t.status === 'DONE') { r.done++; if (doneOnTime(t)) r.onTime++ } else { r.open++; if (lateNow(t, now, today)) r.lateNow++ }
    m.set(t.assigneeId, r)
  }
  return [...m.entries()].map(([id, r]) => ({ id, ...r, onTimePct: r.done ? Math.round((r.onTime / r.done) * 100) : null }))
    .sort((a, b) => (a.onTimePct ?? 101) - (b.onTimePct ?? 101) || b.lateNow - a.lateNow)
}

/** S175: what is late most — by kind (automatic kinds by name, others «MANUAL»), with the branches where it happens. */
export function whyLate(tasks: ReportTask[], now: Date, today: string) {
  const m = new Map<string, { kind: string; late: number; total: number; places: Map<string, number> }>()
  for (const t of tasks) {
    const kind = t.autoKind ?? 'MANUAL'
    const r = m.get(kind) ?? { kind, late: 0, total: 0, places: new Map() }
    r.total++
    const late = lateNow(t, now, today) || doneOnTime(t) === false
    if (late) { r.late++; const p = t.campusId ?? '—'; r.places.set(p, (r.places.get(p) ?? 0) + 1) }
    m.set(kind, r)
  }
  return [...m.values()].filter((r) => r.late > 0)
    .map((r) => ({ kind: r.kind, late: r.late, total: r.total, latePct: Math.round((r.late / r.total) * 100), places: [...r.places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ id, n })) }))
    .sort((a, b) => b.late - a.late)
}

/** S168: the week a day falls in (Saturday-based, like the Egyptian week) — «YYYY-MM-DD» of that Saturday. */
export function weekOf(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  const back = (d.getUTCDay() + 1) % 7 // Saturday = 0 steps back
  d.setUTCDate(d.getUTCDate() - back)
  return d.toISOString().slice(0, 10)
}
export function timeline<T extends { dueDate: string | null }>(tasks: T[]): { week: string | null; tasks: T[] }[] {
  const m = new Map<string, T[]>()
  for (const t of tasks) { const w = t.dueDate ? weekOf(t.dueDate) : ''; m.set(w, [...(m.get(w) ?? []), t]) }
  return [...m.entries()].sort((a, b) => (a[0] || '9999').localeCompare(b[0] || '9999')).map(([w, list]) => ({ week: w || null, tasks: list }))
}

/** S168: at risk = 2 or more late tasks, or the work done is 25 points behind the share of the time gone. */
export function projectRisk(p: { startDate: string | null; dueDate: string | null; total: number; done: number; late: number }, today: string) {
  if (p.late >= 2) return { risk: true, reason: 'LATE' as const }
  if (!p.startDate || !p.dueDate || !p.total || p.dueDate <= p.startDate) return { risk: false, reason: null }
  const span = Date.parse(p.dueDate) - Date.parse(p.startDate)
  const gone = Math.min(1, Math.max(0, (Date.parse(today) - Date.parse(p.startDate)) / span))
  const donePct = p.done / p.total
  return gone - donePct >= 0.25 ? { risk: true, reason: 'BEHIND' as const } : { risk: false, reason: null }
}

/** S166: the people mentioned in a comment — only ids from the people this person may mention. */
export const cleanMentions = (ids: unknown, allowed: Set<string>) => [...new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === 'string' && allowed.has(x)))].slice(0, 10)

/** S155: a reminder the day before the due day (once). */
export const needsReminder = (t: { status: string; dueDate: string | null; remindedAt: Date | null; snoozedUntil?: string | null }, tomorrow: string) =>
  t.status !== 'DONE' && t.dueDate === tomorrow && !t.remindedAt && (!t.snoozedUntil || t.snoozedUntil <= tomorrow)
