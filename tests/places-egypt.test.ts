import { describe, expect, it } from 'vitest'
import { GOVERNORATES, branchesFor, cityKeyFromText, cityLabel, cityOf, validPlace } from '@/lib/places/egypt'

describe('Registration د1: governorates and cities', () => {
  it('every city key is unique and the Red Sea comes first', () => {
    const keys = GOVERNORATES.flatMap((g) => g.cities.map((c) => c.key))
    expect(new Set(keys).size).toBe(keys.length)
    expect(GOVERNORATES[0].key).toBe('red-sea')
    expect(GOVERNORATES[0].cities[0].key).toBe('hurghada')
    expect(GOVERNORATES.length).toBe(27)
  })
  it('a city must sit inside its governorate', () => {
    expect(validPlace('red-sea', 'hurghada')).toBe(true)
    expect(validPlace('cairo', 'hurghada')).toBe(false)
    expect(validPlace('nowhere', 'hurghada')).toBe(false)
    expect(validPlace(null, null)).toBe(false)
  })
  it('labels: a key shows its name, old free text stays as written', () => {
    expect(cityLabel('safaga', true)).toBe('سفاجا')
    expect(cityLabel('safaga', false)).toBe('Safaga')
    expect(cityLabel('Some village', true)).toBe('Some village')
    expect(cityOf('el-quseir')?.governorate.key).toBe('red-sea')
  })
  it('old typed cities are matched to a key', () => {
    expect(cityKeyFromText('الغردقة')).toBe('hurghada')
    expect(cityKeyFromText('Hurghada')).toBe('hurghada')
    expect(cityKeyFromText('غردقة')).toBe('hurghada')
    expect(cityKeyFromText('Atlantis')).toBeNull()
    expect(cityKeyFromText('')).toBeNull()
  })
  it('branches of the family city; none there = not covered', () => {
    const br = [{ id: 'a', governorate: 'red-sea', city: 'hurghada' }, { id: 'b', governorate: null, city: null }, { id: 'c', governorate: 'red-sea', city: 'hurghada' }]
    expect(branchesFor(br, 'hurghada')).toEqual({ inCity: [br[0], br[2]], covered: true })
    expect(branchesFor(br, 'الغردقة').covered).toBe(true)
    expect(branchesFor(br, 'safaga')).toEqual({ inCity: [], covered: false })
    expect(branchesFor(br, null).covered).toBe(false)
  })
})
