/** 3-أ (S202–S214): the practical work in teams — pure rules. Tests: tests/lesson-plan.test.ts. */
import type { LessonPlan, Program } from './rules'

export const ROLES = ['CODER', 'BUILDER', 'TESTER', 'SPEAKER'] as const
export type TeamRole = (typeof ROLES)[number]
export const ROLE_LABEL: Record<TeamRole, [string, string, string]> = { CODER: ['Programmer', 'مبرمج', '💻'], BUILDER: ['Builder', 'مركّب', '🔧'], TESTER: ['Tester', 'مختبر', '🔍'], SPEAKER: ['Presenter', 'مقدّم', '🎤'] }
export interface Member { studentId: string; name: string; role: TeamRole | null }

/** Present children → teams of `perTeam`; one child left over joins a team instead of being alone. Roles move by one every session. */
export function splitTeams(kids: { studentId: string; name: string }[], perTeam: number, sessionsBefore: number, program: Program | null): Member[][] {
  const size = Math.max(1, perTeam), teams: { studentId: string; name: string }[][] = []
  for (let i = 0; i < kids.length; i += size) teams.push(kids.slice(i, i + size))
  if (size > 1 && teams.length > 1 && teams[teams.length - 1].length === 1) teams[teams.length - 2].push(...teams.pop()!)
  return teams.map((t) => withRoles(t, sessionsBefore, program))
}
/** The little ones (Explorers) have no roles. */
export const withRoles = (t: { studentId: string; name: string }[], turn: number, program: Program | null): Member[] => t.map((k, i) => ({ studentId: k.studentId, name: k.name, role: program === 'EXPLORERS' ? null : ROLES[(i + turn) % ROLES.length] }))

export const TEAM_STATUS = ['IDLE', 'WORKING', 'STUCK', 'ASKING', 'DONE'] as const
export type TeamStatus = (typeof TEAM_STATUS)[number]
export const STATUS_LABEL: Record<TeamStatus, [string, string, string]> = {
  IDLE: ['Not started', 'لسه', 'bg-slate-100 text-slate-600'], WORKING: ['Working', 'شغال', 'bg-sky-100 text-sky-800'], STUCK: ['Stuck', 'متعطّل', 'bg-rose-100 text-rose-800'], ASKING: ['Wants a check', 'مستني تأكيد', 'bg-amber-100 text-amber-800'], DONE: ['Finished', 'خلص', 'bg-emerald-100 text-emerald-800'],
}
export interface TeamState { status: string; point: number; rung: number; pieceOk: boolean }
export type TeamMove = 'PIECE' | 'ASK' | 'STUCK' | 'UNSTUCK' | 'HARDER'

/** The points a team goes through: the points of the practical parts, in order. */
export const planPoints = (p: LessonPlan) => p.parts.flatMap((x) => x.points)
export const needsPiece = (p: LessonPlan) => p.newPiece || p.parts.some((x) => x.type === 'TEST')
/** The ladder: basic, harder, expert (only what the plan has). */
export const rungs = (p: LessonPlan) => [p.challenges.basic, p.challenges.harder, p.challenges.extra].filter(Boolean)

/** What a team pressed → its new state, or why not. */
export function teamMove(t: TeamState, move: TeamMove, plan: LessonPlan): { ok: true; next: TeamState } | { ok: false; why: 'PIECE_FIRST' | 'ALREADY' | 'NOTHING_LEFT' } {
  const total = planPoints(plan).length || 1
  if (move === 'PIECE') return t.pieceOk ? { ok: false, why: 'ALREADY' } : { ok: true, next: { ...t, pieceOk: true, status: 'WORKING' } }
  if (move === 'STUCK') return t.status === 'DONE' ? { ok: false, why: 'ALREADY' } : { ok: true, next: { ...t, status: 'STUCK' } }
  if (move === 'UNSTUCK') return t.status === 'STUCK' ? { ok: true, next: { ...t, status: 'WORKING' } } : { ok: false, why: 'ALREADY' }
  if (needsPiece(plan) && !t.pieceOk) return { ok: false, why: 'PIECE_FIRST' }
  if (move === 'HARDER') return t.status !== 'DONE' || t.rung + 1 >= rungs(plan).length ? { ok: false, why: 'NOTHING_LEFT' } : { ok: true, next: { ...t, rung: t.rung + 1, status: 'WORKING', point: total } }
  return t.status === 'ASKING' || (t.status === 'DONE') ? { ok: false, why: 'ALREADY' } : { ok: true, next: { ...t, status: 'ASKING' } }
}
/** The instructor's answer to «check us»: yes = the next point (or finished); not yet = back to work. */
export function confirmPoint(t: TeamState, yes: boolean, plan: LessonPlan): TeamState {
  if (!yes) return { ...t, status: 'WORKING' }
  const total = planPoints(plan).length || 1, point = Math.min(total, t.point + 1)
  return { ...t, point, status: point >= total ? 'DONE' : 'WORKING' }
}
/** Stuck first (longest waiting on top), then who wants a check, then the rest. */
export const boardOrder = <T extends { status: string; since: string | Date | null; number: number }>(teams: T[]): T[] => { const rank: Record<string, number> = { STUCK: 0, ASKING: 1 }; return [...teams].sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2) || (a.status in rank ? new Date(a.since ?? 0).getTime() - new Date(b.since ?? 0).getTime() : 0) || a.number - b.number) }

export const SCORE_KEYS = ['works', 'neat', 'explain', 'team'] as const
export const SCORE_LABEL: Record<(typeof SCORE_KEYS)[number], [string, string]> = { works: ['It works', 'شغال'], neat: ['Tidy work', 'مترتب'], explain: ['They explain it', 'بيشرحوه'], team: ['Worked together', 'اشتغلوا كفريق'] }
export type Score = Record<(typeof SCORE_KEYS)[number], number>
/** 1–3 stars each; null when nothing was given. */
export function cleanScore(raw: unknown): Score | null {
  const r = (raw ?? {}) as Record<string, unknown>, out = Object.fromEntries(SCORE_KEYS.map((k) => [k, Math.min(3, Math.max(0, Math.round(Number(r[k]) || 0)))])) as Score
  return SCORE_KEYS.some((k) => out[k] > 0) ? out : null
}
export const scorePct = (s: Score | null) => { const v = s ? SCORE_KEYS.map((k) => s[k]).filter((n) => n > 0) : []; return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / (v.length * 3)) * 100) : null }

export const LATER = ['HOME', 'NEXT'] as const
export const EVIDENCE_KINDS = ['PHOTO', 'CODE', 'SERIAL', 'LINK'] as const
export const MAX_PHOTO = 700_000
/** JPEG / PNG / WebP by the first bytes, whatever the sender says. */
export function photoType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : null
}
/** The faults of a session, most frequent first (S214). */
export function faultTable(rows: { sessionId: string; reason: string }[]) {
  const m = new Map<string, { sessionId: string; reason: string; n: number }>()
  for (const r of rows) { const k = `${r.sessionId}|${r.reason}`, x = m.get(k) ?? { ...r, n: 0 }; x.n++; m.set(k, x) }
  return [...m.values()].sort((a, b) => b.n - a.n)
}
