import { describe, expect, it } from 'vitest'
import { buildFamilyRules, type FamilyRulesInput } from '@/lib/rules/family-rules'

const base: FamilyRulesInput = {
  requests: { allowMidCycle: false, allowRefund: false, freezeMaxDays: 60, freezePerYear: 2, adultAge: 18, reminderDays: 3, graceDays: 7 },
  renewal: { sessionsBefore: 2 },
  wallet: { paymobFeePercent: 0, paymobFeeFixed: 0, hasWithdrawFees: false, lowBalanceDays: 3 },
  homework: { late: 'MARK_LATE', latePenaltyPct: 0, resubmit: true, maxAttempts: 2, excuseExtensionDays: 7, parentCanSubmit: true, showAnswers: 'AFTER_DUE' },
  videos: { deviceLimit: 2 },
  fees: { payFirst: 'FEES' },
  referral: { rewardEnabled: false, rewardAmount: 100, welcomeEnabled: false },
  complaints: { replyHours: 24, autoCloseDays: 3 },
  groupPolicy: { entry: 'NOW', minStudents: null, nextMonthKeepDays: 7 },
  excuse: { autoApprove: false, daysAfter: 2 },
  online: { parentJoinsUntilAge: 8 },
  schools: { familyMode: 'LIST' },
}
const all = (i: FamilyRulesInput) => buildFamilyRules(i).flatMap((s) => s.lines.map((l) => l.ar)).join('\n')

describe('«قواعدي» general rules follow the settings', () => {
  it('has the main sections', () => {
    const keys = buildFamilyRules(base).map((s) => s.key)
    for (const k of ['join', 'money', 'renewal', 'absence', 'freeze', 'learning', 'progress', 'account', 'complaints', 'privacy']) expect(keys).toContain(k)
    expect(keys).not.toContain('referral') // switched off
  })

  it('freeze / refund sentences change with the settings', () => {
    expect(all(base)).toContain('من آخر الشهر المدفوع')
    expect(all(base)).toContain('مش بترجع')
    const open = all({ ...base, requests: { ...base.requests, allowMidCycle: true, allowRefund: true, freezeMaxDays: 30 } })
    expect(open).toContain('في نص الشهر المدفوع')
    expect(open).toContain('بترجع المحفظة')
    expect(open).toContain('أطول تجميد 30 يوم')
  })

  it('entry after payment, minimum to start, homework closed, referral on', () => {
    const t = all({ ...base, groupPolicy: { entry: 'AFTER_PAYMENT', minStudents: 4, nextMonthKeepDays: 5 }, homework: { ...base.homework, late: 'CLOSED' }, referral: { rewardEnabled: true, rewardAmount: 150, welcomeEnabled: true } })
    expect(t).toContain('أول ما الفاتورة الأولى تتدفع')
    expect(t).toContain('4 طلاب على الأقل')
    expect(t).toContain('مش بيتقبل بعد آخر معاد')
    expect(t).toContain('150 جنيه')
  })

  it('every line is in both languages', () => {
    for (const s of buildFamilyRules(base)) for (const l of s.lines) { expect(l.en.length).toBeGreaterThan(5); expect(l.ar.length).toBeGreaterThan(5) }
  })
})
