import { describe, expect, it } from 'vitest'

describe('live class: names taken outside the classroom network (security review 2)', async () => {
  const { outsideRoom, addRoomIp } = await import('@/lib/live/rules')
  it('flags a name taken on another network once the classroom address is known', () => {
    expect(outsideRoom({ viaAccount: false, ip: '41.1.1.1' }, ['156.2.2.2'])).toBe(true)
    expect(outsideRoom({ viaAccount: false, ip: '156.2.2.2' }, ['156.2.2.2'])).toBe(false)
  })
  it('never flags an account join, an unknown address, or before the classroom is known', () => {
    expect(outsideRoom({ viaAccount: true, ip: '41.1.1.1' }, ['156.2.2.2'])).toBe(false)
    expect(outsideRoom({ viaAccount: false, ip: null }, ['156.2.2.2'])).toBe(false)
    expect(outsideRoom({ viaAccount: false, ip: 'unknown' }, ['156.2.2.2'])).toBe(false)
    expect(outsideRoom({ viaAccount: false, ip: '41.1.1.1' }, [])).toBe(false)
  })
  it('keeps the last 5 classroom addresses, only writing when new', () => {
    expect(addRoomIp(null, '1.1.1.1')).toEqual(['1.1.1.1'])
    expect(addRoomIp(['1.1.1.1'], '1.1.1.1')).toBeNull()
    expect(addRoomIp(['1.1.1.1'], 'unknown')).toBeNull()
    expect(addRoomIp(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['b', 'c', 'd', 'e', 'f'])
  })
})
