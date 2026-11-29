import { describe, expect, it } from 'vitest'
import { canAddParent, otherRole, parentRole, samePhone } from '@/lib/family/co-parent-rules'

describe('X02 second parent rules', () => {
  it('reads the role from English or Arabic', () => {
    expect(parentRole('Father')).toBe('FATHER')
    expect(parentRole('الأم')).toBe('MOTHER')
    expect(parentRole('Guardian')).toBe('OTHER')
    expect(parentRole(null)).toBe('OTHER')
  })

  it('the invited parent takes the other role; a plain guardian must choose', () => {
    expect(otherRole('MOTHER')).toBe('FATHER')
    expect(otherRole('FATHER')).toBe('MOTHER')
    expect(otherRole('OTHER')).toBeNull()
  })

  it('one mother and one father per child, never a third account', () => {
    const mom = { id: 'm', relationship: 'Mother' }
    expect(canAddParent([mom], 'FATHER').ok).toBe(true)
    expect(canAddParent([mom], 'MOTHER')).toMatchObject({ ok: false, code: 'ROLE_TAKEN' })
    expect(canAddParent([mom, { id: 'g', relationship: 'Guardian' }], 'FATHER')).toMatchObject({ ok: false, code: 'FULL' })
    expect(canAddParent([mom], 'MOTHER', 'm')).toMatchObject({ ok: false, code: 'ALREADY_LINKED' })
  })

  it('compares mobiles written in any form', () => {
    expect(samePhone('01012345678', '+201012345678')).toBe(true)
    expect(samePhone('٠١٠١٢٣٤٥٦٧٨', '1012345678')).toBe(true)
    expect(samePhone('01012345678', '01112345678')).toBe(false)
  })
})
