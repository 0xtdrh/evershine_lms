import { describe, expect, it } from 'vitest'
import { kidNow, kidHighlight, orderKidsFixed, type KidNowInput } from '@/lib/portal/kid-now'

const base: KidNowInput = { clock: '12:00', today: [], next: null, attendance: null, pickup: null, excuseNext: null, homeworkDueToday: 0, homeworkDueTomorrow: 0 }
const at = (p: Partial<KidNowInput>) => kidNow({ ...base, ...p })

describe('S586 kidNow — what is happening now', () => {
  it('nothing today → nothing', () => expect(at({})).toBeNull())
  it('a session later today', () => expect(at({ today: [{ time: '17:00', status: 'SCHEDULED' }] })).toMatchObject({ kind: 'LATER_TODAY', time: '17:00' }))
  it('in the session from its start for two hours', () => {
    expect(at({ clock: '17:05', today: [{ time: '17:00', status: 'SCHEDULED' }] })?.kind).toBe('IN_SESSION')
    expect(at({ clock: '19:00', today: [{ time: '17:00', status: 'SCHEDULED' }] })).toBeNull()
  })
  it('attendance recorded wins over «in the session»', () => {
    expect(at({ clock: '17:10', today: [{ time: '17:00', status: 'HELD' }], attendance: { status: 'PRESENT', at: '17:02' } })).toMatchObject({ kind: 'ATTENDED', at: '17:02', late: false })
    expect(at({ attendance: { status: 'LATE', at: '17:20' } })).toMatchObject({ kind: 'ATTENDED', late: true })
    expect(at({ attendance: { status: 'ABSENT', at: null } })).toMatchObject({ kind: 'ABSENT', excused: false })
    expect(at({ attendance: { status: 'EXCUSED', at: null } })).toMatchObject({ kind: 'ABSENT', excused: true })
  })
  it('pickup: waiting, then handed — above attendance', () => {
    const a = { status: 'PRESENT', at: '17:02' }
    expect(at({ attendance: a, pickup: { endedAt: '18:30', handedAt: null, by: null } })).toMatchObject({ kind: 'PICKUP_WAITING', since: '18:30' })
    expect(at({ attendance: a, pickup: { endedAt: '18:30', handedAt: '18:40', by: 'Mona' } })).toMatchObject({ kind: 'PICKED_UP', at: '18:40', by: 'Mona' })
  })
  it('cancelled / postponed today', () => {
    expect(at({ today: [{ time: '17:00', status: 'CANCELLED' }] })).toMatchObject({ kind: 'CANCELLED', time: '17:00' })
    expect(at({ today: [{ time: '17:00', status: 'HOLIDAY' }], next: { date: '2026-12-10', time: '17:00' } })).toMatchObject({ kind: 'POSTPONED', to: { date: '2026-12-10' } })
  })
  it('a second session later the same day still shows after a cancelled one', () => {
    expect(at({ today: [{ time: '10:00', status: 'CANCELLED' }, { time: '17:00', status: 'SCHEDULED' }] })?.kind).toBe('LATER_TODAY')
  })
  it('an excuse sent, then homework due', () => {
    expect(at({ excuseNext: { date: '2026-12-10', time: '17:00' }, homeworkDueToday: 1 })?.kind).toBe('EXCUSE_SENT')
    expect(at({ homeworkDueTomorrow: 2 })).toMatchObject({ kind: 'HOMEWORK_DUE', count: 2, tomorrow: true })
    expect(at({ homeworkDueToday: 1 })).toMatchObject({ kind: 'HOMEWORK_DUE', tomorrow: false })
  })
})

describe('S588 fixed order + highlight', () => {
  it('oldest first, never moved by urgency', () => {
    const kids = [{ firstName: 'Ali', age: 6 }, { firstName: 'Omar', age: 11 }, { firstName: 'Bassem', age: null }, { firstName: 'Ziad', age: 11 }]
    expect(orderKidsFixed(kids).map((k) => k.firstName)).toEqual(['Omar', 'Ziad', 'Ali', 'Bassem'])
  })
  it('highlight = something waiting or a session today', () => {
    expect(kidHighlight({ needs: 1, now: null })).toBe(true)
    expect(kidHighlight({ needs: 0, now: { kind: 'LATER_TODAY', tone: 'info', time: '17:00' } })).toBe(true)
    expect(kidHighlight({ needs: 0, now: { kind: 'ATTENDED', tone: 'good', at: '17:02', late: false } })).toBe(false)
    expect(kidHighlight({ needs: 0, now: null })).toBe(false)
  })
})

describe('9/12 the Arabic follows the child (girls)', async () => {
  const { kidStatus, helpTip } = await import('@/lib/portal/parent-home-calc')
  const base = { course: 'Robotics', waiting: null, pause: null, due: 0, dueLate: false, absentMonth: 0, homeworkOpen: 0, attendancePct: 90 }
  it('girl → feminine, boy unchanged', () => {
    expect(kidStatus({ ...base, absentMonth: 2, girl: true }).ar).toBe('غابت مرتين الشهر ده')
    expect(kidStatus({ ...base, absentMonth: 2 }).ar).toBe('غاب مرتين الشهر ده')
    expect(kidStatus({ ...base, homeworkOpen: 1, girl: true }).ar).toBe('عليها واجب')
    expect(helpTip({ attendancePct: 60, homeworkOpen: 0, absentMonth: 0, girl: true })?.ar).toBe('يساعدها: تحضر كل الحصص')
  })
})
