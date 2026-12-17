import { describe, expect, it } from 'vitest'
import { accountLabel } from '@/lib/activity/account-label'

describe('accountLabel (recent activity, 17/12)', () => {
  it('a family account shows its mobile', () => expect(accountLabel('guardian_01299990701@technova.local')).toBe('01299990701'))
  it('a student account shows the registration number', () => expect(accountLabel('tn20260067@students.technova.local')).toBe('TN/2026/0067'))
  it('anything else keeps the e-mail', () => expect(accountLabel('maha@technova-egypt.com')).toBe('maha@technova-egypt.com'))
})
