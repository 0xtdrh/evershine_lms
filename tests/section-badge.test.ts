import { describe, expect, it } from 'vitest'
import { sectionBadge } from '@/lib/notifications/module-map'

describe('the number of a menu section', () => {
  const badge = (n: string) => (n === 'Approvals' ? 17 : ['Fees', 'Fee Collection', 'Accounting Hub'].includes(n) ? 2 : 0)
  it('pages that share one number count it once', () => expect(sectionBadge(['Fees', 'Approvals', 'Fee Collection', 'Accounting Hub', 'Wallet'], badge)).toBe(19))
  it('pages with their own number add up', () => expect(sectionBadge(['Approvals', 'Fees'], badge)).toBe(19))
  it('no pages = 0', () => expect(sectionBadge([], badge)).toBe(0))
})
