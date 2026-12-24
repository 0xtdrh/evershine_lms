/**
 * Partners B1 — everything of ONE partner that the portal is built on.
 * GET  /api/partners/[id]/portal — way of working, switches, check before the start, programmes + groups, accounts, seats, «asleep?».
 * POST /api/partners/[id]/portal { action, … } — coop.save | check.tick | programme.save | programme.group | person.add |
 *      person.change | seat.save. RBAC: read = partners:read, every change = partners:update.
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { categoryOfKind, cleanCoops, cleanSwitches } from '@/lib/partner-portal/rules'
import { addPerson, changePerson, listPeople, listProgrammes, listSeats, leadOptions, saveCoop, saveProgramme, saveSeat, setGroupProgramme, applyProgramme, setupState, sleepStates, tickSetup } from '@/lib/partner-portal/staff'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  const { id } = await params
  const p = await prisma.partner.findUnique({ where: { id }, select: { id: true, name: true, kind: true, category: true, coops: true, switches: true, setupRequired: true, accountManagerId: true, leadCampusId: true } })
  if (!p) return errors.notFound('Partner')
  const [setup, programmes, people, seats, sleep, lead] = await Promise.all([setupState(id), listProgrammes(id), listPeople(id), listSeats(id), sleepStates(), leadOptions()])
  return successResponse({
    partner: { id: p.id, name: p.name, kind: p.kind, category: p.category ?? categoryOfKind(p.kind), coops: cleanCoops(p.coops), switches: cleanSwitches(p.switches), setupRequired: p.setupRequired, accountManagerId: p.accountManagerId, leadCampusId: p.leadCampusId },
    setup, ...programmes, people, seats, sleep: sleep.find((s) => s.id === id) ?? null, lead,
    // S2422: the partner's places, to give a person one branch
    places: await prisma.campus.findMany({ where: { partnerId: id }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  })
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'update')
  if (denied) return denied
  const { id } = await params
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const me = session.user.id
  switch (b.action) {
    case 'coop.save': return outcome(await saveCoop(id, b), 'Saved · اتحفظ')
    case 'check.tick': return outcome(await tickSetup(me, id, String(b.key ?? ''), b.done !== false), 'Saved · اتحفظ')
    case 'programme.save': return outcome(await saveProgramme(me, id, typeof b.id === 'string' && b.id ? b.id : null, b), 'Saved · اتحفظ')
    // S1131: + grade (the class's school year); a class that has not begun takes the plan's level
    case 'programme.group': return outcome(await setGroupProgramme(id, String(b.groupId ?? ''), typeof b.programmeId === 'string' && b.programmeId ? b.programmeId : null, b.grade === undefined ? undefined : typeof b.grade === 'string' ? b.grade : null), 'Saved · اتحفظ')
    case 'programme.apply': return outcome(await applyProgramme(id, String(b.programmeId ?? ''), Array.isArray(b.groupIds) ? b.groupIds.filter((x): x is string => typeof x === 'string') : null), 'Done · اتعمل')
    case 'person.add': return outcome(await addPerson(me, id, b, { allowManager: true }), 'Account added · الحساب اتضاف')
    case 'person.change': return outcome(await changePerson(me, id, String(b.personId ?? ''), b, { byManager: false }), 'Saved · اتحفظ')
    case 'seat.save': return outcome(await saveSeat(me, id, b), 'Saved · اتحفظ')
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
