/** S547 — what a partner reads about incidents at its places: kind, day, group, state and the words the manager wrote for it. Never a child's name. */
import { prisma } from '@/lib/prisma'
import { personPlaces, placeWhere, viewerGroups, type PortalCtx } from '@/lib/partner-portal/server'

export async function partnerIncidents(ctx: PortalCtx) {
  // a class teacher («viewer») does not read them: the managers and coordinators of the body do
  if (ctx.demo || ctx.role === 'VIEWER') return []
  const only = await viewerGroups(ctx)
  const places = await prisma.campus.findMany({ where: { partnerId: ctx.partnerId }, select: { id: true, name: true } })
  const mine = ctx.places?.length ? places.filter((p) => ctx.places!.includes(p.id)) : places
  const rows = await prisma.incident.findMany({
    where: { campusId: { in: mine.map((p) => p.id) }, partnerToldAt: { not: null }, ...(only && { OR: [{ classSectionId: null }, { classSectionId: { in: only } }] }) },
    orderBy: { happenedAt: 'desc' }, take: 50, select: { id: true, kind: true, status: true, happenedAt: true, campusId: true, classSectionId: true, notes: { where: { kind: 'PARTNER_TOLD' }, orderBy: { createdAt: 'desc' }, take: 1, select: { text: true } } },
  })
  const groups = await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId).filter((x): x is string => !!x) }, ...placeWhere(ctx) }, select: { id: true, className: true, sectionName: true } })
  return rows.map((r) => {
    const g = groups.find((x) => x.id === r.classSectionId)
    return { id: r.id, kind: r.kind, closed: r.status === 'CLOSED', at: r.happenedAt, place: mine.find((p) => p.id === r.campusId)?.name ?? '', group: g ? `${g.className} ${g.sectionName}`.trim() : null, text: r.notes[0]?.text ?? '' }
  })
}

/** Who at the body is told: its managers and coordinators who work at this place. */
export async function managersOf(partnerId: string, campusId: string): Promise<string[]> {
  const people = await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', isActive: true, partnerRole: { in: ['MANAGER', 'COORDINATOR'] } }, select: { id: true } })
  const out: string[] = []
  for (const l of people) { const p = await personPlaces(l.id, partnerId); if (!p || p.includes(campusId)) out.push(l.id) }
  return out
}
