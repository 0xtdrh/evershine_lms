import { describe, expect, it } from 'vitest'
import { buildGroupRules, rulesFingerprintText, type GroupRuleInput } from '@/lib/rules/group-rules'

const base = (x: Partial<GroupRuleInput> = {}): GroupRuleInput => ({
  group: { requireFullPaymentToStart: true, partialPaymentCounts: false, installmentsAllowed: false, maxStudents: 8, scheduleSlots: [{ dayOfWeek: 4, time: '17:00' }, { dayOfWeek: 0, time: '17:00' }], unnamedHeadcount: null },
  price: 850, pricingType: 'MONTHLY', sessionsPerCycle: 8,
  refund: { allowed: true, adminFeeType: 'FIXED', adminFeeValue: 50, deductBasis: 'ATTENDED' },
  excuse: { autoApprove: true, daysAfter: 2 },
  written: [],
  ...x,
})

describe('group rules', () => {
  it('automatic rules come from the group settings', () => {
    const r = buildGroupRules(base())
    const en = r.map((x) => x.en).join(' ')
    expect(en).toContain('Sunday 5:00 pm, Thursday 5:00 pm')
    expect(en).toContain('Fee: 850 EGP per month (8 sessions)')
    expect(en).toContain('full fee must be paid before the student starts attending')
    expect(en).toContain('instalments is not allowed')
    expect(en).toContain('At most 8 students')
    expect(en).toContain('administration fee of 50 EGP')
    expect(r.every((x) => x.ar.length > 0)).toBe(true)
  })
  it('no refunds / instalments allowed / review of excuses', () => {
    const en = buildGroupRules(base({ group: { ...base().group, requireFullPaymentToStart: false, partialPaymentCounts: true, installmentsAllowed: true }, refund: { allowed: false, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' }, excuse: { autoApprove: false, daysAfter: 3 } })).map((x) => x.en).join(' ')
    expect(en).toContain('still not paid (even in part)')
    expect(en).toContain('instalments is allowed')
    expect(en).toContain('not refunded')
    expect(en).toContain('reviewed by TechNova')
  })
  it('a class without names has no fee / payment rules', () => {
    const en = buildGroupRules(base({ group: { ...base().group, unnamedHeadcount: 20 } })).map((x) => x.en).join(' ')
    expect(en).not.toContain('Fee:')
    expect(en).not.toContain('instalments')
  })
  it('written rules add up: company, place, level, group', () => {
    const r = buildGroupRules(base({ written: [
      { scope: 'GROUP', textEn: 'Bring the laptop.', textAr: 'هات اللابتوب.', sortOrder: 0 },
      { scope: 'GLOBAL', textEn: 'Be on time.', textAr: 'خليك في المعاد.', sortOrder: 0 },
      { scope: 'LEVEL', textEn: 'Kits stay at the centre.', textAr: 'الكيتات بتفضل في السنتر.', sortOrder: 0 },
    ] }))
    expect(r.filter((x) => x.source !== 'AUTO').map((x) => x.source)).toEqual(['GLOBAL', 'LEVEL', 'GROUP'])
  })
  it('the fingerprint changes when a rule changes', () => {
    expect(rulesFingerprintText(buildGroupRules(base()))).not.toBe(rulesFingerprintText(buildGroupRules(base({ price: 900 }))))
  })
})

describe('C03 (11/12): a recorded course has its own rules', () => {
  it('no times, size, absence or excuse sentences; price for the days', () => {
    const items = buildGroupRules({
      group: { requireFullPaymentToStart: true, partialPaymentCounts: false, installmentsAllowed: false, maxStudents: 1, scheduleSlots: null, unnamedHeadcount: null },
      price: 600, pricingType: 'MONTHLY', sessionsPerCycle: 8,
      refund: { allowed: false, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED' },
      excuse: { autoApprove: true, daysAfter: 2 }, written: [], recorded: { plan: 'SUBSCRIPTION', days: 30 },
    })
    const ar = items.map((x) => x.ar).join(' | ')
    expect(ar).toContain('600 جنيه لمدة 30 يوم')
    expect(ar).not.toMatch(/الغياب|قايمة الانتظار|حصص/)
  })
})

describe('RL02 (12/12): the refund time limit is written to the family', () => {
  it('«only up to N days before the first session» shows when the rule has it', () => {
    const ar = buildGroupRules(base({ refund: { allowed: true, adminFeeType: 'FIXED', adminFeeValue: 0, deductBasis: 'ATTENDED', untilDaysBeforeFirst: 2 } })).map((x) => x.ar).join(' ')
    expect(ar).toContain('الاسترداد بيتطلب بس لحد 2 يومين قبل أول حصة')
  })
  it('no sentence without the limit', () => {
    const en = buildGroupRules(base()).map((x) => x.en).join(' ')
    expect(en).not.toContain('only up to')
  })
})

describe('12/12 (owner): every rule fits the child\'s own group', () => {
  const O2O = { cancelHours: 24, postponesPerMonth: 2, noShowWaitMinutes: 15, noShowLimit: 3 }
  it('One-to-One: no size / waiting list, no group absence or excuse sentences, the fixed time instead of «taken out»', () => {
    const ar = buildGroupRules(base({ group: { ...base().group, maxStudents: 1 }, oneToOne: O2O, oneToOnePlan: 'MONTH' })).map((x) => x.ar).join(' | ')
    expect(ar).not.toMatch(/قايمة الانتظار|عذر الغياب|الغياب بيتحسب من الحصص|يتشال من الجروب|قبل ما الطالب يبدأ يحضر/)
    expect(ar).toContain('الحصص ممكن تتوقف')
    expect(ar).toContain('One-to-One: الحصة بتتأجل')
  })
  it('One-to-One package / per session: the price says what it buys', () => {
    expect(buildGroupRules(base({ oneToOne: O2O, oneToOnePlan: 'PACKAGE', price: 2000 })).map((x) => x.ar).join(' ')).toContain('2000 جنيه للباقة (8 حصص)')
    expect(buildGroupRules(base({ oneToOne: O2O, oneToOnePlan: 'SESSION', price: 300, sessionsPerCycle: 1 })).map((x) => x.en).join(' ')).toContain('300 EGP for 1 session')
  })
  it('online sessions are named, with when the Join button opens', () => {
    const ar = buildGroupRules(base({ group: { ...base().group, scheduleSlots: [{ dayOfWeek: 0, time: '17:00', mode: 'BRANCH' }, { dayOfWeek: 2, time: '18:00', mode: 'ONLINE' }] } })).map((x) => x.ar).join(' | ')
    expect(ar).toContain('الأحد 5:00 م (في الفرع)، الثلاثاء 6:00 م (أونلاين)')
    expect(ar).toContain('بيفتح قبل الحصة بـ 10 دقايق')
    expect(buildGroupRules(base()).map((x) => x.ar).join(' ')).not.toContain('أونلاين')
  })
  it('a whole-level price: «half the sessions of the level», not «the month»', () => {
    const ar = buildGroupRules(base({ pricingType: 'FULL_LEVEL' })).map((x) => x.ar).join(' ')
    expect(ar).toContain('للمستوى كله')
    expect(ar).toContain('بعد نص حصص المستوى')
  })
  it('the group policy decides: after payment with a minimum part, minimum students to start', () => {
    const g = { ...base().group, requireFullPaymentToStart: false, installmentsAllowed: true, partialPaymentCounts: true }
    const ar = buildGroupRules(base({ group: g, policy: { entry: 'AFTER_PAYMENT', minStudents: 4, countPaidOnly: true, minPartPercent: 50 } })).map((x) => x.ar).join(' | ')
    expect(ar).toContain('أول ما يتدفع 50% من الفاتورة')
    expect(ar).toContain('الجروب بيبدأ لما يكمل 4 طلاب دفعوا')
    expect(ar).toContain('(ولو جزء منها)')
    const now = buildGroupRules(base({ group: g, policy: { entry: 'NOW', minStudents: null, countPaidOnly: false, minPartPercent: null } })).map((x) => x.ar).join(' ')
    expect(now).not.toContain('المكان بيتحجز')
  })
  it('no «part is enough» while instalments are not allowed (it could never happen)', () => {
    const ar = buildGroupRules(base({ group: { ...base().group, partialPaymentCounts: true, installmentsAllowed: false } })).map((x) => x.ar).join(' ')
    expect(ar).not.toContain('ولو جزء منها')
    expect(ar).toContain('التقسيط مش مسموح')
  })
  it('a holiday moves the session (every kind with sessions)', () => {
    expect(buildGroupRules(base()).map((x) => x.ar).join(' ')).toContain('الحصة بتتأجل للميعاد اللي بعده')
  })
})
