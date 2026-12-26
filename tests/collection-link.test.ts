import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROLE_NAV_MAP } from '@/components/layout/MobileNav'
import { TOUR } from '@/lib/guide/tour'
import { collectionHref, FINANCE_WORKSPACE_ROLES } from '@/lib/navigation/collection'
import { taskHref, tasksFor } from '@/lib/today/catalog'

/** S2532: the collection page refuses a secretary and a branch manager, but the phone bar, the home card, the late-invoices
 *  task and the welcome tour all sent them there → «no access» on the page they need most. */
const PAGE = '/dashboard/accountant/fees'
const REFUSED = ['SECRETARY', 'BRANCH_MANAGER']

describe('nobody is sent to a collection page that refuses them (S2532)', () => {
  it('the page still allows exactly the roles of the rule', () => {
    const src = readFileSync('app/dashboard/accountant/fees/page.tsx', 'utf8')
    expect(src).toContain(`[${FINANCE_WORKSPACE_ROLES.map((r) => `'${r}'`).join(', ')}].includes(role)`)
  })
  it.each(REFUSED)('%s: phone bar, today task and tour open the invoices page', (role) => {
    expect(collectionHref(role)).toBe('/dashboard/fees')
    expect(ROLE_NAV_MAP[role].map((i) => i.href)).not.toContain(PAGE)
    expect(tasksFor(role as never, (() => true) as never).map((d) => taskHref(d, role))).not.toContain(PAGE)
    expect((TOUR[role] ?? []).map((c) => c.href)).not.toContain(PAGE)
  })
  it('the accountant keeps the full page', () => {
    expect(collectionHref('ACCOUNTANT')).toBe(PAGE)
    expect(ROLE_NAV_MAP.ACCOUNTANT.map((i) => i.href)).toContain(PAGE)
  })
})
