import { describe, expect, it } from 'vitest'
import { audienceFits, defaultSupportSettings, hasDeadline, kindsFor, matchArticles, mergeSupportSettings, normalize, searchArticles, supportStats, whoToEscalate, whoToTell, words } from '@/lib/support/rules'
import { DEFAULT_ARTICLES } from '@/lib/support/faq-defaults'

const arts = DEFAULT_ARTICLES.map((a, i) => ({ ...a, id: `a${i}` }))

describe('S142 support settings', () => {
  it('defaults: every type on, 24 h for service requests, 72 h for ideas / thanks, students may send', () => {
    const s = defaultSupportSettings(24)
    expect(s.types.TECH).toEqual({ on: true, replyHours: 24, supervisorIds: [] })
    expect(s.types.SUGGESTION.replyHours).toBe(72)
    expect(s.studentsCanSend).toBe(true)
  })
  it('merging: hours kept in 1–720, ids de-duplicated, a complaint can never be switched off, unknown keys dropped', () => {
    const s = mergeSupportSettings({ types: { TECH: { on: false, replyHours: 9999, supervisorIds: ['u1', 'u1', '', 5] }, COMPLAINT: { on: false, replyHours: 0 }, NOPE: { on: true } }, studentsCanSend: false }, 30)
    expect(s.types.TECH).toEqual({ on: false, replyHours: 720, supervisorIds: ['u1'] })
    expect(s.types.COMPLAINT).toEqual({ on: true, replyHours: 30, supervisorIds: [] })
    expect(Object.keys(s.types)).not.toContain('NOPE')
    expect(s.studentsCanSend).toBe(false)
  })
  it('a student sends every type the owner switched on, unless students are stopped', () => {
    const s = mergeSupportSettings({ types: { PRAISE: { on: false } } })
    expect(kindsFor('STUDENT', s)).toEqual(['TECH', 'MONEY', 'ADMIN', 'SUGGESTION', 'COMPLAINT'])
    expect(kindsFor('PARENT', s)).toHaveLength(5)
    expect(kindsFor('STUDENT', { ...s, studentsCanSend: false })).toEqual([])
  })
  it('deadline types: technical / money / admin / complaint (not ideas or thanks)', () => {
    expect(['TECH', 'MONEY', 'ADMIN', 'COMPLAINT'].every(hasDeadline)).toBe(true)
    expect(hasDeadline('SUGGESTION') || hasDeadline('PRAISE')).toBe(false)
  })
})

describe('S142 routing (owner: the secretary + a responsible person)', () => {
  const handlers = [{ id: 's1', role: 'SECRETARY' }, { id: 'm1', role: 'BRANCH_MANAGER' }, { id: 'a1', role: 'ADMIN' }]
  it('the secretaries + the chosen responsible person', () => {
    expect(whoToTell({ handlers, supervisorIds: ['acc'], managerIds: ['m1', 'a1'] })).toEqual(['s1', 'acc'])
  })
  it('no responsible person chosen → the branch managers', () => {
    expect(whoToTell({ handlers, supervisorIds: [], managerIds: ['m1', 'a1'] })).toEqual(['s1', 'm1', 'a1'])
  })
  it('a place with no secretary → everyone who handles requests; the person who recorded it is not told', () => {
    expect(whoToTell({ handlers: handlers.slice(1), supervisorIds: ['m1'], managerIds: [], exclude: 'a1' })).toEqual(['m1'])
  })
  it('late → responsible person + managers, once each', () => {
    expect(whoToEscalate(['acc', 'm1'], ['m1', 'a1'])).toEqual(['acc', 'm1', 'a1'])
  })
})

describe('S142 help answers', () => {
  it('Arabic is normalised (marks, alef, ya, ta marbuta, digits)', () => {
    expect(normalize('إِسْتِرْدَادٌ الفاتورة ٢٠٢٦!')).toBe('استرداد الفاتوره 2026')
    expect(words('نسيت الباسورد بتاعي')).toEqual(['نسيت', 'باسورد', 'بتاعي'])
  })
  it('what a parent writes brings up the right answer first', () => {
    const top = (t: string, role = 'PARENT') => matchArticles(t, arts, { role })[0]?.key
    expect(top('نسيت الباسورد ومش عارف ادخل')).toBe('FORGOT_PASSWORD')
    expect(top('حولت الفلوس انستاباي ولسه الايصال ماتاكدش')).toBe('RECEIPT_WAITING')
    expect(top('ابني هيغيب بكره عشان مريض')).toBe('ABSENCE_EXCUSE')
    expect(top('the video is not playing', 'STUDENT')).toBe('VIDEO_PROBLEM')
    expect(top('الدرس مقفول مش بيفتح', 'STUDENT')).toBe('LESSON_LOCKED')
  })
  it('nothing for a short or unrelated text; at most 3', () => {
    expect(matchArticles('هاي', arts, { role: 'PARENT' })).toEqual([])
    expect(matchArticles('شكرا للمدرب الجميل', arts, { role: 'PARENT' })).toEqual([])
    expect(matchArticles('دفع فاتوره محفظه استرداد فلوس', arts, { role: 'PARENT' }).length).toBeLessThanOrEqual(3)
  })
  it('parent-only answers are never shown to a student; staff see all', () => {
    expect(audienceFits('PARENT', 'STUDENT')).toBe(false)
    expect(audienceFits('STUDENT', 'PARENT')).toBe(false)
    expect(audienceFits('PARENT', 'GUARDIAN') && audienceFits('STUDENT', 'SECRETARY') && audienceFits('ALL', 'STUDENT')).toBe(true)
    expect(matchArticles('عايز ادفع الفاتوره', arts, { role: 'STUDENT' }).some((a) => a.audience === 'PARENT')).toBe(false)
  })
  it('search: every word typed must be found', () => {
    expect(searchArticles('باسورد', arts).map((a) => a.key)).toEqual(expect.arrayContaining(['FORGOT_PASSWORD', 'CHANGE_PASSWORD']))
    expect(searchArticles('باسورد فيديو', arts)).toEqual([])
    expect(searchArticles('', arts)).toHaveLength(arts.length)
  })
  it('the first version: unique keys, every answer in both languages with keywords', () => {
    expect(new Set(DEFAULT_ARTICLES.map((a) => a.key)).size).toBe(DEFAULT_ARTICLES.length)
    for (const a of DEFAULT_ARTICLES) expect(a.questionAr && a.questionEn && a.answerAr && a.answerEn && a.keywords).toBeTruthy()
  })
})

describe('S142 report numbers', () => {
  const t = (h: number) => new Date(Date.UTC(2026, 11, 1, h))
  it('first reply hours, solved from the first time, reopened', () => {
    const r = supportStats([
      { kind: 'TECH', createdAt: t(0), firstReplyAt: t(2), satisfied: true, reopenCount: 0 },
      { kind: 'TECH', createdAt: t(0), firstReplyAt: t(4), satisfied: true, reopenCount: 1 },
      { kind: 'MONEY', createdAt: t(0), firstReplyAt: null, satisfied: null, reopenCount: 0 },
    ])
    expect(r).toEqual({ total: 3, byKind: { TECH: 2, MONEY: 1 }, avgFirstReplyHours: 3, solvedFirstTimePct: 50, reopened: 1 })
    expect(supportStats([]).avgFirstReplyHours).toBeNull()
  })
})
