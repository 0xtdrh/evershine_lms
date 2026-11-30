import { describe, expect, it } from 'vitest'
import { countFrame, MOTION } from '@/components/ui/motion'

describe('S109 one set of motions', () => {
  it('the counting number starts, eases out and lands exactly on the value', () => {
    expect(countFrame(0, 120, 0)).toBe(0)
    expect(countFrame(0, 120, 1)).toBe(120)
    expect(countFrame(0, 120, 2)).toBe(120)
    expect(countFrame(0, 120, 0.5)).toBeGreaterThan(60) // eased out: past half at half time
    expect(countFrame(0, 12.5, 1)).toBe(12.5)
    expect(countFrame(40, 10, 1)).toBe(10) // counts down too
  })
  it('one speed scale for the whole system', () => {
    expect(MOTION.fast).toBeLessThan(MOTION.base)
    expect(MOTION.base).toBeLessThan(MOTION.slow)
  })
})
