/**
 * M1 (2026-10-14): per-person and per-place permission settings for the current request. Server-only.
 *
 * WHY AsyncLocalStorage: checkPermission() is synchronous and is called with a role in ~500 places. auth() opens a
 * context for the request (synchronously, before its first await, so the route that awaits auth() keeps it) and fills it
 * once the session is known. checkPermission then reads the signed-in person's own settings from here (lib/rbac.ts).
 *
 * Order ("the most specific wins"): UserPermissionOverride > LocationPermissionOverride (the person's PRIMARY place,
 * their role first, then ALL roles) > Permissions page (role) > the code matrix. Super Admin is never affected.
 * Loaded at most every 30 s per person, and again as soon as a right changes (lib/cache/rights-stamp.ts); a failure never blocks a request (the role rules apply).
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { setPermissionContextProvider, type PermissionContext } from '@/lib/rbac'
import { onRightsChanged } from '@/lib/cache/rights-stamp'
import { setActorProvider } from '@/lib/audit/actor'
import { setTxStore, type TxScope } from '@/lib/db/tx-scope'

interface Store { ctx?: PermissionContext; userId?: string }
const als = new AsyncLocalStorage<Store>()
setPermissionContextProvider(() => als.getStore()?.ctx)
// the automatic change log (lib/audit/auto.ts) records who made each change
const pinnedActor = new AsyncLocalStorage<string | null>()
setActorProvider(() => als.getStore()?.userId ?? null, {
  get: () => pinnedActor.getStore(),
  run: (actor, fn) => pinnedActor.run(actor, fn),
})
// the save the code runs in (lib/db/tx-scope.ts)
const txScope = new AsyncLocalStorage<TxScope>()
setTxStore({ get: () => txScope.getStore(), run: (s, fn) => txScope.run(s, fn) })

const TTL_MS = 30_000
const cache = new Map<string, { at: number; ctx: PermissionContext }>()

/** Opens an empty context for this request. Call synchronously, before any await. */
export function beginPermissionContext(): Store {
  const store: Store = {}
  als.enterWith(store)
  return store
}

/** The primary place of a staff member (the campus on their role profile). */
async function primaryPlace(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      admin: { select: { campusId: true } }, branchManager: { select: { campusId: true } }, secretary: { select: { campusId: true } },
      marketingStaff: { select: { campusId: true } }, accountant: { select: { campusId: true } }, teacher: { select: { campusId: true } },
    },
  })
  if (!u) return null
  return u.admin?.campusId ?? u.branchManager?.campusId ?? u.secretary?.campusId ?? u.marketingStaff?.campusId ?? u.accountant?.campusId ?? u.teacher?.campusId ?? null
}

export async function loadPermissionContext(user: { id: string; role: string }): Promise<PermissionContext> {
  const hit = cache.get(user.id)
  if (hit && hit.ctx.role === user.role && Date.now() - hit.at < TTL_MS) return hit.ctx
  const ctx: PermissionContext = { role: user.role, user: new Map(), place: new Map() }
  if (user.role !== 'SUPER_ADMIN' && !['STUDENT', 'PARENT', 'GUARDIAN'].includes(user.role)) {
    const [own, campusId] = await Promise.all([
      prisma.userPermissionOverride.findMany({ where: { userId: user.id }, select: { resource: true, action: true, allowed: true } }),
      primaryPlace(user.id),
    ])
    for (const o of own) ctx.user.set(`${o.resource}:${o.action}`, o.allowed)
    // step 4 (owner 4/12): temporary permissions are added on top while they run (the 30 s cache keeps the end within 30 s)
    try {
      const now = new Date()
      const grants = await prisma.temporaryGrant.findMany({ where: { userId: user.id, revokedAt: null, startsAt: { lte: now }, endsAt: { gt: now } }, select: { resource: true, actions: true } })
      for (const g of grants) for (const a of Array.isArray(g.actions) ? (g.actions as string[]) : []) ctx.user.set(`${g.resource}:${a}`, true)
      // S2683: what he stands in for today (the amount is checked by decisionGate, lib/approvals/engine.ts)
      const day = cairoToday()
      for (const d of await prisma.staffDeputy.findMany({ where: { deputyId: user.id, endedAt: null, fromDate: { lte: day }, toDate: { gte: day } }, select: { powers: true } })) for (const p of Array.isArray(d.powers) ? (d.powers as string[]) : []) ctx.user.set(p, true)
    } catch (e) {
      console.error('[TEMP_GRANTS_LOAD_FAILED]', e)
    }
    // staff overhaul ب (owner 4/12): the job title's rows, only while the title is active and sits on the person's role
    try {
      const u = await prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true } })
      if (u?.jobTitleId) {
        const t = await prisma.jobTitle.findUnique({ where: { id: u.jobTitleId }, select: { isActive: true, baseRole: true, permissions: { select: { resource: true, action: true, allowed: true } } } })
        if (t?.isActive && t.baseRole === user.role) {
          ctx.title = new Map()
          for (const r of t.permissions) ctx.title.set(`${r.resource}:${r.action}`, r.allowed)
        }
      }
    } catch (e) {
      console.error('[JOB_TITLE_LOAD_FAILED]', e)
    }
    if (campusId) {
      const rows = await prisma.locationPermissionOverride.findMany({ where: { campusId, role: { in: [user.role, 'ALL'] } }, select: { role: true, resource: true, action: true, allowed: true } })
      // the setting for the person's role wins over the one for ALL roles
      for (const r of rows.filter((x) => x.role === 'ALL')) ctx.place.set(`${r.resource}:${r.action}`, r.allowed)
      for (const r of rows.filter((x) => x.role !== 'ALL')) ctx.place.set(`${r.resource}:${r.action}`, r.allowed)
    }
  }
  cache.set(user.id, { at: Date.now(), ctx })
  return ctx
}

/** Fills the request's context once the session is known. Never throws. */
export async function fillPermissionContext(store: Store, user: { id: string; role: string }): Promise<void> {
  store.userId = user.id
  try {
    store.ctx = await loadPermissionContext(user)
  } catch (error) {
    console.error('[PERMISSION_CONTEXT_LOAD_FAILED]', error)
  }
}

/** Call after a person's or a place's settings change (null = everybody). */
export function forgetPermissionContext(userId: string | null = null) {
  if (userId) cache.delete(userId)
  else cache.clear()
}
onRightsChanged(forgetPermissionContext)
