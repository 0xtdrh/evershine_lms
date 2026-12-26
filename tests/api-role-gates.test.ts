/**
 * Staff overhaul piece د (owner 4/12): an API must refuse by PERMISSION (checkPermission / requirePermission — they follow the
 * Permissions page, job titles, the person and the branch), not by the role's name. A role name is still fine for:
 *  - the person's own area (families, students, an instructor's own portal),
 *  - the Super Admin's security / system tools,
 *  - picking WHICH view a role gets (not whether it may enter),
 *  - an extra limit on top of a permission (e.g. «only the Super Admin changes start anyway»).
 * This list is frozen: a NEW route that refuses by role name fails here — use a permission, or add it below with a reason.
 */
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const OWN_AREA_PREFIXES = ['guardian-portal/', 'guardian/', 'student-portal/', 'teacher-portal/', 'admin/', 'security/']
const ALLOWED: Record<string, string> = {
  'approvals/mode': 'account_management:update; who approves the money stays the owner\'s decision (S2799)',
  'staff/limits': 'account_management:update; writing the limits themselves stays the owner\'s decision (S2683)',
  'users/[id]/role': 'account_management:update first; then a RANK gate — nobody but the Super Admin hands out a role above his own or touches management accounts (hunt 8/12)',
  'students/[id]/phones': 'family accounts are refused (staff tool); the real check is students:read',
  'accountant/salary-slips/settings': 'instructor reads his own slip setting; saving = salaries:approve',
  'announcements/settings': 'permission + manager limit',
  'business-growth/ad-sources': 'company-wide only (no branch manager)',
  'me/pay-received': 'own receipts only — family / student accounts get none (staff confirm their own pay, S2421)',
  'campuses/online': 'Super Admin system tool',
  'churn': 'permission + office roles',
  'contact-logs': 'families never',
  'partners/[id]/money': 'partner_finance per action; stopping new groups at a late partner is the owner\'s own decision (B2, owner 11/12)',
  'places/mine': 'S23: the header place picker — families and students have no places (every staff role keeps it)',
  'dashboard/lead-counts': 'home card of the admins',
  'errors': 'Super Admin system tool',
  'feedback/student/pending': 'student own', 'feedback/student/submit': 'student own',
  'fees/[id]/proof': 'family own', 'groups/[id]/attendance-help': 'instructor own group only (S32: «tell the management»)', 'daily': 'the student plays own game (N1 Nova Daily); others read through studentViewer', 'daily/subscribe': 'the parent\'s own children only (N3, through the guardian of the account)', 'daily/group': 'an instructor sees only own groups (N2); staff through groupWhere / canSeeGroup + nova_daily:read', 'nova/teams': 'an instructor sees only own groups (G2); everyone else through canSeeGroup + gamification:read',
  'group-policies': 'permission; «start anyway» is the Super Admin\'s (owner rule)',
  'installments/settings': 'permission + admins',
  'landing/inquiries/export': 'old template export',
  'lms/analytics': 'permission + no secretaries (owner rule)',
  'owner-board/summary': 'the owner\'s own board',
  'perf': 'everyone sends speed numbers; reading them is a Super Admin system tool',
  'permissions/place/[campusId]': 'Super Admin only', 'permissions/user/[userId]': 'Super Admin only',
  'profitability/settings': 'permission + no branch manager',
  'ratings/overview': 'instructor own view', 'ratings/parent': 'family own', 'ratings/student': 'student own',
  'receipt-check': 'permission (fees or wallet) + families never (S2669)', 'students/[id]/pickup-block': 'the manager only — owner decision 25/12 (S2663)',
  'reception': 'permission + office roles only',
  'referrals/mine': 'family own',
  'staff/me/guide-read': 'staff own',
  'course-ratings/mine': 'S2772: a parent rates for his own children, a student for himself — nobody else has a side here',
  'me/english-name': 'S1008: the person writes only their OWN English name; parents are sent to their children\'s card',
  'student-enrollments/[id]/auto-enroll-subjects': 'old template tool',
  'screens/[screen]/numbers': 'families never (staff screens); each screen then needs its list permission',
  'search': 'families never (staff search box); each kind of result then needs its list permission',
  'students': 'students never open the directory', 'students/[id]': 'student own record',
  'students/[id]/wallet': 'family own', 'students/[id]/wallet/statement': 'family own',
  'teachers/attendance': 'instructors never (staff attendance)',
  'teachers/performance/settings': 'who may read; saving = platform_settings:update',
  'timetable': 'old timetable system',
  'videos/interactive/build': 'who checks «build it» photos (a setting by role)',
  'videos/interactive/build/settings': 'families never; saving = platform_settings:update',
}

function routes(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) routes(p, out)
    else if (f === 'route.ts') out.push(p)
  }
  return out
}
const GATE = /(includes\(.*role.*\)|role (===|!==) '[A-Z_]+').*(forbidden|unauthorized)/

describe('APIs refuse by permission, not by role name (piece د)', () => {
  it('no new route refuses by role name', () => {
    const found = routes('app/api')
      .filter((p) => GATE.test(readFileSync(p, 'utf8')))
      .map((p) => p.replace(/\\/g, '/').replace(/^app\/api\//, '').replace(/\/route\.ts$/, ''))
      .filter((r) => !OWN_AREA_PREFIXES.some((x) => r.startsWith(x)) && !ALLOWED[r])
    expect(found, 'use checkPermission(role, resource, action) here (or add the route to ALLOWED with a reason)').toEqual([])
  })
  it('the settings that moved to permissions use them', () => {
    const uses = (r: string, perm: string) => readFileSync(`app/api/${r}/route.ts`, 'utf8').includes(perm)
    expect(uses('treasury/settings', "'treasury', 'update'")).toBe(true)
    expect(uses('bookings/rules', "'platform_settings', 'update'")).toBe(true)
    expect(uses('family-accounts/settings', "'platform_settings', 'update'")).toBe(true)
    expect(uses('ratings/settings', "'platform_settings', 'update'")).toBe(true)
    expect(uses('rooms/settings', "'platform_settings', 'update'")).toBe(true)
    expect(uses('groups/[id]/lessons', "'class_sections', 'update'")).toBe(true)
    expect(uses('groups/[id]/assignments', "'class_sections', 'update'")).toBe(true)
    expect(uses('schools/settings', "'crm', 'approve'")).toBe(true)
    expect(uses('permissions/temporary', "'account_management', 'update'")).toBe(true)
  })
})
