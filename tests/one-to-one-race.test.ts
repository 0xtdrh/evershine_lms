/** Night 25/12 (S2624 / S2625): two people touch one One-to-One request at the same moment. The table and the locks live in memory. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown> & { id: string; state: string; teacherId: string | null }
const h = vi.hoisted(() => ({ rows: [] as unknown[], made: 0, free: ['t1', 't2'], locks: new Map<string, Promise<unknown>>(), told: [] as string[] }))
const rows = h.rows as Row[]
const soon = (ms = 5) => new Promise((r) => setTimeout(r, ms))

vi.mock('@/lib/prisma', () => {
  const list = h.rows as Row[]
  const fits = (r: Record<string, unknown>, w: Record<string, unknown>): boolean => Object.entries(w).every(([k, v]) => {
    if (k === 'OR') return (v as Record<string, unknown>[]).some((x) => fits(r, x))
    if (v && typeof v === 'object' && 'in' in v) return (v as { in: unknown[] }).in.includes(r[k])
    if (v && typeof v === 'object' && 'lt' in v) return r[k] != null && (r[k] as Date) < (v as { lt: Date }).lt
    return r[k] === v
  })
  const later = <T>(f: () => T) => soon(2).then(f)
  const one = (w: Record<string, unknown>) => { const r = list.find((x) => fits(x, w)); return r ? { ...r } : null }
  const change = (w: Record<string, unknown>, data: object) => { const hit = list.filter((r) => fits(r, w)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length } }
  return { prisma: {
    oneToOneRequest: {
      findUnique: ({ where }: { where: Record<string, unknown> }) => later(() => one(where)), findUniqueOrThrow: ({ where }: { where: Record<string, unknown> }) => later(() => one(where)!),
      findMany: ({ where }: { where: Record<string, unknown> }) => later(() => list.filter((r) => fits(r, where)).map((r) => ({ ...r }))),
      count: ({ where }: { where: Record<string, unknown> }) => later(() => list.filter((r) => fits(r, where)).length),
      create: ({ data }: { data: object }) => later(() => { const r = { id: `r${list.length + 1}`, state: 'OFFERED', teacherId: null, expiresAt: null, tried: [], groupId: null, ...data } as Row; list.push(r); return { ...r } }),
      update: ({ where, data }: { where: Record<string, unknown>; data: object }) => later(() => { change(where, data); return one(where) }),
      updateMany: ({ where, data }: { where: Record<string, unknown>; data: object }) => later(() => change(where, data)),
    },
    student: { findUnique: async () => ({ campusId: 'c1' }) }, level: { findUnique: async () => null }, teacher: { findUnique: async () => ({ userId: null, firstName: 'T', lastName: '' }) },
  } }
})
vi.mock('@/lib/db/named-lock', () => ({
  withNamedLock: async (key: string, fn: () => Promise<unknown>, onBusy: () => unknown, wait = 30) => {
    while (h.locks.has(key)) { if (!wait) return onBusy(); await h.locks.get(key) }
    let free = () => {}
    h.locks.set(key, new Promise<void>((r) => { free = r }))
    try { return await fn() } finally { h.locks.delete(key); free() }
  },
}))
vi.mock('@/lib/one-to-one/settings', () => ({ getOneToOneSettings: async () => ({ portalOpen: true, genderPreference: false, parentPicksInstructor: false, assignWithoutAsking: false, replyHours: 24 }), saveOneToOneSettings: async () => {} }))
vi.mock('@/lib/places/server', () => ({ loadPlaces: async () => ({ all: true }), requestPlaces: async () => ({ all: true }), allowsCampus: () => true }))
vi.mock('@/lib/academic/guardian', () => ({ getChildrenForGuardianUser: async () => [{ id: 'a', firstName: 'A', lastName: '' }, { id: 'b', firstName: 'B', lastName: '' }] }))
vi.mock('@/lib/academic/teacher-scope', () => ({ getTeacherByUserId: async (u: string) => ({ id: u }) }))
vi.mock('@/lib/delivery/catalog', () => ({ isLevelOfferedIn: async () => true }))
vi.mock('@/lib/notifications/events', () => ({ notifyFamilies: async () => 1, notifyUsers: async (_: unknown, type: string) => { h.told.push(type) }, usersWithPermission: async () => [] }))
vi.mock('@/lib/one-to-one/rules', () => ({ pickPrice: () => 100 }))
vi.mock('@/lib/one-to-one/engine', () => {
  class OneToOneError extends Error { constructor(message: string, public status = 400, public code?: string) { super(message) } }
  return { OneToOneError, areSiblings: async () => true, listPrices: async () => [], pickRooms: async (_: string, s: unknown) => s, instructorsFor: async () => h.free.map((id) => ({ id })), createOneToOne: async () => { await soon(60); return { groupId: `g${++h.made}` } } }
})

import { answerOffer, cancelByParent, createRequest, staffAssign, staffCancel, sweepOffers } from '@/lib/one-to-one/requests'

const ask = (user: string, studentId = 'a', siblingId: string | null = null) => createRequest(user, { studentId, siblingId, levelId: 'l1', plan: 'SESSION', sessions: 1, slots: [{ dayOfWeek: 0, time: '10:00' }] } as never)
const code = (r: PromiseSettledResult<unknown>) => (r.status === 'fulfilled' ? 'ok' : (r.reason as { code?: string }).code ?? 'refused')
const offer = (over: object = {}) => { rows.push({ id: 'r1', studentId: 'a', siblingId: null, campusId: 'c1', levelId: 'l1', plan: 'SESSION', slots: [], tried: [], state: 'OFFERED', teacherId: 't1', expiresAt: new Date(Date.now() + 3_600_000), requestedById: 'p1', groupId: null, ...over } as Row) }

describe('one request for a child and level (S2624)', () => {
  beforeEach(() => { rows.length = 0; h.made = 0; h.told.length = 0 })
  it('father and mother at the same moment: one request, the other is told it is waiting', async () => {
    expect((await Promise.allSettled([ask('p1'), ask('p2')])).map(code).sort()).toEqual(['ALREADY_ASKED', 'ok'])
    expect(rows).toHaveLength(1)
  })
  it('a pair and the same pair the other way round, or one of its children alone', async () => {
    expect((await Promise.allSettled([ask('p1', 'a', 'b'), ask('p2', 'b', 'a')])).map(code).sort()).toEqual(['ALREADY_ASKED', 'ok'])
    expect((await Promise.allSettled([ask('p1', 'b')])).map(code)).toEqual(['ALREADY_ASKED'])
    expect(rows).toHaveLength(1)
  })
})

describe('booking against a cancel, a «no» or the deadline (S2625)', () => {
  beforeEach(() => { rows.length = 0; h.made = 0; h.told.length = 0 })
  const booked = () => { expect(h.made).toBe(1); expect(rows[0]).toMatchObject({ state: 'BOOKED', groupId: 'g1' }) }
  it('the parent (or the office) cancels while it is being booked: refused, it stays booked', async () => {
    for (const cancel of [() => cancelByParent('p1', 'r1'), () => staffCancel({ id: 's', role: 'ADMIN' }, 'r1')]) {
      rows.length = 0; h.made = 0; offer()
      const yes = answerOffer('t1', 'r1', true); await soon(25)
      const r = await Promise.allSettled([yes, cancel()])
      expect(r.map((x) => x.status)).toEqual(['fulfilled', 'rejected']); booked()
    }
  })
  it('cancelled first: the instructor is told the offer is gone and no group is made', async () => {
    offer()
    await cancelByParent('p1', 'r1')
    expect((await Promise.allSettled([answerOffer('t1', 'r1', true)])).map(code)).toEqual(['OFFER_GONE'])
    expect(h.made).toBe(0); expect(rows[0].state).toBe('CANCELLED')
  })
  it('the office places it while the instructor says no, or the time to answer passes: nobody else is asked', async () => {
    offer({ expiresAt: new Date(Date.now() + 15) })
    const place = staffAssign({ id: 's', role: 'ADMIN' }, 'r1', 't2', {}); await soon(30)
    const no = answerOffer('t1', 'r1', false).catch(() => null)
    await sweepOffers(); await place; await no
    booked(); expect(rows[0].teacherId).toBe('t2'); expect(h.told).not.toContain('ONE_TO_ONE_OFFER')
  })
  it('a «no» goes to the next instructor', async () => {
    offer()
    expect(await answerOffer('t1', 'r1', false)).toEqual({ booked: false })
    expect(rows[0]).toMatchObject({ state: 'OFFERED', teacherId: 't2', tried: ['t1'] })
  })
})
