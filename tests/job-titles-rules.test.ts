import { describe, expect, it } from 'vitest'
import { aboveAdmin, effective, isRisky, READY_TITLES, riskyExtras, titleLabel, titleSchema, type Can } from '@/lib/job-titles/rules'
import { rolePermission } from '@/lib/rbac'

const base: Can = (role, resource, action) => {
  if (role === 'ADMIN') return resource !== 'platform_settings'
  if (role === 'SECRETARY') return resource === 'students' || (resource === 'discounts' && action === 'create')
  return false
}

describe('job titles — rules (owner 4/12)', () => {
  it('a title row wins over the base role; no row = the base role', () => {
    const rows = new Map([['discounts:create', false], ['fees:approve', true]])
    expect(effective(rows, base, 'SECRETARY', 'discounts', 'create')).toEqual({ allowed: false, from: 'TITLE' })
    expect(effective(rows, base, 'SECRETARY', 'fees', 'approve')).toEqual({ allowed: true, from: 'TITLE' })
    expect(effective(rows, base, 'SECRETARY', 'students', 'read')).toEqual({ allowed: true, from: 'ROLE' })
    expect(effective(rows, base, 'SECRETARY', 'expenses', 'read')).toEqual({ allowed: false, from: 'ROLE' })
  })
  it('never more than an Admin', () => {
    expect(aboveAdmin(base, 'platform_settings', 'update')).toBe(true)
    expect(aboveAdmin(base, 'students', 'update')).toBe(false)
  })
  it('risky = delete / approve / export anywhere, or writing money / people / security', () => {
    expect(isRisky('groups', 'delete')).toBe(true)
    expect(isRisky('groups', 'approve')).toBe(true)
    expect(isRisky('groups', 'update')).toBe(false)
    expect(isRisky('fees', 'create')).toBe(true)
    expect(isRisky('fees', 'read')).toBe(false)
  })
  it('S313: risky extras are only the ones ADDED on top of the base role', () => {
    const rows = new Map([['fees:create', true], ['discounts:create', true], ['students:delete', false], ['groups:update', true]])
    expect(riskyExtras(rows, base, 'SECRETARY')).toEqual(['fees:create'])
  })
  it('the 4 ready titles the owner chose + «مسؤول مخزون» (24/12), each giving nothing above an Admin', () => {
    expect(READY_TITLES.map((t) => t.nameAr)).toEqual(['موظف استقبال', 'مشرف منهج', 'مدرب متدرّب', 'مدير عمليات', 'مسؤول مخزون'])
    for (const t of READY_TITLES) {
      for (const r of t.rows.filter((x) => x.allowed)) expect(aboveAdmin(rolePermission, r.resource, r.action), `${t.key} ${r.resource}:${r.action}`).toBe(false)
    }
    const ops = READY_TITLES.find((t) => t.key === 'OPERATIONS_MANAGER')!
    expect(ops.baseRole).toBe('ADMIN')
    expect(ops.rows.every((r) => !r.allowed)).toBe(true)
    expect(ops.rows.some((r) => r.resource === 'salaries')).toBe(true)
    const rec = READY_TITLES.find((t) => t.key === 'RECEPTION')!
    expect(rec.rows).toContainEqual({ resource: 'discounts', action: 'create', allowed: false })
  })
  it('form checks and labels', () => {
    expect(titleSchema.safeParse({ nameEn: 'Receptionist', nameAr: 'استقبال', baseRole: 'SECRETARY', color: '#0EA5E9' }).success).toBe(true)
    expect(titleSchema.safeParse({ nameEn: 'X', nameAr: 'استقبال', baseRole: 'SECRETARY' }).success).toBe(false)
    expect(titleSchema.safeParse({ nameEn: 'Boss', nameAr: 'مدير', baseRole: 'SUPER_ADMIN' }).success).toBe(false)
    expect(titleSchema.safeParse({ nameEn: 'Boss', nameAr: 'مدير', baseRole: 'ADMIN', color: 'red' }).success).toBe(false)
    expect(titleLabel({ nameEn: 'Receptionist', nameAr: 'موظف استقبال' }, 'ar')).toBe('موظف استقبال')
    expect(titleLabel(null, 'en')).toBeNull()
  })
})
