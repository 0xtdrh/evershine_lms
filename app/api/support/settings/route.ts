/**
 * S142: request types — on / off, reply hours and responsible people per type, students may send, show answers while
 * writing. GET complaints:read · PUT complaints:export (same people as the complaints settings).
 * The complaint reply hours are kept in `complaints.settings` too (one number).
 */
import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { getComplaintSettings, getSupportSettings, saveComplaintSettings, saveSupportSettings } from '@/lib/complaints/engine'
import { helpStats } from '@/lib/support/engine'
import { staffNames } from '@/lib/contacts/contact-log'
import { mergeSupportSettings } from '@/lib/support/rules'

export const dynamic = 'force-dynamic'
const PEOPLE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING']

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'complaints', 'read')
  if (denied) return denied
  const [settings, people, help] = await Promise.all([
    getSupportSettings(),
    prisma.user.findMany({ where: { isActive: true, role: { in: PEOPLE_ROLES as never } }, select: { id: true, role: true }, take: 300 }),
    helpStats(),
  ])
  const names = await staffNames(people.map((p) => p.id))
  const list = people.map((p) => ({ id: p.id, name: names.get(p.id) ?? '—', role: String(p.role) })).sort((a, b) => a.name.localeCompare(b.name))
  return successResponse({ settings, help, people: list })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'complaints', 'export')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Invalid JSON')
  const old = await getComplaintSettings()
  const v = mergeSupportSettings(body, old.replyHours)
  const ids = Object.values(v.types).flatMap((t) => t.supervisorIds)
  const known = new Set((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } }) : []).map((u) => u.id))
  for (const t of Object.values(v.types)) t.supervisorIds = t.supervisorIds.filter((id) => known.has(id))
  await saveSupportSettings(v, session.user.id)
  if (v.types.COMPLAINT.replyHours !== old.replyHours) await saveComplaintSettings({ ...old, replyHours: Math.min(240, v.types.COMPLAINT.replyHours) }, session.user.id)
  return successResponse(v, 'Saved · اتحفظ')
}
