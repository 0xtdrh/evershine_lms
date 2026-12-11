/**
 * 2026-10-18 — what a student must finish in a session before the NEXT session opens (owner: a setting per session).
 * Any of: tick every part of the lesson (content), hand in the homework (or have it graded, with a lowest %), pass the
 * session quiz (lowest %, else the quiz's own pass mark). A late grade can open the next session after N days
 * (company setting `lms.settings.gateUngradedOpensAfterDays`, null = the student waits). Pure (tests/lms-gate.test.ts).
 */

export interface SessionGate {
  content?: boolean
  homework?: 'SUBMITTED' | 'GRADED' | null
  minHomeworkPct?: number | null
  quiz?: boolean
  minQuizPct?: number | null
  /** S73 (owner 29/11): «all» (default) or «any one» of the conditions */
  op?: 'ALL' | 'ANY'
  /** at least N hours after the lesson was finished (so it is not done in one day) */
  minGapHours?: number | null
  /** watched at least this % of the lesson's videos */
  videoPct?: number | null
  /** finished the interactive items (H5P / HTML files), optionally with at least this % */
  activities?: boolean
  minActivityPct?: number | null
  /** at least N days since the student joined the group / course */
  daysSinceStart?: number | null
}

export type GateMissing = 'CONTENT' | 'HOMEWORK' | 'HOMEWORK_GRADE' | 'HOMEWORK_SCORE' | 'QUIZ' | 'GAP' | 'VIDEO' | 'ACTIVITIES' | 'DAYS'

/** Facts about one student in one session. */
export interface GateFacts {
  contentDone: boolean
  homework: { status: string; pct: number | null; submittedAt: Date | null }[]
  /** one row per quiz of the session: best % so far (null = no graded try) and the quiz's pass mark */
  quizzes: { bestPct: number | null; passMark: number | null; waitingReview: boolean }[]
  /** one entry per homework block that has no hand-in at all */
  homeworkMissing: number
  /** S73 */
  contentDoneAt?: Date | null
  videoPct?: number | null
  /** one row per interactive item: done + its % (null = no score) */
  activities?: { done: boolean; pct: number | null }[]
  daysSinceStart?: number | null
}

const pct = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null)
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(max, Math.round(v)) : null)

/** Clean a stored / posted gate; null when it asks for nothing. */
export function parseGate(v: unknown): SessionGate | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const g: SessionGate = {
    content: o.content === true,
    homework: o.homework === 'SUBMITTED' || o.homework === 'GRADED' ? o.homework : null,
    minHomeworkPct: o.homework === 'GRADED' ? pct(o.minHomeworkPct) : null,
    quiz: o.quiz === true,
    minQuizPct: o.quiz === true ? pct(o.minQuizPct) : null,
    op: o.op === 'ANY' ? 'ANY' : 'ALL',
    minGapHours: num(o.minGapHours, 24 * 60),
    videoPct: pct(o.videoPct) || null,
    activities: o.activities === true,
    minActivityPct: o.activities === true ? pct(o.minActivityPct) : null,
    daysSinceStart: num(o.daysSinceStart, 3650),
  }
  return g.content || g.homework || g.quiz || g.minGapHours || g.videoPct || g.activities || g.daysSinceStart ? g : null
}

/** Partners B1 (hole 2): an INTENSIVE group (a camp: a level in a few days) keeps the work conditions and drops the waiting ones. */
export function relaxForIntensive(g: SessionGate | null): SessionGate | null {
  if (!g) return null
  const out: SessionGate = { ...g, minGapHours: null, daysSinceStart: null }
  return out.content || out.homework || out.quiz || out.videoPct || out.activities ? out : null
}

const DONE_HOMEWORK = ['SUBMITTED', 'GRADED', 'EXCUSED']

export function gateMet(g: SessionGate | null, f: GateFacts, opts: { ungradedOpensAfterDays: number | null; now: Date }): { met: boolean; missing: GateMissing[] } {
  if (!g) return { met: true, missing: [] }
  // each asked condition → the reasons it is not met (empty = met)
  const conds: GateMissing[][] = []
  if (g.content) conds.push(f.contentDone ? [] : ['CONTENT'])
  if (g.homework) {
    const m = new Set<GateMissing>()
    if (f.homeworkMissing > 0) m.add('HOMEWORK')
    for (const h of f.homework) {
      if (!DONE_HOMEWORK.includes(h.status)) { m.add('HOMEWORK'); continue }
      if (g.homework !== 'GRADED' || h.status === 'EXCUSED') continue
      if (h.status === 'SUBMITTED') {
        const waitedEnough = opts.ungradedOpensAfterDays != null && h.submittedAt != null
          && opts.now.getTime() - h.submittedAt.getTime() >= opts.ungradedOpensAfterDays * 86_400_000
        if (!waitedEnough) m.add('HOMEWORK_GRADE')
        continue
      }
      if (g.minHomeworkPct != null && (h.pct ?? 0) < g.minHomeworkPct) m.add('HOMEWORK_SCORE')
    }
    conds.push([...m])
  }
  if (g.quiz) {
    let ok = true
    for (const q of f.quizzes) {
      const need = g.minQuizPct ?? q.passMark ?? 0
      if (q.bestPct == null || q.bestPct < need) ok = false
    }
    conds.push(ok ? [] : ['QUIZ'])
  }
  if (g.minGapHours) {
    const at = f.contentDoneAt ?? null
    conds.push(at && opts.now.getTime() - at.getTime() >= g.minGapHours * 3_600_000 ? [] : ['GAP'])
  }
  if (g.videoPct) conds.push((f.videoPct ?? 0) >= g.videoPct ? [] : ['VIDEO'])
  if (g.activities) {
    const acts = f.activities ?? []
    const ok = acts.every((a) => a.done && (g.minActivityPct == null || a.pct == null || a.pct >= g.minActivityPct))
    conds.push(ok ? [] : ['ACTIVITIES'])
  }
  if (g.daysSinceStart) conds.push((f.daysSinceStart ?? 0) >= g.daysSinceStart ? [] : ['DAYS'])
  if (!conds.length) return { met: true, missing: [] }
  if (g.op === 'ANY') {
    const met = conds.some((c) => c.length === 0)
    return { met, missing: met ? [] : [...new Set(conds.flat())] }
  }
  const missing = [...new Set(conds.flat())]
  return { met: missing.length === 0, missing }
}

/** Every session after the first unfinished gated session stays shut (no skipping): session → that session's number. */
export function blockedAfter(unmetGatedSessions: number[], totalSessions: number): Map<number, number> {
  const out = new Map<number, number>()
  if (!unmetGatedSessions.length) return out
  const first = Math.min(...unmetGatedSessions)
  for (let n = first + 1; n <= totalSessions; n++) out.set(n, first)
  return out
}

/** Short bilingual reason shown on a locked lesson. */
export function gateMessage(sessionNumber: number, missing: GateMissing[], g: SessionGate | null): { en: string; ar: string } {
  const en: string[] = [], ar: string[] = []
  if (missing.includes('CONTENT')) { en.push('finish every part of the lesson'); ar.push('تخلّص كل أجزاء الدرس') }
  if (missing.includes('HOMEWORK')) { en.push('hand in the homework'); ar.push('تسلّم الواجب') }
  if (missing.includes('HOMEWORK_GRADE')) { en.push('wait for the homework to be graded'); ar.push('تستنى تصحيح الواجب') }
  if (missing.includes('HOMEWORK_SCORE')) { en.push(`get at least ${g?.minHomeworkPct ?? 0}% in the homework`); ar.push(`تجيب ${g?.minHomeworkPct ?? 0}% على الأقل في الواجب`) }
  if (missing.includes('QUIZ')) { en.push(g?.minQuizPct != null ? `pass the quiz (${g.minQuizPct}% or more)` : 'pass the quiz'); ar.push(g?.minQuizPct != null ? `تنجح في الامتحان (${g.minQuizPct}% أو أكتر)` : 'تنجح في الامتحان') }
  if (missing.includes('GAP')) { en.push(`wait ${g?.minGapHours ?? 0} hour(s) after finishing it`); ar.push(`تستنى ${g?.minGapHours ?? 0} ساعة بعد ما تخلّصها`) }
  if (missing.includes('VIDEO')) { en.push(`watch ${g?.videoPct ?? 0}% of its videos`); ar.push(`تتفرج على ${g?.videoPct ?? 0}% من الفيديوهات`) }
  if (missing.includes('ACTIVITIES')) { en.push(g?.minActivityPct != null ? `finish its activities (${g.minActivityPct}% or more)` : 'finish its activities'); ar.push(g?.minActivityPct != null ? `تخلّص الأنشطة (${g.minActivityPct}% أو أكتر)` : 'تخلّص الأنشطة') }
  if (missing.includes('DAYS')) { en.push(`wait until ${g?.daysSinceStart ?? 0} days after you started`); ar.push(`تستنى لحد ما يعدّي ${g?.daysSinceStart ?? 0} يوم من بدايتك`) }
  const any = g?.op === 'ANY'
  return {
    en: `Opens after you ${en.join(any ? ' or ' : ' and ')} of session ${sessionNumber}.`,
    ar: `بتتفتح لما ${ar.join(any ? ' أو ' : ' و')} في الحصة ${sessionNumber}.`,
  }
}
