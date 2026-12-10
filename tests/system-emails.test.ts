import { describe, expect, it } from 'vitest'
import { SYSTEM_EMAILS } from '@/lib/messages/system-emails'
import { checkTemplate, fill } from '@/lib/messages/render'

describe('S489 system e-mails as message templates', () => {
  it('every one passes the template check (known variables, subject, Arabic)', () => {
    for (const t of SYSTEM_EMAILS) {
      expect(checkTemplate({ bodyEn: t.bodyEn ?? '', bodyAr: t.bodyAr ?? '', subjectEn: t.subjectEn, subjectAr: t.subjectAr, channels: t.channels ?? [] }), t.key).toEqual([])
      expect((t.bodyAr ?? '').trim(), t.key).not.toBe('')
    }
  })
  it('never tells a password or a password rule (the old CNIC line is gone)', () => {
    for (const t of SYSTEM_EMAILS) expect(`${t.bodyEn} ${t.bodyAr}`, t.key).not.toMatch(/CNIC|B-Form|password is|الباسورد هو|كلمة السر هي/i)
  })
  it('an empty reason leaves no «Reason:» line', () => {
    const t = SYSTEM_EMAILS.find((x) => x.key === 'ADMISSION_DECLINED')!
    expect(fill(t.bodyAr, { name: 'سارة', reasonAr: '' })).not.toContain('السبب')
    expect(fill(t.bodyAr, { name: 'سارة', reasonAr: '\n\nالسبب: الجروب كامل' })).toContain('الجروب كامل')
  })
})
