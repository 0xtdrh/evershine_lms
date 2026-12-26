import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { catchUp, liveReport, materialsFor, planFromFile, planProblems, planSchema, plannedMinutes, programOf, qualitySettingsSchema, readPlan, readQty, skipAsk, spentMinutes, whereNow, type LessonPlan, type PartLog } from '@/lib/lesson-plan/rules'
import { boardOrder, cleanScore, confirmPoint, faultTable, photoType, scorePct, splitTeams, teamMove } from '@/lib/lesson-plan/team-rules'

const file = JSON.parse(readFileSync('tests/fixtures/builders-L1-S1.json', 'utf8'))
const plan = planFromFile(file)!.plan
const T = Date.parse('2026-12-26T10:00:00Z'), at = (m: number) => new Date(T + m * 60_000).toISOString()
const log = (partId: string, from: number, to: number | null, x: Partial<PartLog> = {}): PartLog => { const p = plan.parts.find((y) => y.id === partId); return { partId, type: p?.type ?? 'LEARN', title: p?.title ?? 'x', need: p?.need ?? 'OPTIONAL', planned: p?.minutes ?? 0, status: 'DONE', reason: null, note: null, startedAt: at(from), endedAt: to === null ? null : at(to), waits: [], ...x } }

describe('the file of the curriculum team', () => {
  it('fills the whole plan', () => {
    expect(plan.parts.map((p) => p.type)).toEqual(['HOOK', 'LEARN', 'BUILD', 'DEBUG', 'SHOW'])
    expect(plannedMinutes(plan)).toBe(120)
    expect(plan.parts[2]).toMatchObject({ need: 'MUST', minutes: 50 })
    expect(plan.parts[2].points).toHaveLength(3)
    expect(plan.perTeam).toBe(2)
    expect(plan.bug.fix).toContain('Pin 13')
    expect(plan.errors).toHaveLength(2)
    expect(plan.parentMessage && plan.homework && plan.next).toBeTruthy()
  })
  it('«Hook», «PRIMM …» are kinds, not titles: each reader sees them in his language', () => { expect(plan.parts.map((p) => p.title)).toEqual(['', '', '', '', '']); expect(planFromFile({ ...file, timeline: [{ part: 'ركّب العجل', min: 20 }] })!.plan.parts[0].title).toBe('ركّب العجل') })
  it('refuses something else', () => { for (const x of [null, 5, {}, { timeline: [] }, []]) expect(planFromFile(x)).toBeNull() })
  it('quantities', () => {
    expect(readQty('2 لكل طالبين')).toEqual({ count: 2, per: 'TEAM', perTeam: 2 })
    expect(readQty('1 لكل طالب')).toMatchObject({ count: 1, per: 'STUDENT' })
    expect(readQty('٣ لكل فريق')).toMatchObject({ count: 3, per: 'TEAM' })
    expect(readQty('واحد')).toMatchObject({ count: 1, per: 'GROUP' })
    expect(materialsFor(plan, 7).find((m) => m.item.includes('LED'))?.count).toBe(8) // 4 teams × 2
  })
  it('a broken stored plan is no plan', () => { expect(readPlan({ parts: 'x' })).toBeNull(); expect(readPlan(null)).toBeNull(); expect(readPlan(plan)).toEqual(plan) })
})
describe('publishing', () => {
  const change = (x: Partial<LessonPlan>) => planSchema.parse({ ...plan, ...x })
  it('the sample is fine', () => expect(planProblems(plan, 120, 45)).toEqual([]))
  it('says why not', () => {
    expect(planProblems(plan, 90, 45)).toHaveLength(1)
    expect(planProblems(plan, 125, 45)).toHaveLength(0)
    expect(planProblems(plan, 120, 60)).toHaveLength(1)
    expect(planProblems(change({ newPiece: true }), 120, 45)[0].ar).toContain('🔌')
    expect(planProblems(change({ parts: plan.parts.map((p) => ({ ...p, need: 'SHOULD' as const })) }), 120, 45)[0].ar).toContain('لازم')
    expect(planProblems(change({ safety: [], parts: plan.parts.map((p, i) => ({ ...p, safety: i === 2 })) }), 120, 45)).toHaveLength(1)
  })
  it('programmes', () => { expect(programOf('Nova Builders', 'L1')).toBe('BUILDERS'); expect(programOf('Nova Explorers')).toBe('EXPLORERS'); expect(programOf('Python')).toBeNull(); expect(qualitySettingsSchema.parse({}).minPractice.ENGINEER).toBe(50) })
})
describe('in the class', () => {
  it('skipping', () => {
    expect(skipAsk('MUST', 'TIME')).toBe('NO'); expect(skipAsk('OPTIONAL')).toBe('OK')
    expect(skipAsk('SHOULD')).toBe('REASON'); expect(skipAsk('SHOULD', 'TIME')).toBe('OK'); expect(skipAsk('SHOULD', 'OTHER', '')).toBe('REASON'); expect(skipAsk('SHOULD', 'constructor')).toBe('REASON')
  })
  it('where we are, and catching up never offers a must', () => {
    const w = whereNow(plan, [log('p1', 0, 10), log('p2', 10, null, { status: 'RUNNING' })])
    expect(w.running?.partId).toBe('p2'); expect(w.next?.id).toBe('p3'); expect(catchUp(w.left).map((p) => p.id)).toEqual(['p4', 'p5'])
  })
  it('waiting is not counted on the instructor', () => expect(spentMinutes(log('p3', 0, 60, { waits: [{ reason: 'NET', from: at(10), to: at(25) }] }))).toBe(45))
})
describe('the report', () => {
  const all = [log('p1', 0, 10), log('p2', 10, 35), log('p3', 35, 85), log('p4', 85, 105), log('p5', 105, 120)]
  it('all done = green; minutes are only shown', () => {
    expect(liveReport(plan, all, 45)).toMatchObject({ pct: 100, colour: 'GREEN', missedMust: [] })
    expect(liveReport(plan, [log('p1', 0, 40), ...all.slice(1)], 45).pct).toBe(100)
  })
  it('a must left out is red', () => { const r = liveReport(plan, all.filter((l) => l.partId !== 'p3'), 45); expect(r.colour).toBe('RED'); expect(r.missedMust).toEqual(['عملي']) })
  it('skipped with a reason counts half', () => { const r = liveReport(plan, [...all.slice(0, 4), log('p5', 105, 105, { status: 'SKIPPED', reason: 'TIME' })], 45); expect(r.pct).toBe(93); expect(r.skipped).toHaveLength(1) })
  it('practical under the minimum costs ten, unless the class was waiting', () => {
    const short = [log('p1', 0, 10), log('p2', 10, 80), log('p3', 80, 100), log('p4', 100, 110), log('p5', 110, 120)]
    expect(liveReport(plan, short, 45)).toMatchObject({ pct: 90, practice: { spent: 30, min: 54, low: true } })
    short[1] = log('p2', 10, 80, { waits: [{ reason: 'NET', from: at(20), to: at(50) }] })
    expect(liveReport(plan, short, 45)).toMatchObject({ pct: 100, waits: [{ reason: 'NET', minutes: 30 }] })
  })
  it('what the instructor added is listed', () => expect(liveReport(plan, [...all, log('x1', 50, 55, { status: 'ADDED', title: 'فيديو' })], 45).added).toHaveLength(1))
})
describe('teams', () => {
  const kids = (n: number) => Array.from({ length: n }, (_, i) => ({ studentId: `s${i}`, name: `k${i}` }))
  it('nobody works alone, and the roles move', () => {
    expect(splitTeams(kids(7), 2, 0, 'BUILDERS').map((t) => t.length)).toEqual([2, 2, 3])
    expect(splitTeams(kids(3), 1, 0, null)).toHaveLength(3)
    const seen = [0, 1, 2, 3].map((n) => splitTeams(kids(2), 2, n, 'BUILDERS')[0][0].role)
    expect(new Set(seen).size).toBe(4)
    expect(splitTeams(kids(2), 2, 0, 'EXPLORERS')[0][0].role).toBeNull()
  })
  it('a team goes through the points', () => {
    let t = { status: 'WORKING', point: 0, rung: 0, pieceOk: false }
    for (let i = 0; i < 3; i++) { const r = teamMove(t, 'ASK', plan); expect(r.ok).toBe(true); if (r.ok) t = confirmPoint(r.next, true, plan) }
    expect(t).toMatchObject({ status: 'DONE', point: 3 })
    expect(teamMove(t, 'ASK', plan)).toMatchObject({ ok: false })
    const h = teamMove(t, 'HARDER', plan); expect(h.ok && h.next.rung).toBe(1)
    expect(confirmPoint({ ...t, status: 'ASKING', point: 1 }, false, plan)).toMatchObject({ status: 'WORKING', point: 1 })
  })
  it('a new piece is tested first', () => { const p = { ...plan, newPiece: true }, t = { status: 'WORKING', point: 0, rung: 0, pieceOk: false }; expect(teamMove(t, 'ASK', p)).toMatchObject({ why: 'PIECE_FIRST' }); expect(teamMove({ ...t, pieceOk: true }, 'ASK', p).ok).toBe(true) })
  it('stuck teams come first', () => expect(boardOrder([{ status: 'WORKING', since: null, number: 1 }, { status: 'ASKING', since: at(1), number: 2 }, { status: 'STUCK', since: at(5), number: 3 }, { status: 'STUCK', since: at(2), number: 4 }]).map((t) => t.number)).toEqual([4, 3, 2, 1]))
  it('scores, pictures, faults', () => {
    expect(scorePct(cleanScore({ works: 3, neat: 9, explain: 'x', team: 0 }))).toBe(100); expect(cleanScore({})).toBeNull(); expect(scorePct(cleanScore({ works: 1, neat: 2 }))).toBe(50)
    expect(photoType(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBe('image/jpeg'); expect(photoType(new TextEncoder().encode('<svg onload=x>'))).toBeNull()
    expect(faultTable([{ sessionId: 'a', reason: 'x' }, { sessionId: 'a', reason: 'y' }, { sessionId: 'a', reason: 'y' }])[0]).toMatchObject({ reason: 'y', n: 2 })
  })
})
