import { describe, expect, it } from 'vitest'
import {
  autoApproveDay, autoStatementDay, blockSuggested, cleanMoney, DEFAULT_MONEY, lateDays, lineForPartner, objectionProblem, partnerSees, portalState, previousMonth, proofProblem, remindDue,
  seesMoney, sideOf,
} from '@/lib/partner-portal/money-rules'
import { screensFor } from '@/lib/partner-portal/rules'

describe('partners B2: money rules', () => {
  it('settings: defaults, and nonsense falls back', () => {
    expect(cleanMoney(null)).toEqual(DEFAULT_MONEY)
    expect(cleanMoney({ autoApproveDays: 0, lateRemindDays: 999, blockAfterDays: 'x', autoStatements: false, autoShare: 'yes' })).toEqual({ ...DEFAULT_MONEY, autoStatements: false, autoShare: false })
    expect(cleanMoney({ autoApproveDays: 3, blockAfterDays: 45 })).toMatchObject({ autoApproveDays: 3, blockAfterDays: 45 })
  })
  it('the day a shared statement approves itself', () => {
    expect(autoApproveDay('2026-12-29', DEFAULT_MONEY)).toBe('2027-01-03')
  })
  it('last month, also over the year', () => {
    expect(previousMonth('2027-01-03')).toEqual({ from: '2026-12-01', to: '2026-12-31', ym: '2026-12' })
    expect(previousMonth('2028-03-01')).toEqual({ from: '2028-02-01', to: '2028-02-29', ym: '2028-02' })
    expect(autoStatementDay('2026-12-10')).toBe(true)
    expect(autoStatementDay('2026-12-11')).toBe(false)
  })
  it('what the partner sees', () => {
    expect(partnerSees({ status: 'DRAFT', sharedAt: null })).toBe(false)
    expect(partnerSees({ status: 'DRAFT', sharedAt: new Date() })).toBe(true)
    expect(partnerSees({ status: 'APPROVED', sharedAt: null })).toBe(true)
    expect(partnerSees({ status: 'CANCELLED', sharedAt: new Date() })).toBe(false)
    expect(portalState('DRAFT', false)).toBe('REVIEW')
    expect(portalState('DRAFT', true)).toBe('OBJECTED')
    expect(portalState('PARTIAL', false)).toBe('PARTLY')
    expect(portalState('CARRIED', false)).toBe('MOVED')
  })
  it('never a minus sign: our side turned into the partner words', () => {
    expect(sideOf(1200)).toEqual({ who: 'YOU_PAY', amount: 1200 })
    expect(sideOf(-350.5)).toEqual({ who: 'YOU_GET', amount: 350.5 })
    expect(sideOf(0.004)).toEqual({ who: 'EVEN', amount: 0 })
    expect(lineForPartner({ label: 'Share', labelAr: 'نسبة', quantity: 10, rate: 30, amount: -300, payer: 'TECHNOVA' })).toMatchObject({ ar: 'نسبة', amount: 300, youPay: false })
    expect(lineForPartner({ label: 'Kits', amount: 200, payer: 'PARTNER' })).toMatchObject({ ar: 'Kits', youPay: true, quantity: null })
  })
  it('objection: only on a shared draft, once, with words', () => {
    expect(objectionProblem('DRAFT', true, false, 'the number of sessions is wrong')).toBeNull()
    expect(objectionProblem('APPROVED', true, false, 'too late now')).toMatch(/approved/)
    expect(objectionProblem('DRAFT', false, false, 'not shared with me')).not.toBeNull()
    expect(objectionProblem('DRAFT', true, true, 'again and again')).toMatch(/already/)
    expect(objectionProblem('DRAFT', true, false, ' no ')).toMatch(/Write/)
  })
  it('transfer picture: open statement, the partner owes, never above the rest', () => {
    const ok = { amount: 500, method: 'InstaPay', paidOn: '2026-12-10' }
    expect(proofProblem('APPROVED', 1000, ok, '2026-12-11', 0)).toBeNull()
    expect(proofProblem('PARTIAL', 500, ok, '2026-12-11', 0)).toBeNull()
    expect(proofProblem('DRAFT', 1000, ok, '2026-12-11', 0)).toMatch(/not approved/)
    expect(proofProblem('PAID', 0, ok, '2026-12-11', 0)).toMatch(/closed/)
    expect(proofProblem('APPROVED', -1000, ok, '2026-12-11', 0)).toMatch(/Nothing is due/)
    expect(proofProblem('APPROVED', 1000, { ...ok, amount: 1000.5 }, '2026-12-11', 0)).toMatch(/More than/)
    expect(proofProblem('APPROVED', 1000, ok, '2026-12-11', 600)).toMatch(/More than the rest \(400\)/)
    expect(proofProblem('APPROVED', 1000, { ...ok, amount: -5 }, '2026-12-11', 0)).toMatch(/amount/)
    expect(proofProblem('APPROVED', 1000, { ...ok, paidOn: '2026-12-12' }, '2026-12-11', 0)).toMatch(/future/)
    expect(proofProblem('APPROVED', 1000, { ...ok, paidOn: '2026-08-01' }, '2026-12-11', 0)).toMatch(/old/)
    expect(proofProblem('APPROVED', 1000, { ...ok, paidOn: '12/10/2026' }, '2026-12-11', 0)).toMatch(/day/)
    expect(proofProblem('APPROVED', 1000, { ...ok, method: '' }, '2026-12-11', 0)).toMatch(/how/)
  })
  it('late: only money the partner owes, reminders every 7 days, the owner is asked after 30', () => {
    expect(lateDays('2026-12-01', 800, '2026-12-11')).toBe(10)
    expect(lateDays('2026-12-01', -800, '2026-12-11')).toBe(0)
    expect(lateDays(null, 800, '2026-12-11')).toBe(0)
    expect(remindDue(6, null, '2026-12-11', DEFAULT_MONEY)).toBe(false)
    expect(remindDue(7, null, '2026-12-11', DEFAULT_MONEY)).toBe(true)
    expect(remindDue(12, '2026-12-08', '2026-12-11', DEFAULT_MONEY)).toBe(false)
    expect(remindDue(20, '2026-12-04', '2026-12-11', DEFAULT_MONEY)).toBe(true)
    expect(blockSuggested(29, DEFAULT_MONEY)).toBe(false)
    expect(blockSuggested(30, DEFAULT_MONEY)).toBe(true)
  })
  it('the money screen: the manager of a body that has statements — nobody else', () => {
    expect(seesMoney('MANAGER', true)).toBe(true)
    expect(seesMoney('COORDINATOR', true)).toBe(false)
    expect(seesMoney('VIEWER', true)).toBe(false)
    expect(seesMoney('MANAGER', false)).toBe(false)
    expect(screensFor(['HOSTING'], 'MANAGER', { money: true })).toEqual(['home', 'groups', 'today', 'requests', 'register', 'money', 'reports', 'people', 'start'])
    expect(screensFor(['HOSTING'], 'COORDINATOR', { money: true })).not.toContain('money')
    expect(screensFor(['HOSTING'], 'MANAGER')).not.toContain('money')
  })
})
