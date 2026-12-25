/**
 * Staff overhaul piece د (owner 4/12): menu links follow the permissions (Permissions page, job titles, person, branch),
 * not only the role name. Two promises:
 *  1. on the day it ships nobody gains or loses a menu link (default permissions = the old role lists exactly);
 *  2. a NEW menu link limited by role must also say which permission opens it — or be on the short list below, with a reason.
 */
import { describe, expect, it } from 'vitest'
import { NAV_ITEMS, isNavItemVisible } from '@/app/dashboard/layout-client'
import { DEFAULT_PERMISSION_MATRIX as M } from '@/lib/rbac'

/** Role-only on purpose. Anything else limited by role must carry `perm`. */
const ROLE_ONLY: Record<string, string> = {
  // Super Admin only — the owner's security decision (who changes permissions / passwords / backups)
  'Easy Permissions': 'Super Admin only', 'Permissions': 'Super Admin only', 'Credential Management': 'Super Admin only', 'Backups': 'Super Admin only', 'Who Saw What': 'Super Admin only (step 8 log)',
  // everyone gets their own part inside (the page itself limits what each person sees)
  'Tasks & Projects': 'own tasks for every staff member', 'Brain Gym': 'the student\'s own Nova Daily page (N1)', 'Brain Gym (family)': 'the parent\'s own children: trial, plans, play with a young child (N3)', 'Community': 'own scope for every role', 'Complaints': 'own complaints for families',
  'Events': 'families see the events of their children (no events permission); staff screens check events:* inside',
  'Student Questions': 'an instructor answers his own groups; the managers see their places (S2769)',
  'Team Rankings': 'own place for every staff member', 'My File': 'own pay, times and work for every staff member (S2681)', 'My Salary': 'own payslips for every staff member (S2677)',
  // old template screens (Super Admin only in middleware) / old academic pages
  'Class Attendance (Legacy)': 'legacy', 'Classes (Legacy)': 'legacy', 'Academic Queries': 'old template page', 'Timetable': 'old timetable system',
  // personal pages of one role
  'My Schedule': 'instructor own', 'One-to-One Requests': 'instructor own', 'My Calendar': 'instructor own', 'My Substitutions': 'instructor own', 'My Certificates': 'instructor own',
  'My Courses': 'student own', 'Live Lesson': 'student own', 'My Profile': 'family own', 'My Passport': 'family own', 'My Learning': 'family own',
  'Family Home': 'family own', 'My Children': 'family own', 'My Requests': 'family own', 'My Rules': 'family own', 'More': 'family own', 'Certificates': 'family own',
}

const ROLES = Object.keys(M)
/** The links that were role-only before piece د (their old role list is kept next to the new permission). */
const CONVERTED = ['Admin Workspace', 'Temporary Permissions', 'Notifications', 'Settings Centre', 'Reports Centre', 'Attendance Report',
  'Staff Attendance', 'Exams', 'Results', 'Announcements', 'Documents', 'Certificate Designer', 'Certificate Reveal', 'Campuses', 'Academic Engine',
  'Grading Weights', 'Courses', 'Instructor Performance', 'Groups Financials', 'Absence Requests', 'Substitute Reconciliation', 'Promotions', 'Report Cards']

describe('menu links follow permissions (piece د)', () => {
  it('every link limited by role also names its permission (or is role-only on purpose)', () => {
    const missing = NAV_ITEMS.filter((n) => n.roles?.length && !n.perm?.length && !ROLE_ONLY[n.name]).map((n) => n.name)
    expect(missing, 'add perm: [[resource, action]] to these menu items').toEqual([])
  })

  it('with the default permissions nobody gains or loses a link', () => {
    const diff: string[] = []
    for (const name of CONVERTED) {
      const n = NAV_ITEMS.find((x) => x.name === name)
      expect(n?.perm?.length, name).toBeGreaterThan(0)
      for (const role of ROLES) {
        const before = n!.roles!.includes(role)
        const after = isNavItemVisible(n!, role, (M as Record<string, Record<string, string[]>>)[role] as never)
        if (before !== after) diff.push(`${name} / ${role}: ${before} → ${after}`)
      }
    }
    expect(diff).toEqual([])
  })

  it('a permission given on top of the role opens the link; taken away hides it', () => {
    const item = NAV_ITEMS.find((n) => n.name === 'Groups Financials')!
    const sec = { ...(M.SECRETARY as Record<string, string[]>) }
    expect(isNavItemVisible(item, 'SECRETARY', sec as never)).toBe(true) // NG19 (owner 15/12): the front desk sees it (her branch, no pay / profit)
    expect(isNavItemVisible(item, 'SECRETARY', { ...sec, fees: [] } as never)).toBe(false) // fees:read taken away hides it
    const bm = { ...(M.BRANCH_MANAGER as Record<string, string[]>), fees: [] }
    expect(isNavItemVisible(item, 'BRANCH_MANAGER', bm as never)).toBe(false)
    // marketing has no «certificates» by default: giving it «approve certificates» opens the certificate designer link (9-ب batch 3)
    const docs = NAV_ITEMS.find((n) => n.name === 'Certificate Designer')!
    expect(isNavItemVisible(docs, 'MARKETING', M.MARKETING as never)).toBe(false)
    expect(isNavItemVisible(docs, 'MARKETING', { ...(M.MARKETING as Record<string, string[]>), certificates: ['read', 'approve'] } as never)).toBe(true)
    // the admin loses «exams» on the Permissions page → the link goes
    const ex = NAV_ITEMS.find((n) => n.name === 'Exams')!
    expect(isNavItemVisible(ex, 'ADMIN', { ...(M.ADMIN as Record<string, string[]>), exams: [] } as never)).toBe(false)
  })
})
