import { describe, expect, it } from 'vitest'
import { checkPermission } from '@/lib/rbac'
import { actSchema, closeProblem, nameInside, needsFollow, reportSchema, timeProblem } from '@/lib/incidents/rules'

const base = { kind: 'INJURY', classSectionId: 'g1', date: '2027-01-10', time: '17:30', text: 'وقع من على الكرسي' }
const now = new Date('2027-01-10T16:00:00Z')

describe('incident log: the report', () => {
  it('needs a place, words, and the thing when something broke', () => {
    expect(reportSchema.safeParse(base).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, classSectionId: null }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, classSectionId: null, campusId: 'c1' }).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, text: 'x' }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, kind: 'BROKEN' }).success).toBe(false)
    expect(reportSchema.safeParse({ ...base, kind: 'BROKEN', thing: 'لابتوب' }).success).toBe(true)
    expect(reportSchema.safeParse({ ...base, toldInPerson: true }).success).toBe(false) // told whom?
    expect(reportSchema.safeParse({ ...base, time: '24:00' }).success).toBe(false)
  })
  it('never in the future, never older than a month', () => {
    expect(timeProblem(new Date('2027-01-10T16:04:00Z'), now)).toBeNull()
    expect(timeProblem(new Date('2027-01-10T16:06:00Z'), now)).toBe('FUTURE')
    expect(timeProblem(new Date('2026-12-11T16:00:00Z'), now)).toBeNull()
    expect(timeProblem(new Date('2026-12-11T15:59:00Z'), now)).toBe('OLD')
  })
})

describe('names that must not be written', () => {
  it('finds a name with its spelling and with و / ل stuck to it', () => {
    expect(nameInside('احمد وقع', ['أحمد'])).toBe('أحمد')
    expect(nameInside('عمر خبط وأحمد عيّط', ['أحمد'])).toBe('أحمد')
    expect(nameInside('قلنا لسارة', ['ساره'])).toBe('ساره')
    expect(nameInside('Omar fell', ['omar'])).toBe('omar')
  })
  it('does not see a name inside another word', () => {
    expect(nameInside('المكان عمران كله', ['عمر'])).toBeNull()
    expect(nameInside('الطفل كويس دلوقتي', ['أحمد', 'سارة'])).toBeNull()
    expect(nameInside('نور الأوضة', [''])).toBeNull()
  })
})

describe('closing and following', () => {
  it('an injury waits for every family; behaviour does not', () => {
    expect(closeProblem({ kind: 'INJURY', students: [{ toldHow: 'CALL' }, { toldHow: null }] })).toBe('TELL_FAMILY')
    expect(closeProblem({ kind: 'INJURY', students: [{ toldHow: 'CALL' }] })).toBeNull()
    expect(closeProblem({ kind: 'INJURY', students: [] })).toBeNull()
    expect(closeProblem({ kind: 'BEHAVIOUR', students: [{ toldHow: null }] })).toBeNull()
  })
  it('serious at once, medium after a day, light after three; a follow-up day decides alone', () => {
    const i = (p: object) => ({ status: 'OPEN', severity: 'LIGHT', followUpAt: null, createdAt: now, ...p }) as Parameters<typeof needsFollow>[0]
    const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
    expect(needsFollow(i({ severity: 'SERIOUS' }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'MEDIUM', createdAt: ago(23) }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ severity: 'MEDIUM', createdAt: ago(24) }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ createdAt: ago(71) }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ createdAt: ago(72) }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'SERIOUS', followUpAt: '2027-01-11' }), '2027-01-10', now)).toBe(false)
    expect(needsFollow(i({ followUpAt: '2027-01-10' }), '2027-01-10', now)).toBe(true)
    expect(needsFollow(i({ severity: 'SERIOUS', status: 'CLOSED' }), '2027-01-10', now)).toBe(false)
  })
  it('closing needs a sentence', () => {
    expect(actSchema.safeParse({ action: 'CLOSE', text: '' }).success).toBe(false)
    expect(actSchema.safeParse({ action: 'DELETE' }).success).toBe(false)
  })
})

describe('who may do what', () => {
  it('instructors and the desk report; managers read and follow; families and partners nothing', () => {
    for (const r of ['TEACHER', 'SECRETARY'] as const) { expect(checkPermission(r, 'incidents', 'create')).toBe(true); expect(checkPermission(r, 'incidents', 'read')).toBe(false); expect(checkPermission(r, 'incidents', 'update')).toBe(false) }
    expect(checkPermission('BRANCH_MANAGER', 'incidents', 'update')).toBe(true)
    for (const r of ['PARENT', 'STUDENT', 'ACCOUNTANT', 'PARTNER'] as const) expect(checkPermission(r as never, 'incidents', 'create')).toBe(false)
  })
})
