/**
 * Partners B1: who is asking the portal? One function for every portal API and page.
 *  - a PARTNER account → its own partner (checked in the database on every request: the account and the partner must be active);
 *  - staff with partners:read → a read-only look at a partner (`as=<partnerId>`) or the demo body of a way of working (`as=demo:<COOP>`, S792).
 * Nothing in the portal ever takes the partner from what the browser sends when the person is a partner.
 */
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { loadPlaces } from '@/lib/places/server'
import { cleanCoops, cleanSwitches, isCoop, isPartnerRole, type Coop, type PartnerRole, type PartnerSwitches } from './rules'

export interface PortalCtx {
  userId: string
  partnerId: string
  partnerName: string
  kind: string
  role: PartnerRole
  coops: Coop[]
  switches: PartnerSwitches
  /** staff looking at the portal: nothing can be changed and nothing is logged */
  preview: boolean
  /** the sample body of a way of working (S792): no database rows at all */
  demo: Coop | null
}
export type PortalAsk = { ok: true; ctx: PortalCtx } | { ok: false; status: 401 | 403 | 404; code: string }

export async function portalCtx(as?: string | null): Promise<PortalAsk> {
  const session = await auth()
  const me = session?.user
  if (!me?.id) return { ok: false, status: 401, code: 'UNAUTHORIZED' }

  if (me.role === 'PARTNER') {
    const u = await prisma.user.findUnique({ where: { id: me.id }, select: { isActive: true, partnerId: true, partnerRole: true } })
    if (!u?.isActive || !u.partnerId || !isPartnerRole(u.partnerRole)) return { ok: false, status: 403, code: 'NO_PARTNER' }
    const p = await prisma.partner.findUnique({ where: { id: u.partnerId }, select: { id: true, name: true, kind: true, isActive: true, coops: true, switches: true } })
    if (!p?.isActive) return { ok: false, status: 403, code: 'PARTNER_CLOSED' }
    return { ok: true, ctx: { userId: me.id, partnerId: p.id, partnerName: p.name, kind: p.kind, role: u.partnerRole, coops: cleanCoops(p.coops), switches: cleanSwitches(p.switches), preview: false, demo: null } }
  }

  // staff: a look only
  if (!checkPermission(me.role, 'partners', 'read')) return { ok: false, status: 403, code: 'FORBIDDEN' }
  const want = (as ?? '').trim()
  if (want.startsWith('demo:')) {
    const coop = want.slice(5)
    if (!isCoop(coop)) return { ok: false, status: 404, code: 'NOT_FOUND' }
    return { ok: true, ctx: { userId: me.id, partnerId: `demo:${coop}`, partnerName: DEMO_NAMES[coop], kind: DEMO_KINDS[coop], role: 'MANAGER', coops: [coop], switches: {}, preview: true, demo: coop } }
  }
  if (!want) return { ok: false, status: 404, code: 'NOT_FOUND' }
  const p = await prisma.partner.findUnique({ where: { id: want }, select: { id: true, name: true, kind: true, coops: true, switches: true } })
  if (!p) return { ok: false, status: 404, code: 'NOT_FOUND' }
  // a person limited to some places looks only at a partner whose places are ALL his (names of children are shown)
  const mine = await loadPlaces({ id: me.id, role: me.role })
  if (!mine.all) {
    const places = await prisma.campus.findMany({ where: { partnerId: p.id }, select: { id: true } })
    if (!places.length || places.some((c) => !mine.campusIds.includes(c.id))) return { ok: false, status: 403, code: 'FORBIDDEN' }
  }
  return { ok: true, ctx: { userId: me.id, partnerId: p.id, partnerName: p.name, kind: p.kind, role: 'MANAGER', coops: cleanCoops(p.coops), switches: cleanSwitches(p.switches), preview: true, demo: null } }
}

export const DEMO_NAMES: Record<Coop, string> = {
  HOSTING: 'سنتر المثال (تجربة)', PROGRAMME: 'مدرسة المثال (تجربة)', LICENCE: 'أكاديمية المثال (تجربة)', REFERRAL: 'مكتبة المثال (تجربة)', SPONSOR: 'شركة المثال (تجربة)', EVENTS: 'شريك الفعاليات (تجربة)',
}
const DEMO_KINDS: Record<Coop, string> = { HOSTING: 'CENTER', PROGRAMME: 'SCHOOL', LICENCE: 'ACADEMY', REFERRAL: 'OTHER', SPONSOR: 'COMPANY', EVENTS: 'OTHER' }

const LOG_EVERY_MS = 10 * 60_000
/** «who opened what»: one row per action (never for staff looks). Never breaks the request. */
export async function portalLog(ctx: PortalCtx, action: string, detail?: string | null) {
  if (ctx.preview) return
  try {
    const recent = await prisma.partnerPortalLog.findFirst({ where: { userId: ctx.userId, action: action.slice(0, 30), detail: detail ? detail.slice(0, 190) : null, createdAt: { gte: new Date(Date.now() - LOG_EVERY_MS) } }, select: { id: true } })
    if (recent) return
    await prisma.partnerPortalLog.create({ data: { partnerId: ctx.partnerId, userId: ctx.userId, action: action.slice(0, 30), detail: detail ? detail.slice(0, 190) : null } })
  } catch (err) { console.error('[partner-portal] log failed', err) }
}

/** Schools part ج (owner 16/12): a VIEWER («متابع», e.g. a class teacher) given some classes sees only those; [] = no class at all (owner 17/12)
 *  (a manager / coordinator, staff looking, or a viewer with no classes given yet). */
export async function viewerGroups(ctx: Pick<PortalCtx, 'role' | 'preview' | 'userId'>): Promise<string[] | null> {
  if (ctx.role !== 'VIEWER' || ctx.preview) return null
  const given = await prisma.userGroupAccess.findMany({ where: { userId: ctx.userId }, select: { classSectionId: true } })
  // owner 17/12: a class teacher with no class given sees NO class (was: every class) until the manager picks his classes
  return given.map((g) => g.classSectionId)
}
