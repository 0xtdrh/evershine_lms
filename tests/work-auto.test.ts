import { describe, expect, it } from 'vitest'
import { AUTO_KINDS, blockedBy, cleanSteps, defaultAutoSettings, escalationLevel, mergeAutoSettings, snoozeProblem, sourceKey, stepsDone, suggestPeople } from '@/lib/work/auto-rules'

describe('tasks development — automatic tasks', () => {
  it('the daily front-desk list and the system events, unique keys, both languages', () => {
    expect(new Set(AUTO_KINDS.map((k) => k.key)).size).toBe(AUTO_KINDS.length)
    expect(AUTO_KINDS.filter((k) => k.when === 'DAILY').map((k) => k.key)).toEqual(['OPEN_CASH', 'CALL_LATE_CONTACTS', 'CONFIRM_TOMORROW', 'COLLECT_OVERDUE', 'OPEN_BRANCH', 'CLOSE_BRANCH', 'TODAY_REQUESTS'])
    for (const k of AUTO_KINDS) expect(k.en && k.ar && k.href.startsWith('/dashboard/')).toBeTruthy()
  })
  it('settings: all on by default to their role; the owner can give a kind to a person, change hours, switch it off', () => {
    expect(defaultAutoSettings().kinds.RENEWAL_NO).toEqual({ on: true, assignee: { kind: 'ROLE', role: 'SECRETARY' }, hours: 24 })
    const s = mergeAutoSettings({ kinds: { RENEWAL_NO: { on: false, assignee: { kind: 'USER', userId: 'u7' }, hours: 999 }, NOPE: { on: true } }, escalateAfterHours: 0 })
    expect(s.kinds.RENEWAL_NO).toEqual({ on: false, assignee: { kind: 'USER', userId: 'u7' }, hours: 240 })
    expect(s.escalateAfterHours).toBe(24)
    expect(mergeAutoSettings({ kinds: { CRM_NEW: { assignee: { kind: 'USER', userId: '' } } } }).kinds.CRM_NEW.assignee).toEqual({ kind: 'ROLE', role: 'SECRETARY' })
  })
  it('one task per thing', () => {
    expect(sourceKey('RENEWAL_NO', 'r123')).toBe('RENEWAL_NO:r123')
  })
  it('late tasks climb: the person → the branch manager (after N hours) → the owner (after 2N)', () => {
    const d = new Date('2026-12-03T10:00:00Z')
    expect(escalationLevel(d, new Date('2026-12-03T09:00:00Z'), 24)).toBe(0)
    expect(escalationLevel(d, new Date('2026-12-04T09:00:00Z'), 24)).toBe(0)
    expect(escalationLevel(d, new Date('2026-12-04T11:00:00Z'), 24)).toBe(1)
    expect(escalationLevel(d, new Date('2026-12-05T11:00:00Z'), 24)).toBe(2)
  })
  it('«postpone it» needs a reason and a date within 14 days', () => {
    expect(snoozeProblem('2026-12-05', 'the family does not answer', '2026-12-03')).toBeNull()
    expect(snoozeProblem('2026-12-05', '', '2026-12-03')).toBe('REASON')
    expect(snoozeProblem('2026-12-03', 'reason ok', '2026-12-03')).toBe('DATE')
    expect(snoozeProblem('2026-12-30', 'reason ok', '2026-12-03')).toBe('TOO_FAR')
  })
  it('steps inside a task, and «this one after that one»', () => {
    const steps = cleanSteps([{ text: ' chairs ', done: true }, { text: '' }, { id: 'p', text: 'projector' }, 'junk'])
    expect(steps).toEqual([{ id: 's0', text: 'chairs', done: true }, { id: 'p', text: 'projector', done: false }])
    expect(stepsDone(steps)).toEqual({ done: 1, total: 2 })
    expect(blockedBy({ dependsOnId: 'a' }, () => 'DOING')).toBe(true)
    expect(blockedBy({ dependsOnId: 'a' }, () => 'DONE')).toBe(false)
    expect(blockedBy({ dependsOnId: null }, () => undefined)).toBe(false)
  })
  it('who to give it to: qualified first, then the fewest open tasks', () => {
    expect(suggestPeople([{ id: 'a', name: 'A', open: 1 }, { id: 'b', name: 'B', open: 5, qualified: true }, { id: 'c', name: 'C', open: 0 }]).map((p) => p.id)).toEqual(['b', 'c', 'a'])
  })
})
