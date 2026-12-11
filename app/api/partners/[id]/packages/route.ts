/**
 * Packages batch (S580): the packages of one partner body.
 * GET  — partners:read (cost / floor / profit only with partner_finance:read)
 * POST { action } — partners:update: lines (from a template or picks) | save | offer | accept | version | cancel;
 *        floorOk needs partner_finance:approve (a total below the catalog's lowest price).
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { outcome } from '@/lib/partners/http'
import { checkPermission } from '@/lib/rbac'
import { acceptByStaff, approveFloor, cancelPackage, linesFor, listPackages, listTemplates, newVersion, savePackage, sendOffer } from '@/lib/packages/engine'

type Ctx = { params: Promise<{ id: string }> }
const hideMoney = <T extends { packages: Record<string, unknown>[] }>(d: T) => ({ ...d, packages: d.packages.map((p) => ({ ...p, floor: null, cost: null, profit: null, marginPct: null, lines: (p.lines as Record<string, unknown>[]).map((l) => ({ ...l, minPrice: null, unitCost: null })) })) })

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  const data = await listPackages((await params).id)
  return successResponse(checkPermission(role, 'partner_finance', 'read') ? data : hideMoney(data as never))
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'update')
  if (denied) return denied
  const { id } = await params
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const me = session.user.id
  const pid = typeof b.packageId === 'string' ? b.packageId : ''
  switch (b.action) {
    case 'lines': {
      let picks = (Array.isArray(b.picks) ? b.picks : []) as { itemId: string; qty?: number; periods?: number }[]
      if (typeof b.templateId === 'string' && b.templateId) picks = (await listTemplates()).find((t) => t.id === b.templateId)?.lines ?? []
      const lines = await linesFor(picks.slice(0, 40).map((p) => ({ itemId: String(p?.itemId ?? ''), qty: Number(p?.qty) || 1, periods: Number(p?.periods) || 1 })))
      return successResponse(checkPermission(role, 'partner_finance', 'read') ? lines : lines.map((l) => ({ ...l, minPrice: null, unitCost: null })))
    }
    case 'save': return outcome(await savePackage(me, id, pid || null, b), 'Saved · اتحفظ')
    case 'offer': return outcome(await sendOffer(me, id, b), 'The link is ready · اللينك جاهز')
    case 'accept': return outcome(await acceptByStaff(id, pid), 'Accepted · اتوافق عليها')
    case 'version': return outcome(await newVersion(me, id, pid, b), 'New version · إصدار جديد')
    case 'cancel': return outcome(await cancelPackage(id, pid), 'Saved · اتحفظ')
    case 'floorOk': {
      const no = requirePermission(role, 'partner_finance', 'approve')
      if (no) return no
      return outcome(await approveFloor(me, pid), 'Approved · اتوافق')
    }
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
