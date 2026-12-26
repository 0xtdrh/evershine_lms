import { describe, expect, it } from 'vitest'
import {
  allowedActions, buildBag, capMissing, cleanMissing, cleanSettings, conditionOf, consumePlan, countDue, countSummary, isLow,
  itemSchema, kitShortage, needQty, needsFor, nextMaintenance, placeAfter, placeMode, priceOpen, readUnitCode, unitQrLink,
  type BagUnit, type NeedRow,
} from '@/lib/inventory/rules'

const T = { userId: 'T1', isTeacher: true, canManage: false, selfCheckout: true }
const M = { userId: 'M1', isTeacher: false, canManage: true, selfCheckout: true }
const unit = (o: Partial<{ locType: string; condition: string; holderId: string | null; campusId: string }> = {}) => ({ locType: 'PLACE', condition: 'OK', holderId: null, campusId: 'C1', ...o })

describe('kits: settings', () => {
  it('defaults: own branch keeps its kits, a partner place = the instructor carries them; bad input = defaults', () => {
    const s = cleanSettings({})
    expect(placeMode(s, { id: 'C1', kind: 'MAIN' })).toBe('KEEP')
    expect(placeMode(s, { id: 'P1', kind: 'PARTNER' })).toBe('CARRY')
    expect(placeMode(cleanSettings({ placeModes: { P1: 'KEEP' } }), { id: 'P1', kind: 'PARTNER' })).toBe('KEEP')
    expect(cleanSettings('junk').teacherReturnHours).toBe(12)
    expect(cleanSettings({ countDay: 99 }).countDay).toBe(25)
    expect(cleanSettings({}).teacherMissingToManager).toBe(true)
  })
})

describe('kits: items', () => {
  it('a name and a form are needed; an empty price is allowed (closed)', () => {
    expect(itemSchema.safeParse({ nameAr: 'كيت', form: 'SET' }).success).toBe(true)
    expect(itemSchema.safeParse({ nameAr: '', form: 'SET' }).success).toBe(false)
    expect(itemSchema.safeParse({ nameAr: 'x', form: 'BOX' }).success).toBe(false)
    expect(itemSchema.safeParse({ nameAr: 'x', form: 'UNIT', salePrice: null }).success).toBe(true)
  })
  it('a price is a door: empty or zero = closed', () => {
    expect(priceOpen(null)).toBe(false)
    expect(priceOpen(0)).toBe(false)
    expect(priceOpen('150.00')).toBe(true)
  })
})

describe('kits: units', () => {
  it('an instructor takes a free unit and returns only his own', () => {
    expect(allowedActions(unit(), T)).toEqual(['CHECKOUT'])
    expect(allowedActions(unit({ locType: 'TEACHER', holderId: 'T1' }), T)).toEqual(['CHECKIN'])
    expect(allowedActions(unit({ locType: 'TEACHER', holderId: 'T2' }), T)).toEqual([])
    expect(allowedActions(unit({ condition: 'DAMAGED' }), T)).toEqual([])
    expect(allowedActions(unit(), { ...T, selfCheckout: false })).toEqual([])
  })
  it('the manager: one primary action per place, a damaged unit cannot go out', () => {
    expect(allowedActions(unit(), M)[0]).toBe('CHECKOUT')
    expect(allowedActions(unit({ condition: 'DAMAGED' }), M)).not.toContain('CHECKOUT')
    expect(allowedActions(unit({ condition: 'MISSING' }), M)).toContain('REFILL')
    expect(allowedActions(unit({ locType: 'LOST' }), M)[0]).toBe('FOUND')
    expect(allowedActions(unit({ locType: 'MAINTENANCE' }), M)[0]).toBe('MAINT_END')
    expect(allowedActions(unit({ locType: 'STUDENT' }), M)[0]).toBe('RETURN')
    expect(allowedActions(unit({ locType: 'GONE' }), M)).toEqual([])
    expect(allowedActions(unit(), { ...M, canManage: false })).toEqual([])
  })
  it('the place after an action; checkout gets a due-back time', () => {
    const now = new Date('2026-12-24T08:00:00Z')
    const t = placeAfter('CHECKOUT', unit(), { holderId: 'T1', now, returnHours: 12 })!
    expect([t.locType, t.holderId, t.dueBackAt?.toISOString()]).toEqual(['TEACHER', 'T1', '2026-12-24T20:00:00.000Z'])
    expect(placeAfter('CHECKIN', unit({ locType: 'TEACHER', holderId: 'T1' }), { now, returnHours: 12 })).toMatchObject({ locType: 'PLACE', holderId: null })
    expect(placeAfter('TRANSFER', unit(), { toCampusId: 'P1', now, returnHours: 1 })?.campusId).toBe('P1')
    expect(placeAfter('WRITE_OFF', unit(), { now, returnHours: 1 })?.locType).toBe('GONE')
    expect(placeAfter('REFILL', unit(), { now, returnHours: 1 })).toBeNull()
  })
  it('missing parts: cleaned, capped by the set, decide the condition', () => {
    expect(cleanMissing({ a: 2, b: 0, c: -1, d: 'x' })).toEqual({ a: 2 })
    expect(capMissing({ a: 9, z: 1 }, [{ partId: 'a', qty: 4 }])).toEqual({ a: 4 })
    expect(conditionOf({}, false)).toBe('OK')
    expect(conditionOf({ a: 1 }, false)).toBe('MISSING')
    expect(conditionOf({ a: 1 }, true)).toBe('DAMAGED')
  })
  it('reads the code from a QR link, a bare code or lower case', () => {
    expect(readUnitCode(unitQrLink('https://x.app/', 'TN-KT-00012'))).toBe('TN-KT-00012')
    expect(readUnitCode(' tn-kt-00012 ')).toBe('TN-KT-00012')
    expect(readUnitCode('TN-QR-2026/0001')).toBeNull()
  })
})

describe('kits: session needs', () => {
  const rows: NeedRow[] = [
    { levelId: 'L', sessionNo: 0, itemId: 'KIT', qty: 1, perStudents: 1, consume: false },
    { levelId: 'L', sessionNo: 0, itemId: 'BAT', qty: 2, perStudents: 1, consume: true },
    { levelId: 'L', sessionNo: 3, itemId: 'BAT', qty: 4, perStudents: 1, consume: true },
    { levelId: 'L', sessionNo: 3, itemId: 'KIT', qty: 0, perStudents: 1, consume: false },
    { levelId: 'L2', sessionNo: 0, itemId: 'X', qty: 1, perStudents: 1, consume: false },
  ]
  it('the session row wins over the level row; qty 0 removes it for that session; other levels never leak', () => {
    expect(needsFor(rows, 'L', 1).map((r) => `${r.itemId}:${r.qty}`).sort()).toEqual(['BAT:2', 'KIT:1'])
    expect(needsFor(rows, 'L', 3).map((r) => `${r.itemId}:${r.qty}`)).toEqual(['BAT:4'])
    expect(needsFor(rows, 'L', null).length).toBe(2)
  })
  it('per student, per two students, or for the whole group', () => {
    expect(needQty({ qty: 1, perStudents: 1 }, 7)).toBe(7)
    expect(needQty({ qty: 1, perStudents: 2 }, 7)).toBe(4)
    expect(needQty({ qty: 3, perStudents: 0 }, 7)).toBe(3)
  })
  it('using pieces never goes below zero; the rest is the shortage', () => {
    expect(consumePlan(10, 4)).toEqual({ take: 4, short: 6, left: 0 })
    expect(consumePlan(3, 4)).toEqual({ take: 3, short: 0, left: 1 })
  })
})

describe('kits: tomorrow bag', () => {
  const u = (id: string, o: Partial<BagUnit> = {}): BagUnit => ({ id, code: `TN-KT-${id}`, itemId: 'KIT', label: null, campusId: 'C1', locType: 'PLACE', holderId: null, condition: 'OK', ...o })
  it('a carry session gets units: his own first, then free complete ones of his branch; damaged never', () => {
    const units = [u('1', { campusId: 'P9' }), u('2'), u('3', { condition: 'DAMAGED' }), u('4', { locType: 'TEACHER', holderId: 'T1' }), u('5', { condition: 'MISSING' })]
    const bag = buildBag([{ groupId: 'G', groupName: 'g', campusId: 'P1', campusName: 'p', time: '10:00', students: 3, mode: 'CARRY', needs: [{ itemId: 'KIT', qty: 3 }] }], units, 'T1', ['C1'])
    expect(bag[0].units.map((x) => x.id)).toEqual(['4', '2', '5'])
    expect(bag[0].short).toBe(0)
  })
  it('a keep place only checks what is there; missing = short', () => {
    const bag = buildBag([{ groupId: 'G', groupName: 'g', campusId: 'C1', campusName: 'b', time: '10:00', students: 3, mode: 'KEEP', needs: [{ itemId: 'KIT', qty: 3 }] }], [u('1'), u('2', { campusId: 'P1' })], 'T1', ['C1'])
    expect(bag[0].units.map((x) => x.id)).toEqual(['1'])
    expect(bag[0].short).toBe(2)
  })
  it('two sessions the same day may reuse the same units', () => {
    const s = (t: string) => ({ groupId: t, groupName: t, campusId: 'P1', campusName: 'p', time: t, students: 1, mode: 'CARRY' as const, needs: [{ itemId: 'KIT', qty: 1 }] })
    const bag = buildBag([s('12:00'), s('10:00')], [u('1')], 'T1', ['C1'])
    expect(bag.map((l) => [l.groupId, l.units[0]?.id, l.short])).toEqual([['10:00', '1', 0], ['12:00', '1', 0]])
  })
})

describe('kits: shortage, counts, maintenance', () => {
  it('fewer kits than students = a warning number, never a block', () => {
    expect(kitShortage(8, 5)).toBe(3)
    expect(kitShortage(4, 5)).toBe(0)
  })
  it('low stock uses the place minimum, else the item one; 0 = no alert', () => {
    expect(isLow(3, null, 5)).toBe(true)
    expect(isLow(3, 2, 5)).toBe(false)
    expect(isLow(0, null, 0)).toBe(false)
  })
  it('count summary: a unit not scanned is missing; pieces differences add up; clean = nothing different', () => {
    const s = countSummary([
      { itemId: 'K', unitId: 'u1', expected: 1, counted: 1 },
      { itemId: 'K', unitId: 'u2', expected: 1, counted: null },
      { itemId: 'K', unitId: 'u3', expected: 0, counted: 1 },
      { itemId: 'L', unitId: null, expected: 10, counted: 7 },
    ])
    expect(s).toEqual({ unitsMissing: 1, unitsFound: 1, piecesDiff: 3, notCounted: 1, clean: false })
    expect(countSummary([{ itemId: 'L', unitId: null, expected: 4, counted: 4 }]).clean).toBe(true)
  })
  it('the monthly count is due from its day', () => {
    expect(countDue('2026-12-24', 25)).toBe(false)
    expect(countDue('2026-12-25', 25)).toBe(true)
  })
  it('next maintenance from the last one', () => {
    expect(nextMaintenance(new Date('2026-01-01T00:00:00Z'), 30)?.toISOString().slice(0, 10)).toBe('2026-01-31')
    expect(nextMaintenance(new Date(), null)).toBeNull()
  })
})
