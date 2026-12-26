import { describe, expect, it } from 'vitest'
import { blockedOf, isBlockedPerson, sameFamily } from '@/lib/pickup/blocked-rules'
import { ALL_ON, mayNotify } from '@/lib/family/access'
import { mayExportMedical, mayReadMedical } from '@/lib/sensitive/rules'

const omar = { id: 'omar', guardianIds: ['dad', 'mum'] }
const sara = { id: 'sara', guardianIds: ['mum', 'dad'] }
const half = { id: 'half', guardianIds: ['dad', 'wife2'] }
const other = { id: 'other', guardianIds: ['x', 'y'] }

describe('S2663 «must not collect»', () => {
  it('covers the brothers and sisters, not a half-brother of another mother, not other families', () => {
    expect(sameFamily(omar, sara, 'dad')).toBe(true)
    expect(sameFamily(omar, half, 'dad')).toBe(false)
    const b = blockedOf([omar, sara, half, other], [{ guardianId: 'dad', kid: omar }])
    expect([...(b.get('omar') ?? [])]).toEqual(['dad'])
    expect([...(b.get('sara') ?? [])]).toEqual(['dad'])
    expect(b.has('half')).toBe(false)
    expect(b.has('other')).toBe(false)
  })
  it('a brother whose file names one parent only is covered (nothing says he is of another family)', () => {
    const solo = { id: 'solo', guardianIds: ['dad'] }, solo2 = { id: 'solo2', guardianIds: ['dad'] }
    for (const [a, b] of [[solo, solo2], [omar, solo], [solo, omar]]) expect(sameFamily(a, b, 'dad')).toBe(true)
    expect(sameFamily(solo, other, 'dad')).toBe(false)
  })
  it('works when the marked parent is the only one in the system', () => {
    const alone = { id: 'a', guardianIds: ['dad'] }
    expect(blockedOf([alone], [{ guardianId: 'dad', kid: alone }]).get('a')?.has('dad')).toBe(true)
  })
  it('the same man under another door: his phone in the list, or his name typed', () => {
    const stop = [{ name: 'أحمد على', phone: '01012345678' }]
    expect(isBlockedPerson({ name: 'السواق', phone: '+20 101 234 5678' }, stop)).toBe(true)
    expect(isBlockedPerson({ name: ' احمد  علي ' }, stop)).toBe(true)
    expect(isBlockedPerson({ name: 'سامي', phone: '01099999999' }, stop)).toBe(false)
    expect(isBlockedPerson({ name: 'سامي' }, [])).toBe(false)
  })
  it('no «come and collect», everything else still arrives; the other parent is not touched', () => {
    const barred = { ...ALL_ON, noPickup: true }
    for (const k of ['PICKUP', 'PICKUP_LATE']) { expect(mayNotify(k, barred, [ALL_ON])).toBe(false); expect(mayNotify(k, ALL_ON, [barred])).toBe(true) }
    for (const k of ['HOLIDAY', 'INVOICE_NEW', 'ATTENDANCE_ABSENT']) expect(mayNotify(k, barred, [ALL_ON])).toBe(true)
  })
})

describe('S2664 who reads an allergy', () => {
  it('management, the front desk, the instructor; an exported file stays for management', () => {
    for (const r of ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER']) expect(mayReadMedical(r)).toBe(true)
    for (const r of ['ACCOUNTANT', 'MARKETING', 'PARENT', 'STUDENT', null]) expect(mayReadMedical(r)).toBe(false)
    expect(mayExportMedical('SECRETARY')).toBe(false)
    expect(mayExportMedical('TEACHER')).toBe(false)
    expect(mayExportMedical('ADMIN')).toBe(true)
  })
})
