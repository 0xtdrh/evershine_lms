/**
 * lib/auth.ts — Full NextAuth.js v5 (Node.js runtime) instantiation
 *
 * WHY NOT edge-compatible: This file imports @node-rs/argon2 (native binary)
 * and @prisma/client (Node.js-only). It must ONLY be imported from:
 *  - API route handlers (app/api/**)
 *  - Server Components (async components with no 'use client')
 *  - Server Actions
 *
 * WHY NO PrismaAdapter:
 *  This system uses Credentials provider + JWT session strategy exclusively.
 *  PrismaAdapter is designed for OAuth providers and database session storage.
 *  It expects prisma.account and prisma.verificationToken models which do not
 *  exist in this schema (Credentials users are managed directly via prisma.user).
 *  Including the adapter with missing schema models causes runtime errors
 *  when NextAuth internally calls adapter methods (getUserByAccount, etc.)
 *  on certain request paths in production. Removing it is both safe and correct
 *  for a Credentials + JWT architecture.
 *
 * Auth flow summary:
 *  1. POST /api/auth/callback/credentials → authorize() → validates email +
 *     Argon2id hash against MySQL via prisma.user.findUnique
 *  2. jwt() callback → embeds id, role, campusId into signed JWT (NEXTAUTH_SECRET)
 *  3. Cookie set: next-auth.session-token (httpOnly, SameSite=lax)
 *  4. Every subsequent request → middleware decodes JWT via authConfig (Edge)
 *  5. session() callback → maps JWT claims to session.user for client components
 */

import { checkSignInCode, signInNeed } from '@/lib/security/two-factor'
import NextAuth, { CredentialsSignin } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { prisma } from '@/lib/prisma'
import { hash as argonHash, verify } from '@node-rs/argon2'
import { compare } from 'bcryptjs'
import { loginSchema } from '@/lib/validation/user'
import { authConfig } from '@/lib/auth.config'
import { ensurePermissionOverrides } from '@/lib/rbac-overrides'
import { hearRightsChanges } from '@/lib/cache/rights-stamp'
import { beginPermissionContext, fillPermissionContext } from '@/lib/permission-context'
import { isDefaultPortalPassword, resolveLoginEmail } from '@/lib/portal-login'
import { accountKey, clearLoginFailures, clientIp, dropLoginTry, isLoginLocked, openLoginTry, recordLoginFailure } from '@/lib/login-throttle'
import { guardSession, markSignedOut } from '@/lib/session-guard'

/** Shown on the login page as ?code=default_password */
// hunt 8/12: an unknown or switched-off account takes as long as a wrong password (no «does this number have an account?» by timing)
let dummyHash: Promise<string> | null = null
async function spendPasswordTime(password: string) {
  try { dummyHash ??= argonHash('tn-no-such-account-' + Math.random()); await verify(await dummyHash, password) } catch { /* only for the time */ }
}

class DefaultPasswordSignin extends CredentialsSignin {
  code = 'default_password'
}

/** Security part 2: the account uses two-step sign-in; the login page asks for the code. */
class OtpRequiredSignin extends CredentialsSignin {
  code = 'otp_required'
}
class OtpInvalidSignin extends CredentialsSignin {
  code = 'otp_invalid'
}

/** Shown on the login page: too many failed attempts (lib/login-throttle.ts). */
class TooManyAttemptsSignin extends CredentialsSignin {
  code = 'too_many_attempts'
}

/** S842 (owner 15/12): a switched-off account with the RIGHT password hears «your account is stopped» — a wrong password still hears «wrong data», so nobody learns which accounts exist. */
class AccountStoppedSignin extends CredentialsSignin {
  code = 'account_stopped'
}

async function passwordMatches(hash: string, password: string): Promise<boolean> {
  try {
    if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) return await compare(password, hash)
    return await verify(hash, password)
  } catch (err) {
    console.error('[AUTH] Password verification failed. Expected Argon2id or Bcrypt. Hash prefix:', hash.substring(0, 24), 'Error:', err instanceof Error ? err.message : String(err))
    return false
  }
}

export const { handlers, signIn, signOut, auth: nextAuthSession } = NextAuth({
  ...authConfig,

  // WHY no adapter: See module-level comment. Credentials + JWT requires no
  // database adapter. Session data lives entirely in the signed JWT cookie.

  // Final test 15/11 (Z09): a signed-out session cookie must stop working at once (lib/session-guard.ts).
  events: {
    async signOut(message) {
      const token = 'token' in message ? message.token : null
      await markSignedOut(String(token?.id ?? ''), typeof token?.loginAt === 'number' ? token.loginAt : undefined)
    },
  },

  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        email:    { label: 'Email or phone', type: 'text' },
        password: { label: 'Password', type: 'password' },
        otp:      { label: 'Code', type: 'text' },
      },

      async authorize(credentials, request) {
        // ── Input validation ──────────────────────────────────────────────
        // loginSchema: email-or-phone identifier + password (min 6)
        // Rejecting at this layer before any DB touch prevents enumeration
        // attacks via timing differences.
        const parsed = loginSchema.safeParse(credentials)
        if (!parsed.success) return null

        const { email: identifier, password } = parsed.data
        // Parents can sign in with their phone number (Guardian.phoneNumber is
        // the parent's identity); everyone else uses their email.
        const email = await resolveLoginEmail(identifier)

        // ── Throttle (before any password work) ───────────────────────────
        // Counted per account (resolved email, so every phone format of a
        // parent counts together) and per IP. See lib/login-throttle.ts.
        const key = accountKey(email ?? identifier)
        const ip = clientIp(request as Request | undefined)
        if (await isLoginLocked(key, ip)) throw new TooManyAttemptsSignin()
        const opened = await openLoginTry(key, ip) // S2640: counted before the password is looked at
        if (!opened) throw new TooManyAttemptsSignin()

        if (!email) {
          await spendPasswordTime(password)
          await recordLoginFailure(key, ip, opened.id)
          return null
        }

        // ── Identity lookup ───────────────────────────────────────────────
        // WHY select only needed columns: avoids LEFT JOINs on 6 profile
        // tables for every login attempt. isActive is checked first to
        // short-circuit suspended accounts without doing bcrypt/argon work.
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id:           true,
            email:        true,
            passwordHash: true,
            role:         true,
            isActive:     true,
            mustChangePassword: true,
          },
        })

        // Return null (not throw) to signal "invalid credentials" to NextAuth.
        // Throwing would trigger a 500; returning null triggers a 401.
        if (!user) {
          await spendPasswordTime(password)
          await recordLoginFailure(key, ip, opened.id)
          return null
        }

        // ── Password verification ─────────────────────────────────────────
        // @node-rs/argon2 verifies Argon2id hashes (preferred) and Argon2i/d; bcrypt hashes from old data are still read.
        const passwordValid = await passwordMatches(user.passwordHash, password)
        if (!user.isActive) {
          await recordLoginFailure(key, ip, opened.id)
          if (passwordValid) throw new AccountStoppedSignin()
          return null
        }
        if (!passwordValid) {
          await recordLoginFailure(key, ip, opened.id)
          return null
        }

        // ── Two-step sign-in (security part 2) ──────────────────────────
        // A right password is not enough when the account uses an app code. A wrong code counts like a wrong password.
        const need = await signInNeed(user.id, String(user.role))
        if (need === 'CODE') {
          const otp = String((credentials as { otp?: unknown } | undefined)?.otp ?? '').trim()
          if (!otp) { await dropLoginTry(opened.id); throw new OtpRequiredSignin() }
          if (!(await checkSignInCode(user.id, otp))) {
            await recordLoginFailure(key, ip, opened.id)
            throw new OtpInvalidSignin()
          }
        }
        await clearLoginFailures(key)

        // SECURITY: auto-generated portal passwords (phone number, registration
        // number, Student@YYYY!) are guessable, so they never open an account.
        // Staff must issue a temporary password first (lib/portal-login.ts).
        if (await isDefaultPortalPassword(user.id, user.role, password)) {
          throw new DefaultPasswordSignin()
        }

        // ── Last-login update (fire-and-forget) ───────────────────────────
        // WHY fire-and-forget: we do not want a lastLogin update failure to
        // block the login response. Catch prevents unhandled rejection.
        prisma.user.update({
          where: { id: user.id },
          data:  { lastLogin: new Date() },
        }).catch(() => {})
        // 2026-10-18 usage report: count the sign-in (never blocks the login)
        void import('@/lib/activity/usage').then((m) => m.recordLogin(user.id, String(user.role))).catch(() => {})
        // S312 (fix batch 22/12): a staff sign-in from a new device / at night tells the owner (never blocks)
        void import('@/lib/security/odd-signin').then((m) => m.checkSignIn(user.id, String(user.role), (request as Request | undefined)?.headers?.get('user-agent') ?? '', ip)).catch(() => {})

        return sessionUserOf({ id: user.id, email: user.email, role: String(user.role), mustChangePassword: user.mustChangePassword }, email, need === 'SETUP')
      },
    }),
    // Passkey (schools part ب piece 3, owner 16/12): the phone's fingerprint / face — families only, never a switched-off account
    Credentials({
      id: 'passkey',
      name: 'passkey',
      credentials: { challengeId: { type: 'text' }, response: { type: 'text' } },
      async authorize(credentials, request) {
        const challengeId = String((credentials as { challengeId?: unknown } | undefined)?.challengeId ?? '').slice(0, 40)
        const response = String((credentials as { response?: unknown } | undefined)?.response ?? '')
        if (!challengeId || !response || response.length > 20_000) return null
        const ip = clientIp(request as Request | undefined)
        if (await isLoginLocked('passkey', ip)) throw new TooManyAttemptsSignin()
        const { verifySignIn } = await import('@/lib/security/passkey')
        const user = await verifySignIn(request as Request, challengeId, response)
        if (!user) { await recordLoginFailure('passkey', ip); return null }
        prisma.user.update({ where: { id: user.id }, data: { lastLogin: new Date() } }).catch(() => {})
        void import('@/lib/activity/usage').then((m) => m.recordLogin(user.id, user.role)).catch(() => {})
        return sessionUserOf(user, user.email, false)
      },
    }),
  ],
})

/**
 * auth() — the NextAuth session, plus Permissions-page overrides loaded.
 *
 * WHY here: almost every API route starts with auth() (directly or through
 * requireSession) and then calls the synchronous checkPermission(). Loading the
 * overrides here makes them apply everywhere without touching 300+ routes.
 * The load is cached for 30s and never throws.
 */
export const auth = (async (...args: unknown[]) => {
  // M1: per-person / per-place permission settings for this request. Opened BEFORE the first await so the route that
  // awaits auth() keeps the same context (lib/permission-context.ts).
  const permissionStore = args.length === 0 ? beginPermissionContext() : null
  const result = await (nextAuthSession as (...a: unknown[]) => Promise<unknown>)(...args)
  if (args.length === 0) await hearRightsChanges(prisma) // a right changed on another copy of the server (S2526)
  await ensurePermissionOverrides()
  // auth() is also used as a middleware wrapper (auth(handler)); only plain
  // session lookups (no arguments) return a session object to re-check.
  // Deactivated accounts / revoked sessions -> null; role refreshed from the DB.
  if (args.length === 0) {
    const session = await guardSession(result as Parameters<typeof guardSession>[0])
    const u = (session as { user?: { id?: string; role?: string } } | null)?.user
    if (permissionStore && u?.id && u.role) await fillPermissionContext(permissionStore, { id: u.id, role: u.role })
    return session
  }
  return result
}) as typeof nextAuthSession

/** What the session keeps for a signed-in person (shared by the password and the passkey doors). */
async function sessionUserOf(user: { id: string; email: string; role: string; mustChangePassword: boolean }, email: string, twoFactorSetup: boolean): Promise<import('next-auth').User> {
  // 2-د (S2784): a partner's teacher on «one device»: the older devices are signed out before this session is made
  if (user.role === 'TEACHER') await (await import('@/lib/guide-access/engine')).oneDevice({ id: user.id, role: user.role })
  // ── Profile resolution ────────────────────────────────────────────
  // WHY after password verify: the expensive profile JOIN is only paid
  // for valid logins, not for every failed attempt (which would be the
  // common case under a credential-stuffing attack).
  const profile = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      admin:          { select: { firstName: true, lastName: true, campusId: true } },
      teacher:        { select: { firstName: true, lastName: true, campusId: true, profilePicture: true } },
      student:        { select: { firstName: true, lastName: true, profilePicture: true } },
      accountant:     { select: { firstName: true, lastName: true, campusId: true } },
      branchManager:  { select: { firstName: true, lastName: true, campusId: true } },
      secretary:      { select: { firstName: true, lastName: true, campusId: true } },
      marketingStaff: { select: { firstName: true, lastName: true, campusId: true } },
      // 2026-10-24: parents showed as "guardian_<phone>" (no profile name was looked up)
      guardian:       { select: { firstName: true, lastName: true } },
      parent:         { select: { firstName: true, lastName: true } },
    },
  })

  const p =
    profile?.admin ??
    profile?.teacher ??
    profile?.student ??
    profile?.accountant ??
    profile?.branchManager ??
    profile?.secretary ??
    profile?.marketingStaff ??
    profile?.guardian ??
    profile?.parent
  const name = p
    ? `${p.firstName} ${p.lastName ?? ''}`.trim()
    : email.split('@')[0]

  const campusId =
    profile?.admin?.campusId          ??
    profile?.teacher?.campusId        ??
    profile?.accountant?.campusId     ??
    profile?.branchManager?.campusId  ??
    profile?.secretary?.campusId      ??
    profile?.marketingStaff?.campusId ??
    null

  const profilePicture =
    profile?.student?.profilePicture ??
    profile?.teacher?.profilePicture ??
    null

  // This object is passed to the jwt() callback as `user`.
  // All fields must be JSON-serialisable (no undefined, no circular refs).
  return {
    id:             user.id,
    email:          user.email,
    name,
    role:           user.role as import('@prisma/client').Role,
    campusId:       campusId ?? null,
    profilePicture: profilePicture ?? null,
    mustChangePassword: user.mustChangePassword,
    twoFactorSetup,
  }
}
