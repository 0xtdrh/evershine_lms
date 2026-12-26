/** Night 25/12: cases from real life (clock, old browser, missing backup, made-up e-mail). */
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { minutesFromDate } from '@/lib/teacher-attendance'
import { typeIsValidNow } from '@/lib/discounts/engine'
import { periodEnd } from '@/lib/fees-extra/rules'
import { isLate } from '@/lib/backup/fresh'
import { realEmails } from '@/lib/email'
import { OLD_BROWSER_SCRIPT } from '@/lib/ui/old-browser'
import { clockWarning, minutesAhead } from '@/lib/ui/phone-clock'
import { toUtcDay } from '@/lib/data-exchange/parse'

describe('Cairo time in winter and summer', () => {
  it('lateness reads the wall clock in Cairo whatever clock the server has', () => {
    expect(minutesFromDate(new Date('2026-01-10T07:30:00Z'))).toBe(9 * 60 + 30)
    expect(minutesFromDate(new Date('2026-07-10T07:30:00Z'))).toBe(10 * 60 + 30)
    expect(minutesFromDate(new Date('2026-07-10T22:15:00Z'))).toBe(75) // after midnight in Cairo
  })
  it('a discount works its whole last day and stops at midnight', () => {
    const t = { isActive: true, validFrom: null, validTo: new Date('2026-07-10T00:00:00Z') }
    expect(typeIsValidNow(t, new Date('2026-07-10T20:59:00Z'))).toBe(true)
    expect(typeIsValidNow(t, new Date('2026-07-10T21:00:00Z'))).toBe(false)
  })
  it('a fee period ends at Cairo midnight, also in summer and in December', () => {
    expect(periodEnd('2026-06', new Date())?.toISOString()).toBe('2026-06-30T21:00:00.000Z')
    expect(periodEnd('2026-12', new Date())?.toISOString()).toBe('2026-12-31T22:00:00.000Z')
    expect(periodEnd('Y:2026', new Date())?.toISOString()).toBe('2026-12-31T22:00:00.000Z')
  })
  it('nobody writes Cairo as a fixed +2 any more', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [] })
    const bad = ['app', 'lib', 'components'].flatMap(files).filter((p) => !/dates[\\/]cairo/.test(p) && /[T0-9`}]\+0[23]:00|Date\.now\(\) \+ 2 \* 3_?600[^)]*\)\.toISOString\(\)\.slice\(0/.test(readFileSync(p, 'utf8')))
    expect(bad).toEqual([])
  })
})

describe('the rest', () => {
  it('12/05 in a staff sheet is 12 May', () => expect(toUtcDay('12/05/2026')?.toISOString().slice(0, 10)).toBe('2026-05-12'))
  it('a night without a backup is seen', () => {
    const now = new Date('2026-12-25T09:00:00Z')
    expect([isLate('2026-12-25T01:00:00Z', now), isLate('2026-12-24T01:00:00Z', now), isLate('nonsense', now)]).toEqual([false, true, true])
  })
  it('made-up addresses never get an e-mail', () => expect(realEmails(['guardian_010@technova.local', 'mum@gmail.com'])).toEqual(['mum@gmail.com']))
  it('the old-browser line is itself old JavaScript, and silent on a new browser', () => {
    expect(OLD_BROWSER_SCRIPT).not.toMatch(/=>|`|\b(let|const)\b/)
    const add = vi.fn()
    new Function('window', 'CSS', 'document', OLD_BROWSER_SCRIPT)({ CSS: 1 }, { supports: () => true }, { addEventListener: add, readyState: 'loading' })
    expect(add).not.toHaveBeenCalled()
    new Function('window', 'CSS', 'document', OLD_BROWSER_SCRIPT)({}, undefined, { addEventListener: add, readyState: 'loading' })
    expect(add).toHaveBeenCalledOnce()
  })
  it('S2519: a device with a wrong clock is told, a few minutes are not', () => {
    const now = Date.parse('2026-12-25T10:00:00Z')
    expect(minutesAhead('Fri, 25 Dec 2026 09:57:00 GMT', now)).toBe(3)
    expect(minutesAhead(null, now)).toBeNull()
    expect(clockWarning(3)).toBeNull()
    expect(clockWarning(1440)?.en).toMatch(/ahead/)
    expect(clockWarning(-60)?.en).toMatch(/behind/)
  })
})
