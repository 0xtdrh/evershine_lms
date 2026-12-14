import { describe, expect, it } from 'vitest'
import { errors } from '@/lib/api-response'
import { isTooLong, noteTooLong } from '@/lib/month-close/refusal'

/** Final test 14/12: a text longer than its box answered «unexpected error». */
describe('a text longer than its box', () => {
  it('is recognised from the database refusal', () => {
    expect([{ code: 'P2000' }, { code: 'P2020' }, { code: 'P2002' }, null, new Error('x')].map(isTooLong)).toEqual([true, true, false, false, false])
  })
  it('answers 400 with the reason in both languages, once', async () => {
    noteTooLong()
    const r = errors.internal()
    expect(r.status).toBe(400)
    expect((await r.json() as { error: { message: string } }).error.message).toMatch(/too long.*أطول من المسموح/)
    expect(errors.internal().status).toBe(500)
  })
})
