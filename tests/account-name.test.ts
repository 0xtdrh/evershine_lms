import { describe, it, expect } from 'vitest'
import { accountName } from '@/lib/staff/account-name'

describe('accountName: names only on screens (owner rule)', () => {
  it('shows the name, never an e-mail', () => {
    expect(accountName({ displayName: ' Maha Ali ' })).toBe('Maha Ali')
    expect(accountName({ displayName: null })).toBe('الإدارة')
    expect(accountName({ displayName: 'admin@school.com' })).toBe('الإدارة')
    expect(accountName({ displayName: '' }, '—')).toBe('—')
  })
})
