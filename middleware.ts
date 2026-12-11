/**
 * middleware.ts — NextAuth.js v5 Edge Auth Guard
 *
 * Runs at the Edge (before any page or API route handler).
 * Responsibilities:
 *  1. Protect /dashboard/* — redirect unauthenticated requests to /login?callbackUrl=…
 *  2. Redirect authenticated users away from /login (avoids double-session confusion)
 *  3. Pass through all public routes, API routes, and static assets without overhead
 *
 * WHY Edge runtime (not Node): Next.js middleware runs in the V8 isolate before the
 * server bundle is loaded. Only edge-compatible code is allowed here — no Prisma,
 * no Argon2. We use authConfig (which contains only the JWT strategy + callbacks)
 * imported from lib/auth.config.ts.
 *
 * WHY NOT import from lib/auth.ts: auth.ts imports @node-rs/argon2 and @prisma/client,
 * both of which are native Node.js modules and will crash the Edge runtime.
 */

import NextAuth from 'next-auth'
import { NextResponse } from 'next/server'
import { authConfig } from '@/lib/auth.config'
import { legacyGuard } from '@/lib/security/legacy'
import { publicOrigin } from '@/lib/http/origin'
import { canOpenSitePreview } from '@/lib/site/preview-access'
import { isSitePath } from '@/lib/site/pages'
import { exempt as maintenanceExempt } from '@/lib/maintenance/rules'
import { PARTNER_HOME, PARTNER_ROLE, partnerDoor, portalNeedsSignIn } from '@/lib/partner-portal/access'

// Instantiate a minimal Edge-compatible NextAuth instance using only authConfig.
// providers: [] in authConfig means no provider is registered here — this instance
// is used exclusively for session decoding, not for actual login flows.
const { auth } = NextAuth(authConfig)

const BIG_BODY = 2 * 1024 * 1024
/** routes that receive files (multipart or raw bytes) */
const UPLOAD_ROUTES = [
  /^\/api\/admin\/attendance\/import\//, /^\/api\/teacher-portal\/attendance\/import\//, /^\/api\/data\/[^/]+\/import$/,
  /^\/api\/fees\/[^/]+\/proof$/, /^\/api\/guardian\/wards\/[^/]+\/fees\/[^/]+\/proof$/, /^\/api\/guardian-portal\/wallet\/topups$/,
  /^\/api\/profile\/me$/, /^\/api\/treasury\/reconcile$/, /^\/api\/curriculum\/levels\/[^/]+\/import$/, /^\/api\/videos\/[^/]+\/piece\//, /^\/api\/admin\/backups/,
  /^\/api\/curriculum\/html-files$/, // S84: an HTML lesson file (up to 10 MB)
  /^\/api\/curriculum\/images$/, // batch 3: a question picture (up to 3 MB)
]

function getRoleHome(role?: string | null) {
  switch (role) {
    case PARTNER_ROLE:
      return PARTNER_HOME
    case 'TEACHER':
      return '/dashboard/teacher'
    case 'PARENT':
    case 'GUARDIAN':
      return '/dashboard/parent-home' // phase 2 (28/11): the new mobile home
    default:
      return '/dashboard'
  }
}

// Step 2 (owner 5/12): maintenance mode — asked from the app itself, kept 15 s per instance (edge: no database here)
let maintenance = { at: 0, on: false }
async function maintenanceOn(origin: string): Promise<boolean> {
  if (Date.now() - maintenance.at < 15_000) return maintenance.on
  try {
    const r = await fetch(`${origin}/api/public/maintenance`, { cache: 'no-store' })
    maintenance = { at: Date.now(), on: r.ok ? !!(await r.json()).on : maintenance.on }
  } catch { maintenance = { at: Date.now(), on: maintenance.on } }
  return maintenance.on
}

export default auth(async (req) => {
  const { nextUrl, auth: session } = req
  // final test C14 (20/11): redirects use the address the visitor typed, not the server's bind address (0.0.0.0 behind a proxy)
  const origin = publicOrigin(req.headers, nextUrl.origin, process.env)
  const isAuthenticated = !!session
  const role = session?.user?.role as string | undefined

  // ── Security part 3 (23/11): a form / JSON request bigger than 2 MB is refused before any work. File uploads (imports,
  // payment proofs, bank sheets, video pieces, backups, profile photo) keep the 10 MB proxy limit. ──
  if (nextUrl.pathname.startsWith('/api/') && req.method !== 'GET' && req.method !== 'HEAD') {
    const size = Number(req.headers.get('content-length') ?? 0)
    if (size > BIG_BODY && !UPLOAD_ROUTES.some((r) => r.test(nextUrl.pathname))) {
      return Response.json({ success: false, error: { code: 'TOO_LARGE', message: 'The request is too large · الطلب كبير جدًا' } }, { status: 413 })
    }
  }

  // ── Step 2: maintenance mode — everyone but the Super Admin sees the «we are updating» page / a 503 ──
  if (role !== 'SUPER_ADMIN' && !maintenanceExempt(nextUrl.pathname) && (await maintenanceOn(nextUrl.origin))) {
    if (nextUrl.pathname.startsWith('/api/')) return Response.json({ success: false, error: { code: 'MAINTENANCE', message: 'We are updating the system, back soon · بنحدّث السيستم، راجعين قريب' } }, { status: 503 })
    return NextResponse.rewrite(new URL('/maintenance', nextUrl.origin))
  }

  const isProtectedRoute = nextUrl.pathname.startsWith('/dashboard') || portalNeedsSignIn(nextUrl.pathname)
  const isAuthRoute      = nextUrl.pathname === '/login' || nextUrl.pathname === '/signup'

  // ── Guard: unauthenticated user hitting a protected route ──────────────────
  if (isProtectedRoute && !isAuthenticated) {
    // Encode the original destination so /login can redirect back after auth.
    const callbackUrl = encodeURIComponent(nextUrl.pathname + nextUrl.search)
    const loginUrl    = new URL(`/login?callbackUrl=${callbackUrl}`, origin)
    return Response.redirect(loginUrl)
  }

  // ── Convenience: authenticated user visiting /login ─────────────────────
  // If they already have a valid session, send them to the dashboard.
  // This prevents a confusing blank login form for logged-in users.
  if (isAuthRoute && isAuthenticated) {
    return Response.redirect(new URL(getRoleHome(role), origin))
  }

  // ── Security part 2: an account that must use two-step sign-in sets it up first; nothing else opens until then ──
  const twoFactorSetup = !!(session?.user as { twoFactorSetup?: boolean } | undefined)?.twoFactorSetup
  if (isAuthenticated && twoFactorSetup && nextUrl.pathname !== '/setup-2fa' && !nextUrl.pathname.startsWith('/api/security/two-factor') && nextUrl.pathname !== '/api/security/csp-report') {
    if (nextUrl.pathname.startsWith('/api/')) {
      return Response.json({ success: false, error: { code: 'TWO_FACTOR_SETUP', message: 'Set up two-step sign-in first · ظبط التحقق بخطوتين الأول' } }, { status: 403 })
    }
    if (isProtectedRoute || nextUrl.pathname === '/change-password') return Response.redirect(new URL('/setup-2fa', origin))
  }
  if (nextUrl.pathname === '/setup-2fa' && !isAuthenticated) {
    return Response.redirect(new URL('/login', origin))
  }

  // ── Partners B1: an account of a partner body opens the portal and nothing else (lib/partner-portal/access.ts) ──
  if (isAuthenticated && role === PARTNER_ROLE) {
    const door = partnerDoor(nextUrl.pathname)
    if (door === 'API_REFUSED') return Response.json({ success: false, error: { code: 'PARTNER_ONLY', message: 'This is not part of the partner portal · دي مش من بوابة الشريك' } }, { status: 403 })
    if (door === 'PAGE_REFUSED') return Response.redirect(new URL(PARTNER_HOME, origin))
  }

  // ── Security part 3: old template screens + their APIs are for the Super Admin only (lib/security/legacy.ts) ──
  const legacy = legacyGuard(nextUrl.pathname, isAuthenticated ? role : undefined)
  if (legacy === 'API_LOCKED') {
    return Response.json({ success: false, error: { code: 'LEGACY_LOCKED', message: 'This old screen is closed · الشاشة القديمة دي مقفولة' } }, { status: 403 })
  }
  if (legacy === 'PAGE_LOCKED') {
    // final test J05: the old screens used to send people home with no word — the home page now says why
    const home = new URL(getRoleHome(role), origin)
    home.searchParams.set('denied', 'old-screen')
    return Response.redirect(home)
  }

  // ── Temporary password issued by staff: must be changed first ─────────────
  const mustChangePassword = !!(session?.user as { mustChangePassword?: boolean } | undefined)?.mustChangePassword
  if (isProtectedRoute && isAuthenticated && mustChangePassword) {
    return Response.redirect(new URL('/change-password', origin))
  }
  if (nextUrl.pathname === '/change-password' && !isAuthenticated) {
    return Response.redirect(new URL('/login', origin))
  }

  if (isProtectedRoute && isAuthenticated && nextUrl.pathname === '/dashboard') {
    const roleHome = getRoleHome(role)
    if (roleHome !== '/dashboard') {
      return Response.redirect(new URL(roleHome, origin))
    }
  }

  // ── x01: the new website preview: anyone on the owner's computer (localhost), else admins only (a real 404) ──
  if (isSitePath(nextUrl.pathname) && !canOpenSitePreview(req.headers.get('host'), role)) {
    return new Response('Not found', { status: 404 })
  }

  // Phase 1 (28/11): an API request carries its own path, so an error alert can name the route (lib/errors/report.ts)
  if (nextUrl.pathname.startsWith('/api/')) {
    const headers = new Headers(req.headers)
    headers.set('x-tn-path', `${req.method} ${nextUrl.pathname}`.slice(0, 190))
    return NextResponse.next({ request: { headers } })
  }

  // All other routes (public landing, static): pass through unchanged.
  // return undefined (implicit) means "continue to the handler".
})

// ── Matcher: limit middleware execution to routes that need it ─────────────
// Static files (/_next/static, /favicon, /public/**) are excluded by default.
// We also skip /api/auth/** which is NextAuth's own internal handler — it must
// never be auth-gated by us or it will infinitely redirect on login attempts.
export const config = {
  matcher: [
    /*
     * Match all paths EXCEPT:
     *  - _next/static  (JS/CSS chunks — must be public)
     *  - _next/image   (Next.js image optimiser proxy)
     *  - /api/auth/**  (NextAuth's own route — must not be protected)
     *  - Files with extensions (favicons, fonts, images, manifests)
     */
    '/((?!_next/static|_next/image|api/auth|.*\\..*).*)',
  ],
}
