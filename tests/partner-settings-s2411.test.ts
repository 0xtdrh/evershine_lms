import { describe, expect, it } from 'vitest'
import { commitmentOf, median } from '@/lib/partners/commitment'
import { attendanceMessage, cleanCompany, substituteMessage, termRange, cleanLayer, DEFAULT_PREFS, endsTerm, monthMessage, reportMonthOf, reportWindow, resolvePrefs, sourceOf, worthSending } from '@/lib/partners/settings-rules'
import { cleanSwitches } from '@/lib/partner-portal/rules'

describe('S2411 partner settings layers (owner 24/12)', () => {
  const company = cleanCompany({ company: { reports: { sendDay: 3 } }, kinds: { NURSERY: { reports: { term: false, whatsapp: false } }, BAD: { reports: { term: false } } } })

  it('default < company < kind < partner; a missing key follows the layer under it', () => {
    expect(resolvePrefs(cleanCompany(null), 'SCHOOL', null).reports).toEqual(DEFAULT_PREFS.reports)
    // S556: a school starts with the next-morning attendance sheet, a centre with none, a nursery right after the session
    expect(resolvePrefs(cleanCompany(null), 'SCHOOL', null).attendance.mode).toBe('NEXT_MORNING')
    expect(resolvePrefs(cleanCompany(null), 'CENTER', null).attendance.mode).toBe('OFF')
    expect(resolvePrefs(cleanCompany({ company: { attendance: { mode: 'OFF' } } }), 'NURSERY', null).attendance.mode).toBe('OFF')
    const school = resolvePrefs(company, 'SCHOOL', {})
    expect(school.reports.sendDay).toBe(3)
    expect(school.reports.term).toBe(true)
    const nursery = resolvePrefs(company, 'NURSERY', { reports: { whatsapp: true } })
    expect(nursery.reports).toMatchObject({ sendDay: 3, term: false, whatsapp: true })
    expect(company.kinds).not.toHaveProperty('BAD')
  })

  it('wrong values are dropped, never turned into a default that hides the layer under it', () => {
    expect(cleanLayer({ reports: { sendDay: 40, monthly: 'yes', termEndMonths: [0, 6, 6, 13, '1'] }, attendance: { mode: 'SOMETIMES', names: false } })).toEqual({ reports: { termEndMonths: [1, 6] }, attendance: { names: false } })
    expect(cleanLayer({ reports: {} })).toEqual({})
    expect(cleanLayer(null)).toEqual({})
  })

  it('says where each choice comes from', () => {
    expect(sourceOf(company, 'NURSERY', { reports: { whatsapp: true } }, 'reports', 'whatsapp')).toBe('PARTNER')
    expect(sourceOf(company, 'NURSERY', {}, 'reports', 'term')).toBe('KIND')
    expect(sourceOf(company, 'NURSERY', {}, 'reports', 'sendDay')).toBe('COMPANY')
    expect(sourceOf(company, 'NURSERY', {}, 'reports', 'monthly')).toBe('DEFAULT')
    expect(sourceOf(company, 'NURSERY', {}, 'attendance', 'mode')).toBe('PRESET')
    expect(sourceOf(company, 'CENTER', {}, 'attendance', 'mode')).toBe('DEFAULT')
  })

  it('the partner layer lives inside the portal switches and survives their cleaning', () => {
    const sw = cleanSwitches({ noNames: true, reports: { monthly: false, junk: 1 } })
    expect(sw.noNames).toBe(true)
    expect(sw.reports).toEqual({ monthly: false })
    expect(cleanSwitches({ noNames: true })).not.toHaveProperty('reports')
  })
})

describe('S2405 + S2413 the month message', () => {
  const p = DEFAULT_PREFS.reports
  it('goes from sendDay to day 10, about the month before', () => {
    expect(reportWindow('2027-02-01', p)).toBe(true)
    expect(reportWindow('2027-02-11', p)).toBe(false)
    expect(reportWindow('2027-02-02', { ...p, sendDay: 3 })).toBe(false)
    expect(reportWindow('2027-02-05', { ...p, monthly: false })).toBe(false)
    expect(reportMonthOf('2027-01-03')).toBe('2026-12')
    expect(reportMonthOf('2027-07-01')).toBe('2027-06')
  })
  it('a month in termEndMonths also carries the term report', () => {
    expect(endsTerm('2027-01', p)).toBe(true)
    expect(endsTerm('2027-03', p)).toBe(false)
    expect(endsTerm('2027-06', { ...p, term: false })).toBe(false)
  })
  it('nothing to send without sessions and without a statement', () => {
    expect(worthSending(0, 0)).toBe(false)
    expect(worthSending(0, 1)).toBe(true)
    expect(worthSending(2, 0)).toBe(true)
  })
  it('ONE message: numbers + term + statement, Arabic counts keep the number', () => {
    const m = monthMessage('2027-01', { students: 2, sessionsHeld: 8, attendancePct: 91, certificates: 0, groups: 1 }, [{ number: 'TN-PST-2027-00001', reviewUntil: 'الأحد 7 فبراير' }], true)
    expect(m.titleAr).toBe('تقرير الترم والشهر: يناير 2027')
    expect(m.messageAr).toContain('2 طفلين')
    expect(m.messageAr).toContain('8 حصص')
    expect(m.messageAr).toContain('الحضور 91%')
    expect(m.messageAr).toContain('TN-PST-2027-00001')
    expect(m.messageAr).toContain('تقرير الترم جاهز')
    expect(m.message).toContain('Statement TN-PST-2027-00001')
    const only = monthMessage('2027-03', null, [{ number: 'TN-PST-2027-00009', reviewUntil: null }], false)
    expect(only.titleAr).toBe('كشف حساب مارس 2027')
  })
})

describe('S2406 the attendance sheet message', () => {
  it('came / of / late / absent names, Arabic counts keep the number', () => {
    const m = attendanceMessage({ group: 'Robotics A', day: '2027-01-10', dayAr: 'الأحد 10 يناير', present: 8, late: 1, total: 11, absentNames: ['سارة', 'عمر'] })
    expect(m.messageAr).toContain('حضر 9 من 11 طفل (82%)')
    expect(m.messageAr).toContain('1 متأخر')
    expect(m.messageAr).toContain('2 غياب')
    expect(m.messageAr).toContain('غاب: سارة، عمر')
    expect(m.message).toContain('Came 9 of 11 (82%)')
  })
  it('without names: numbers only', () => {
    const m = attendanceMessage({ group: 'G', day: '2027-01-10', dayAr: 'x', present: 2, late: 0, total: 2, absentNames: null })
    expect(m.messageAr).not.toContain('غاب:')
    expect(m.messageAr).toContain('2 طفلين')
  })
})

describe('S2408 the term range', () => {
  it('ends with the next month that ends a term', () => {
    expect(termRange('2026-12-24', [1, 6])).toEqual({ from: '2026-12-24', to: '2027-01-31' })
    expect(termRange('2027-02-10', [1, 6])).toEqual({ from: '2027-02-10', to: '2027-06-30' })
    expect(termRange('2027-06-02', [1, 6])).toEqual({ from: '2027-06-02', to: '2027-06-30' })
  })
  it('no term months: 4 months', () => {
    expect(termRange('2027-11-05', [])).toEqual({ from: '2027-11-05', to: '2028-02-29' })
  })
})

describe('S2425 substitute notice', () => {
  it('names the trainer only when given, keeps time and day', () => {
    const m = substituteMessage('Robotics A', '2027-01-10', 'الأحد 10 يناير', '10:00', null)
    expect(m.messageAr).toBe('حصة Robotics A يوم الأحد 10 يناير الساعة 10:00 هيديها مدرب تاني من TechNova. نفس الميعاد ونفس المكان.')
    expect(substituteMessage('G', 'd', 'د', null, 'Omar').message).toContain('(Omar)')
    expect(resolvePrefs(cleanCompany(null), 'SCHOOL', null).notices).toEqual({ substitute: true, substituteName: true, whatsapp: true })
  })
})

describe('S2410 their logo', () => {
  it('schools and nurseries start with their logo on certificates; others do not; reports always unless switched off', () => {
    expect(resolvePrefs(cleanCompany(null), 'SCHOOL', null).branding).toEqual({ certificates: true, reports: true, forms: true })
    expect(resolvePrefs(cleanCompany(null), 'CENTER', null).branding).toEqual({ certificates: false, reports: true, forms: true })
    expect(resolvePrefs(cleanCompany(null), 'SCHOOL', { branding: { certificates: false } }).branding.certificates).toBe(false)
  })
})

describe('S2424 commitment', () => {
  const base = { held: 0, missed: 0, cancelledByUs: 0, cancelledByPartner: 0, ownInstructor: 0, taughtKnown: 0, substitutes: 0, replyHours: [] as number[], openRequests: 0 }
  it('partner cancellations are not ours; kept = held ÷ (held + missed + ours)', () => {
    const c = commitmentOf({ ...base, held: 38, missed: 1, cancelledByUs: 1, cancelledByPartner: 5, ownInstructor: 36, taughtKnown: 38, replyHours: [2, 30, 5] })
    expect(c.keptPct).toBe(95)
    expect(c.tone).toBe('good')
    expect(c.sameInstructorPct).toBe(95)
    expect(c.replyMedianHours).toBe(5)
  })
  it('nothing due = no number, no colour', () => {
    expect(commitmentOf(base)).toMatchObject({ keptPct: null, sameInstructorPct: null, replyMedianHours: null, tone: 'none' })
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(commitmentOf({ ...base, held: 8, missed: 2 }).tone).toBe('bad')
  })
})
