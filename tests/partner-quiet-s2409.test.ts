import { describe, expect, it } from 'vitest'
import { quietReasons } from '@/lib/partners/quiet-rules'
import { AUTO_KINDS } from '@/lib/work/auto-rules'

const base = { activeGroups: 2, attendanceNow: 80, attendanceBefore: 85, newStudents60: 3, daysWorking: 200 }
describe('S2409 a partner going quiet (owner 24/12)', () => {
  it('fine = no task; no running group = never', () => {
    expect(quietReasons(base)).toEqual([])
    expect(quietReasons({ ...base, activeGroups: 0, attendanceNow: 10, newStudents60: 0 })).toEqual([])
  })
  it('attendance falling 15 points or more', () => {
    expect(quietReasons({ ...base, attendanceNow: 70 }).map((r) => r.key)).toEqual(['ATTENDANCE_DROP'])
    expect(quietReasons({ ...base, attendanceNow: 71 })).toEqual([])
    expect(quietReasons({ ...base, attendanceBefore: null, attendanceNow: 20 })).toEqual([])
  })
  it('no new student in 2 months, but not for a partner that started less than 60 days ago', () => {
    expect(quietReasons({ ...base, newStudents60: 0 }).map((r) => r.key)).toEqual(['NO_NEW_STUDENTS'])
    expect(quietReasons({ ...base, newStudents60: 0, daysWorking: 30 })).toEqual([])
  })
  it('is an automatic task kind for the branch manager', () => {
    expect(AUTO_KINDS.find((k) => k.key === 'PARTNER_QUIET')).toMatchObject({ when: 'EVENT', role: 'BRANCH_MANAGER' })
  })
})

describe('S2489: the children got less happy', () => {
  it('a fall of 20 points in the children’s 😀 share is a reason; under 3 faces (null) never', () => {
    const base = { activeGroups: 2, attendanceNow: 80, attendanceBefore: 82, newStudents60: 3, daysWorking: 200 }
    expect(quietReasons({ ...base, happyNow: 50, happyBefore: 75 }).map((r) => r.key)).toEqual(['CHILDREN_LESS_HAPPY'])
    expect(quietReasons({ ...base, happyNow: 60, happyBefore: 75 })).toEqual([])
    expect(quietReasons({ ...base, happyNow: null, happyBefore: 90 })).toEqual([])
  })
})
