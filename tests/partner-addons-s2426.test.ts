import { describe, expect, it } from 'vitest'
import { addonTotal, catalogFor, cleanCatalog, nextState } from '@/lib/partners/addons-rules'
import { screensFor } from '@/lib/partner-portal/rules'

describe('S2426 partner extras (owner 24/12)', () => {
  const cat = cleanCatalog([
    { key: 'ws', kind: 'WORKSHOP', nameAr: 'ورشة روبوت', price: 150, unit: 'PER_CHILD', partnerKinds: ['SCHOOL'] },
    { key: 'kit', kind: 'KIT', name: 'Kit', price: '900', unit: 'PER_ITEM' },
    { key: 'ws', kind: 'WORKSHOP', name: 'dup', price: 1, unit: 'ONCE' },
    { key: 'x', kind: 'NOPE', name: 'bad', price: 1, unit: 'ONCE' },
    { key: 'y', kind: 'OTHER', name: 'no price', unit: 'ONCE' },
    { key: 'off', kind: 'OTHER', name: 'Off', price: 1, unit: 'ONCE', active: false },
  ])
  it('the catalog is cleaned: unknown kinds / no price / duplicate keys dropped, names filled both ways', () => {
    expect(cat.map((a) => a.key)).toEqual(['ws', 'kit', 'off'])
    expect(cat[0]).toMatchObject({ name: 'ورشة روبوت', nameAr: 'ورشة روبوت', price: 150 })
    expect(cat[1].price).toBe(900)
  })
  it('each kind of partner sees its own extras; switched-off ones are hidden', () => {
    expect(catalogFor(cat, 'SCHOOL').map((a) => a.key)).toEqual(['ws', 'kit'])
    expect(catalogFor(cat, 'NURSERY').map((a) => a.key)).toEqual(['kit'])
  })
  it('the total is price × number (at least one)', () => {
    expect(addonTotal(150, 20)).toBe(3000)
    expect(addonTotal(99.5, 0)).toBe(99.5)
  })
  it('the steps: staff quote / refuse / done; the manager agrees; a coordinator cannot; cancel only before agreeing', () => {
    expect(nextState('REQUESTED', 'quote', 'STAFF')).toBe('QUOTED')
    expect(nextState('QUOTED', 'quote', 'STAFF')).toBe('QUOTED')
    expect(nextState('ACCEPTED', 'refuse', 'STAFF')).toMatch(/not possible/)
    expect(nextState('ACCEPTED', 'done', 'STAFF')).toBe('DONE')
    expect(nextState('QUOTED', 'accept', 'MANAGER')).toBe('ACCEPTED')
    expect(nextState('QUOTED', 'accept', 'COORDINATOR')).toMatch(/Only the manager/)
    expect(nextState('REQUESTED', 'accept', 'MANAGER')).toMatch(/no price/)
    expect(nextState('QUOTED', 'cancel', 'COORDINATOR')).toBe('CANCELLED')
    expect(nextState('ACCEPTED', 'cancel', 'MANAGER')).toMatch(/cannot be cancelled/)
  })
  it('the portal gets «Extras» only when something is offered, never for a viewer', () => {
    expect(screensFor(['HOSTING'], 'MANAGER', { addons: true })).toContain('extras')
    expect(screensFor(['HOSTING'], 'MANAGER', {})).not.toContain('extras')
    expect(screensFor(['HOSTING'], 'VIEWER', { addons: true })).not.toContain('extras')
  })
})
