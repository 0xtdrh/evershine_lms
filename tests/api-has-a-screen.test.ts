import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { isLegacyApi } from '@/lib/security/legacy'

/**
 * Final test 14/12: three finished features answered on the server and no screen ever asked for them (transport report of a partner,
 * the history of a closed month, the numbers of a gift course). Every API route must be used by a screen, or be on this list
 * with its reason.
 */
const ALLOWED = new Set([
  // used through a built address, a file link, or from outside the app
  '/api/h5p/[blockId]/f/[token]/[...path]', '/api/public/calendar/[token]', '/api/curriculum/images/[id]', '/api/certificate-assets/[id]', '/api/logo', '/api/staff-applications/[id]/cv',
  '/api/data/[key]/import/commit', '/api/courses-hub/[kind]/[id]/media/[mediaId]', '/api/certificate-templates', '/api/certificate-templates/[id]',
  '/api/quizzes/analysis', '/api/notifications/counts', '/api/today', '/api/expenses', '/api/admissions/public-options', '/api/public/codes',
  '/api/verify', '/api/verify/[certificateNumber]', '/api/admin/demo-data', '/api/admin/cloudinary-diagnostics',
  // replaced by newer screens, or the old template: kept, guarded by their permission
  '/api/accountant/fees/invoices/[invoiceId]/payments', '/api/fees/[id]/pay', '/api/admin/attendance/templates/staff', '/api/admin/reports/fees',
  '/api/admin/reports/performance', '/api/batches/[id]', '/api/houses/[id]', '/api/classes/[id]/subjects', '/api/exports/fees', '/api/exports/staff',
  '/api/exports/teachers', '/api/guardian-portal/children/[studentId]/leaves', '/api/guardian-portal/children/[studentId]/monitoring', '/api/guardian/wards',
  '/api/guardian/wards/[studentId]/academics', '/api/guardian/wards/[studentId]/attendance', '/api/guardian/wards/[studentId]/fees',
  '/api/profile/requests/[id]', '/api/student-enrollments/[id]/reinstate', '/api/teachers/[id]/group-pay-summary', '/api/wallet/summary',
])

function files(dir: string, ext: RegExp, out: string[] = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = `${dir}/${f.name}`; if (f.isDirectory()) files(p, ext, out); else if (ext.test(f.name)) out.push(p) }
  return out
}

describe('a finished feature has a screen', () => {
  it('every API route is asked for somewhere outside the API itself', () => {
    const text = ['app', 'components', 'lib', 'hooks'].flatMap((d) => files(d, /\.tsx?$/)).filter((f) => !f.startsWith('app/api/') && f !== 'lib/security/legacy.ts')
      .map((f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')).join('\n')
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const orphans = files('app/api', /^route\.ts$/).map((f) => f.slice(3, -'/route.ts'.length))
      .filter((p) => !/^\/api\/(cron|webhooks|auth)\b/.test(p) && !isLegacyApi(p) && !ALLOWED.has(p))
      .filter((p) => !new RegExp('/' + p.slice(1).split('/').map((x) => (x.startsWith('[') ? '(?:\\$\\{[^}`]*\\}|[^/`\'"?\\s]+)' : esc(x))).join('/') + '(?![\\w\\-/])').test(text))
    expect(orphans).toEqual([])
  }, 30_000)
})
