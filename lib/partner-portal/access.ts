/**
 * Partners B1 (2026-12-11): what an account of a PARTNER body may open. Pure (no imports): middleware.ts runs it at the edge.
 *
 * WHY an allow-list and not the permissions matrix: many staff APIs only ask «is somebody signed in?» or treat every role
 * that is not a parent / student as staff. A partner person is neither, so the door is shut here, before any route runs:
 * the portal's own APIs (/api/partner-portal/*) check the partner, and nothing else answers.
 */
export const PARTNER_ROLE = 'PARTNER'
export const PARTNER_HOME = '/partner'

/** pages a signed-in partner person may open (the path itself or anything under it) */
const PAGES = ['/partner', '/change-password', '/setup-2fa', '/policies', '/offline', '/maintenance', '/login', '/verify', '/pk', '/e', '/ep']
/** APIs: the portal, the account's own password / two-step sign-in, and public read-only ones */
const APIS = ['/api/partner-portal', '/api/version', '/api/users/change-password', '/api/security/two-factor', '/api/security/csp-report', '/api/public/maintenance', '/api/public/policies', '/api/public/package-offer', '/api/public/event-partner', '/api/public/events', '/api/public/partner-logo', '/api/perf', '/api/health']

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`)

export type PartnerDoor = 'OPEN' | 'API_REFUSED' | 'PAGE_REFUSED'

/** For a signed-in PARTNER account: may this path open? */
export function partnerDoor(pathname: string): PartnerDoor {
  if (pathname.startsWith('/api/')) return APIS.some((b) => under(pathname, b)) ? 'OPEN' : 'API_REFUSED'
  if (pathname === '/') return 'PAGE_REFUSED'
  return PAGES.some((b) => under(pathname, b)) ? 'OPEN' : 'PAGE_REFUSED'
}

/** Portal pages that need a signed-in person (the password link page and the staff demo do their own checks). */
export function portalNeedsSignIn(pathname: string): boolean {
  return under(pathname, '/partner') && !under(pathname, '/partner/setup')
}
