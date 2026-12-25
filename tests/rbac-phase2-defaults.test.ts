/**
 * Phase 2 of the Permissions work moved hardcoded role lists into the RBAC
 * matrix. These tests pin the defaults to the role lists the routes used
 * before, so moving a route never changes who can use it (only a saved
 * override on the Permissions page may).
 */
import { describe, expect, it } from 'vitest'
import { checkPermission, DEFAULT_PERMISSION_MATRIX, type AcademicResource, type Action } from '@/lib/rbac'

const ROLES = Object.keys(DEFAULT_PERMISSION_MATRIX)

function allowedRoles(resource: AcademicResource, action: Action) {
  return ROLES.filter((role) => checkPermission(role, resource, action)).sort()
}

const FINANCE = ['ACCOUNTANT', 'ADMIN', 'SUPER_ADMIN']
const ADMINS = ['ADMIN', 'SUPER_ADMIN']

const EXPECTED: Array<[AcademicResource, Action, string[], string]> = [
  ['expenses', 'read', FINANCE, 'accountant/expenses GET, columns, [id] GET'],
  ['expenses', 'create', FINANCE, 'accountant/expenses POST'],
  ['expenses', 'update', FINANCE, 'accountant/expenses/[id] PATCH'],
  ['expenses', 'delete', FINANCE, 'accountant/expenses/[id] DELETE'],
  ['expenses', 'export', FINANCE, 'accountant/expenses/export'],
  ['fee_collection', 'read', FINANCE, 'accountant/fees/pending-proofs'],
  ['fee_collection', 'create', FINANCE, 'accountant/fees/invoices POST, payments POST'],
  ['fee_collection', 'update', FINANCE, 'accountant/fees/invoices/[id] PATCH, proof PATCH'],
  ['fee_collection', 'export', FINANCE, 'accountant/fees/export/*'],
  ['profit_loss', 'read', ['ACCOUNTANT', 'ADMIN', 'SUPER_ADMIN'], 'accountant/profit-loss GET'],
  ['profit_loss', 'create', ['ACCOUNTANT', 'ADMIN', 'SUPER_ADMIN'], 'accountant/profit-loss POST'],
  ['profit_loss', 'update', FINANCE, 'accountant/profit-loss/[id]/regenerate'],
  ['profit_loss', 'delete', FINANCE, 'accountant/profit-loss/[id] DELETE'],
  ['financial_reports', 'read', FINANCE, 'accountant/reports/expense-ledger'],
  ['salaries', 'read', FINANCE, 'accountant/salary-slips GET (all slips), [id] GET'],
  ['salaries', 'create', FINANCE, 'accountant/salary-slips POST'],
  ['salaries', 'update', FINANCE, 'accountant/salary-slips/[id] PATCH'],
  ['salaries', 'delete', FINANCE, 'accountant/salary-slips/[id] DELETE'],
  ['salaries', 'approve', ADMINS, 'salaries GET all/getStaff, POST, [id] PUT/DELETE, authorize'],
  // phase 2b
  ['attendance_import', 'create', ADMINS, 'admin/attendance/import/*, templates/staff'],
  ['attendance_import', 'read', ['ADMIN', 'SUPER_ADMIN', 'TEACHER'], 'admin/attendance/templates/student'],
  ['student_transfers', 'update', ADMINS, 'admin/transfers POST (was students:update AND admin)'],
  ['leaves', 'create', ['ACCOUNTANT', 'BRANCH_MANAGER', 'MARKETING', 'SECRETARY', 'STUDENT', 'TEACHER'], 'leaves POST: every employee asks for their own (S2673, 25/12)'],
  ['leaves', 'approve', ADMINS, 'leaves GET all, [id] PUT/DELETE (REVIEWER_ROLES)'],
  ['policies', 'read', ADMINS, 'policies GET'],
  ['policies', 'create', ADMINS, 'policies POST'],
  ['policies', 'update', ADMINS, 'policies PATCH'],
  ['staff_applications', 'read', ADMINS, 'staff-applications GET, [id] GET'],
  ['staff_applications', 'approve', ['SUPER_ADMIN'], 'staff-applications/[id]/review'],
  ['staff_applications', 'export', ['SUPER_ADMIN'], 'staff-applications/export'],
  ['users', 'read', ['ADMIN', 'BRANCH_MANAGER', 'SUPER_ADMIN'], 'users GET (was users:read OR admin)'],
  ['account_management', 'update', ADMINS, 'users/reset-credentials, users/[id]/role'],
]

describe('Phase 2 defaults match the previously hardcoded role lists', () => {
  it.each(EXPECTED)('%s:%s -> %j (%s)', (resource, action, roles) => {
    expect(allowedRoles(resource, action)).toEqual([...roles].sort())
  })
})
