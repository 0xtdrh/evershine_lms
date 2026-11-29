import { describe, expect, it } from 'vitest'
import { parseDisplay, resolveDisplay } from '@/lib/lms/display'

const ids = ['a', 'b', 'c', 'd']
describe('S102 how a lesson is shown', () => {
  it('by age when nothing is set: young = one at a time, older = one under the other', () => {
    expect(resolveDisplay({ groupMode: null, session: null, young: true, blockIds: ids })).toMatchObject({ mode: 'STEPS', groups: [['a'], ['b'], ['c'], ['d']], source: 'AGE' })
    expect(resolveDisplay({ groupMode: null, session: null, young: false, blockIds: ids })).toMatchObject({ mode: 'SCROLL', groups: [ids] })
  })
  it('pages: two items together, then the next; items without a page go last', () => {
    const s = parseDisplay({ mode: 'PAGES', stepGate: true, pages: { a: 1, b: 1, c: 2 } })
    expect(resolveDisplay({ groupMode: null, session: s, young: false, blockIds: ids })).toMatchObject({ mode: 'PAGES', stepGate: true, groups: [['a', 'b'], ['c', 'd']], source: 'SESSION' })
  })
  it('the group (instructor) overrides the session', () => {
    const s = parseDisplay({ mode: 'PAGES', pages: { a: 1 } })
    expect(resolveDisplay({ groupMode: 'SCROLL', session: s, young: true, blockIds: ids })).toMatchObject({ mode: 'SCROLL', source: 'GROUP' })
  })
  it('bad settings are ignored', () => {
    expect(parseDisplay({ mode: 'X' })).toBeNull()
    expect(parseDisplay({ mode: 'PAGES', pages: { a: 999, b: 'x' } })!.pages).toEqual({})
  })
})
