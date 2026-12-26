import { describe, expect, it } from 'vitest'
import { accountOnly, childListExport, seesAddress, maskPhone, maskStudentPhones, mayReadMedical, phonesHidden } from '@/lib/sensitive/rules'

describe('step 8: sensitive child data rules', () => {
  it('hides a phone but keeps its start and end', () => {
    expect(maskPhone('01012345678')).toBe('010•••••678')
    expect(maskPhone('+201012345678')).toBe('+201••••••678')
    expect(maskPhone('0101 234 5678')).toBe('010•••••678')
    expect(maskPhone('12345')).toBe('•••••')
    expect(maskPhone(null)).toBeNull()
    expect(maskPhone('')).toBe('')
  })

  it('only the people who run the place see full numbers', () => {
    expect(phonesHidden('SUPER_ADMIN')).toBe(false)
    expect(phonesHidden('ADMIN')).toBe(false)
    expect(phonesHidden('BRANCH_MANAGER')).toBe(false)
    expect(phonesHidden('SECRETARY')).toBe(true)
    expect(phonesHidden('ACCOUNTANT')).toBe(true)
    expect(phonesHidden(undefined)).toBe(true)
  })

  it('medical notes: management and instructors only (not the front desk, marketing or parents)', () => {
    expect(mayReadMedical('SECRETARY')).toBe(true) // owner 25/12: the front desk too (S2664)
    expect(mayReadMedical('TEACHER')).toBe(true)
    expect(mayReadMedical('MARKETING')).toBe(false)
    expect(mayReadMedical('PARENT')).toBe(false)
  })

  it('masks the phone fields of a student row only', () => {
    const r = maskStudentPhones({ id: 's1', firstName: 'Yousef', fatherPhoneNumber: '01012345678', motherPhoneNumber: null, phoneNumber: '01122223333', emergencyContact: '01233334444' })
    expect(r).toEqual({ id: 's1', firstName: 'Yousef', fatherPhoneNumber: '010•••••678', motherPhoneNumber: null, phoneNumber: '011•••••333', emergencyContact: '012•••••444' })
  })
})

describe('S2667 home address and lists of children', () => {
  it('address: management, the desk and the family only', () => {
    expect(['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'STUDENT'].every(seesAddress)).toBe(true)
    expect(['TEACHER', 'ACCOUNTANT', 'MARKETING', null].some(seesAddress)).toBe(false)
  })
  it('file: instructor nothing, accountant name + group + account', () => {
    expect(['ADMIN', 'SECRETARY', 'ACCOUNTANT', 'TEACHER'].map(childListExport)).toEqual(['FULL', 'FULL', 'ACCOUNT', 'NONE'])
    expect(accountOnly({ firstName: 'Omar', group: 'A', dueAmount: 5, address: 'x', phoneNumber: '1', guardianPhone: '2', dateOfBirth: 'd', medicalNotes: 'm' })).toEqual({ firstName: 'Omar', group: 'A', dueAmount: 5 })
  })
})
