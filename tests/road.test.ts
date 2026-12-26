import { describe, expect, it } from 'vitest'
import { AWAY, busyText, isRoad, roadClash, roadText } from '@/lib/teachers/road'

const far = (time: string, road: number, minutes = 60) => ({ label: 'Far 14:00', time, minutes, road })

describe('S2636 two branches on one day', () => {
  it('no road time written = not possible', () => expect(roadClash({ time: '10:00', minutes: 60 }, [far('20:00', 0)])).toBeTruthy())
  it('exactly enough time is enough, a minute less is not', () => {
    expect(roadClash({ time: '10:00', minutes: 60 }, [far('11:30', 30)])).toBeNull()
    expect(roadClash({ time: '10:00', minutes: 60 }, [far('11:30', 31)])).toBeTruthy()
  })
  it('works when the other session comes first, and finds the one that does not fit among several', () => {
    expect(roadClash({ time: '15:00', minutes: 60 }, [far('13:00', 60)])).toBeNull()
    expect(roadClash({ time: '15:00', minutes: 60 }, [far('09:00', 60), far('13:30', 45)])?.time).toBe('13:30')
  })
  it('no session elsewhere = free', () => expect(roadClash({ time: '10:00', minutes: 60 }, [])).toBeNull())
  it('the text names the minutes, and a label with | stays whole', () => {
    const t = roadText({ ...far('11:30', 45), label: 'A | B' })
    expect(isRoad(t)).toBe(true)
    expect(busyText(t)).toContain('A | B')
    expect(busyText(t)).toContain('45 دقيقة')
    expect(isRoad(AWAY)).toBe(false)
    expect(isRoad(null)).toBe(false)
  })
})
