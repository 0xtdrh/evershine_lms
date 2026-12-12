import { describe, it, expect } from 'vitest'
import { signupAccountSchema } from '@/lib/accounts/rules'

const base = { who: 'SELF', firstName: 'Reem', lastName: 'Ashraf', phone: '01155577788', email: null, password: 'ReemTn2026x9', relationship: null, country: 'Egypt', city: 'hurghada', governorate: 'red-sea', gender: 'FEMALE', agree: true }

describe('B05 (11/12): sign-up refuses a birthday in the future', () => {
  it('a past birthday is fine', () => {
    expect(signupAccountSchema.safeParse({ ...base, dob: '2004-05-10' }).success).toBe(true)
  })
  it('a future birthday is refused on the date field', () => {
    const r = signupAccountSchema.safeParse({ ...base, dob: '2099-01-01' })
    expect(r.success).toBe(false)
    expect(r.success ? [] : r.error.issues.map((i) => i.path.join('.'))).toContain('dob')
  })
})
