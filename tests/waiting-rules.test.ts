import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { byTurn, canOffer, LEAVE_REASONS, leaveText, noteIn, offerOpen, priorityOf, SOURCES, sourceText, STAFF_LEAVE_REASONS, whoToOffer, type QueueEntry, offerDeadline, offerGroup, remindAt, remindDue } from '@/lib/waiting/rules'
import { whoToAsk } from '@/lib/groups/gathering-rules'

const now = new Date('2026-12-14T12:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
const later = (h: number) => new Date(now.getTime() + h * 3_600_000)
const e = (id: string, h: number, p: Partial<QueueEntry> = {}): QueueEntry => ({ id, createdAt: ago(h), offeredAt: null, offerUntil: null, ...p })

describe('waiting list — whose turn is it', () => {
  it('the oldest first, as many as the seats; no limit = everybody; no seat = nobody', () => {
    expect(whoToOffer([e('b', 2), e('a', 5), e('c', 1)], 2, now)).toEqual(['a', 'b'])
    expect(whoToOffer([e('b', 2), e('a', 5)], null, now)).toEqual(['a', 'b'])
    expect(whoToOffer([e('a', 5)], 0, now)).toEqual([])
  })
  it('a child whose group WE closed is before an older one', () => {
    expect(priorityOf('GROUP_CANCELLED')).toBe(1)
    expect(priorityOf('TIME_CHANGED')).toBe(1)
    expect(priorityOf('BOOKING')).toBe(0)
    expect([e('old', 99), e('ours', 1, { priority: 1 })].sort(byTurn).map((x) => x.id)).toEqual(['ours', 'old'])
    expect(whoToOffer([e('old', 99), e('ours', 1, { priority: 1 })], 1, now)).toEqual(['ours'])
  })
  it('the queue of a group that is being completed has the same order', () => {
    const q = [{ id: '1', studentId: 'old', createdAt: ago(99) }, { id: '2', studentId: 'ours', createdAt: ago(1), priority: 1 }]
    expect(whoToAsk(q, { missing: 1, openOffers: 0, asked: [], inGroup: [] }).map((x) => x.studentId)).toEqual(['ours'])
  })
  it('an open offer is skipped (its seat is already taken); one nobody answered waits a week, then comes back', () => {
    const open = e('a', 500, { offeredAt: ago(1), offerUntil: later(5) })
    expect(offerOpen(open, now)).toBe(true)
    expect(whoToOffer([open, e('b', 2)], 1, now)).toEqual(['b'])
    expect(canOffer(e('a', 500, { offeredAt: ago(30), missedOffers: 1 }), now)).toBe(false)
    expect(canOffer(e('a', 500, { offeredAt: ago(24 * 7), missedOffers: 1 }), now)).toBe(true)
  })
  it('two offers with no answer: no more offers before a phone call', () => {
    expect(canOffer(e('a', 900, { offeredAt: ago(24 * 30), missedOffers: 2 }), now)).toBe(false)
  })
})

describe('waiting list — words', () => {
  it('every source and reason in both languages; the staff pick only theirs', () => {
    for (const p of [...Object.values(SOURCES), ...Object.values(LEAVE_REASONS)]) { expect(p[0]).toMatch(/[A-Za-z]/); expect(p[1]).toMatch(/[\u0600-\u06FF]/) }
    expect(sourceText('NOPE')).toBeNull()
    expect(leaveText(null)).toBeNull()
    expect(STAFF_LEAVE_REASONS as readonly string[]).not.toContain('STUDENT_LEFT')
  })
  it('an old «English · Arabic» note shows one language; what a person wrote stays as it is', () => {
    expect(noteIn('Group A was cancelled · الجروب اتلغى', true)).toBe('الجروب اتلغى')
    expect(noteIn('Group A was cancelled · الجروب اتلغى', false)).toBe('Group A was cancelled')
    expect(noteIn('يفضّل بالليل · كلّمه الأحد', true)).toBe('يفضّل بالليل · كلّمه الأحد')
    expect(noteIn(null, true)).toBe('')
  })
})

describe('waiting list — one door', () => {
  it('nothing outside lib/waiting writes an entry', () => {
    const files: string[] = []
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p) } }
    walk('app'); walk('lib')
    const bad = files.filter((f) => !f.replace(/\\/g, '/').startsWith('lib/waiting/') && /waitingListEntry\.(create|update|upsert|delete)/.test(readFileSync(f, 'utf8')))
    expect(bad).toEqual([])
  })
})

describe('an offer (batch 2)', () => {
  const cairo = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
  it('WQ28: the hours of an offer made at night start at 9 in the morning', () => {
    expect(cairo(offerDeadline(new Date('2026-12-14T21:20:00Z'), 24))).toBe('Wed 09:00') // 11:20 at night in Cairo
    expect(cairo(offerDeadline(new Date('2026-12-14T03:10:00Z'), 24))).toBe('Tue 09:00')
    expect(cairo(offerDeadline(new Date('2026-12-14T12:20:00Z'), 24))).toBe('Tue 14:20')
    // the reminder: 3 hours before, and for an end in the morning the evening before (20:00), never at night
    expect(cairo(remindAt(new Date('2026-12-15T12:20:00Z')))).toBe('Tue 11:20')
    expect(cairo(remindAt(new Date('2026-12-15T07:00:00Z')))).toBe('Mon 20:00')
    expect(remindDue(new Date('2026-12-15T07:00:00Z'), new Date('2026-12-14T18:30:00Z'))).toBe(true)
    expect(remindDue(new Date('2026-12-15T07:00:00Z'), new Date('2026-12-15T02:00:00Z'))).toBe(false)
  })
  it('the group of an offer is the one offered, else the full group he waits for', () => {
    expect([offerGroup({ offerGroupId: 'new', classSectionId: null }), offerGroup({ offerGroupId: 'new', classSectionId: 'full' }), offerGroup({ classSectionId: 'full' })]).toEqual(['new', 'new', 'full'])
  })
})
