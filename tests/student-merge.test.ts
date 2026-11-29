import { describe, expect, it } from 'vitest'
import { fillFromCopy, findPairs, isMoneyTable, pairKey, suggestKeep, type MergeCandidate } from '@/lib/students/merge-rules'

const c = (id: string, first: string, last: string, opts: Partial<MergeCandidate> = {}): MergeCandidate => ({
  id, firstName: first, lastName: last, registrationNumber: `TN/2026/${id}`, dateOfBirth: null, phones: [], createdAt: '2026-01-01', ...opts,
})

describe('X01 merge rules', () => {
  it('finds the same child registered by the mother and the father (other spelling, other phone, same birth date)', () => {
    const rows = [
      c('1', 'يوسف', 'أحمد', { dateOfBirth: '2018-03-02', phones: ['01011111111'] }),
      c('2', 'يوسف', 'احمد', { dateOfBirth: '2018-03-02', phones: ['01222222222'] }),
    ]
    const p = findPairs(rows)
    expect(p).toHaveLength(1)
    expect(p[0].level).toBe('SURE')
  })

  it('never pairs brothers (same parent phone, other first name) and skips pairs marked «not the same»', () => {
    const rows = [c('1', 'يوسف', 'أحمد', { phones: ['01011111111'] }), c('2', 'مريم', 'أحمد', { phones: ['01011111111'] }), c('3', 'يوسف', 'أحمد', { phones: ['01011111111'] })]
    expect(findPairs(rows).map((p) => p.key)).toEqual([pairKey('1', '3')])
    expect(findPairs(rows, new Set([pairKey('3', '1')]))).toHaveLength(0)
  })

  it('keeps the record with more history, else the older one', () => {
    const a = c('a', 'x', 'y', { createdAt: '2026-05-01', weight: 3 })
    const b = c('b', 'x', 'y', { createdAt: '2026-01-01', weight: 0 })
    expect(suggestKeep(a, b).keep.id).toBe('a')
    expect(suggestKeep({ ...a, weight: 0 }, b).keep.id).toBe('b')
  })

  it('fills only empty fields of the kept record, never numbers or the account', () => {
    const keep = { id: 'k', userId: 'u1', registrationNumber: 'R1', schoolName: null, phoneNumber: '010', medicalNotes: '' }
    const dup = { id: 'd', userId: 'u2', registrationNumber: 'R2', schoolName: 'النيل', phoneNumber: '011', medicalNotes: 'ربو', guardians: [] }
    expect(fillFromCopy(keep, dup)).toEqual({ schoolName: 'النيل', medicalNotes: 'ربو' })
  })

  it('treats money tables as never-drop', () => {
    expect(isMoneyTable('FeePayment')).toBe(true)
    expect(isMoneyTable('feeinvoice')).toBe(true)
    expect(isMoneyTable('Attendance')).toBe(false)
  })
})
