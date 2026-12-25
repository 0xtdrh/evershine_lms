import { describe, expect, it } from 'vitest'
import { keepsMedicalNote } from '@/lib/students/medical-write'

describe('S2579: who may save a medical note', () => {
  it('the front desk writes the first note', () => {
    expect(keepsMedicalNote({ stored: null, typed: 'حساسية فول سوداني', mayRead: false })).toBe(true)
    expect(keepsMedicalNote({ stored: ' ', typed: 'Asthma', mayRead: false })).toBe(true)
  })
  it('it never wipes or replaces a note it cannot see', () => {
    expect(keepsMedicalNote({ stored: 'Peanut allergy', typed: '', mayRead: false })).toBe(false)
    expect(keepsMedicalNote({ stored: 'Peanut allergy', typed: 'none', mayRead: false })).toBe(false)
    expect(keepsMedicalNote({ stored: null, typed: '', mayRead: false })).toBe(false)
  })
  it('management and the child’s instructor change it freely', () => {
    expect(keepsMedicalNote({ stored: 'Asthma', typed: '', mayRead: true })).toBe(true)
  })
})
