import { describe, expect, it } from 'vitest'
import { fullest, leftParts, stockLines, taughtParts } from '@/lib/lesson-plan/links-rules'
import { planSchema } from '@/lib/lesson-plan/rules'

const plan = planSchema.parse({
  parts: [
    { id: 'a', type: 'HOOK', title: 'سؤال', minutes: 5, need: 'OPTIONAL', script: 'SECRET', teacher: 'SECRET', mistakes: 'SECRET' },
    { id: 'b', type: 'LEARN', title: 'شرح', minutes: 10, need: 'SHOULD', steps: 'not a team part' },
    { id: 'c', type: 'BUILD', title: '', minutes: 30, need: 'MUST', student: 'ابنوا الروبوت', steps: '1', code: 'x', blockIds: ['k1'] },
    { id: 'd', type: 'SHOW', title: 'عرض', minutes: 5, need: 'OPTIONAL' },
  ],
})
const log = (partId: string, status: string, reason: string | null = null) => ({ partId, status, reason })

describe('S2748: what the family reads', () => {
  const t = taughtParts(plan, [log('c', 'DONE'), log('a', 'DONE'), log('b', 'SKIPPED', 'TIME'), log('x1', 'ADDED'), log('d', 'RUNNING')])
  it('only what was finished, in the order of the plan', () => expect(t.map((p) => p.blockIds.length)).toEqual([0, 1]))
  it('never the instructor’s words', () => expect(JSON.stringify(t)).not.toContain('SECRET'))
  it('a part without a title has its kind as a name', () => { expect(t[1].title).toBeTruthy(); expect(t[1]).toMatchObject({ student: 'ابنوا الروبوت', steps: '1', code: 'x' }) })
  it('nothing done → nothing said', () => expect(taughtParts(plan, [log('a', 'SKIPPED')])).toEqual([]))
})
describe('S2748: whoever teaches next', () => {
  it('sees what was not done and why', () => expect(leftParts(plan, [log('a', 'DONE'), log('b', 'SKIPPED', 'TIME'), log('c', 'DONE')]).map((x) => [x.title, x.reason])).toEqual([['شرح', 'TIME'], ['عرض', null]]))
  it('two live lessons on one day: the fuller one', () => { expect(fullest([{ done: 1, n: 1 }, { done: 3, n: 2 }, { done: 3, n: 3 }])).toMatchObject({ n: 2 }); expect(fullest([{ done: 0 }])).toBeNull() })
})
describe('S2748: the materials against the shelf', () => {
  const store = [{ nameAr: 'لمبة  LED', nameEn: 'LED', have: 3 }, { nameAr: 'بطارية', nameEn: '', have: 10 }]
  it('says what is short, matches both names, and never calls an unknown item missing', () => {
    expect(stockLines([{ item: 'led', count: 8 }, { item: 'بطاريه', count: 4 }, { item: 'مقص', count: 2 }], store)).toEqual([
      { item: 'led', count: 8, have: 3, short: 5 }, { item: 'بطاريه', count: 4, have: 10, short: 0 }, { item: 'مقص', count: 2, have: null, short: 0 },
    ])
  })
})
describe('old plans', () => it('a plan written before the marks were tied to parts still reads', () => expect(plan.parts[0].markKeys).toEqual([])))
