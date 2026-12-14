import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { STATUS_NAMES, statusName } from '@/lib/i18n/status'

describe('states on a screen are words, never codes', () => {
  it('every absence, substitute, leave, invoice and payment state has a name in both languages', () => {
    const schema = readFileSync('prisma/schema.prisma', 'utf8').replace(/\r/g, '')
    for (const e of ['AbsenceStatus', 'SubstituteStatus', 'LeaveType', 'ApplicationType', 'InvoiceStatus', 'PaymentStatus', 'PenaltyAssessmentStatus']) {
      const body = schema.match(new RegExp(`enum ${e} \\{([^}]*)\\}`))![1]
      for (const v of body.split('\n').map((l) => l.replace(/\/\/.*/, '').trim()).filter((l) => /^[A-Z_]+/.test(l)).map((l) => l.split(/\s/)[0])) {
        expect(STATUS_NAMES[v], `${e}.${v}`).toHaveLength(2)
        expect(STATUS_NAMES[v][1]).toMatch(/[؀-ۿ]/)
      }
    }
  })
  it('an unknown code is shown as plain words', () => {
    expect(statusName('SOME_NEW_STATE')).toBe('some new state')
    expect(statusName(null)).toBe('—')
  })
})
