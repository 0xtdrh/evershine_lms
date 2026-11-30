import { describe, expect, it } from 'vitest'
import { familyDoneLine, whoLabel } from '@/lib/portal/family-done-text'

describe('S71 what the other parent did', () => {
  it('names the parent by role when known', () => {
    expect(whoLabel({ name: 'Mona', relationship: 'Mother' }).ar).toBe('Mona (الأم)')
    expect(whoLabel({ name: 'Ali', relationship: 'الأب' }).en).toBe('Ali (father)')
    expect(whoLabel({ name: 'Sara', relationship: 'Aunt' }).en).toBe('Sara')
  })
  it('Arabic verbs follow the parent; amounts shown', () => {
    expect(familyDoneLine({ what: 'PAID', amount: 1500 }, { name: 'Mona', relationship: 'mother' }).ar).toBe('Mona (الأم) دفعت 1,500 جنيه أونلاين')
    expect(familyDoneLine({ what: 'PAID', amount: 500 }, { name: 'Ali', relationship: 'father' }).ar).toBe('Ali (الأب) دفع 500 جنيه أونلاين')
    expect(familyDoneLine({ what: 'CONTINUES' }, { name: 'Mona', relationship: 'mother' }).ar).toBe('Mona (الأم) ردت: مكمّل الشهر الجاي')
    expect(familyDoneLine({ what: 'RULES' }, { name: 'Ali', relationship: 'father' }).en).toBe('Ali (father) accepted the group rules')
  })
})
