/** 6-3: the choices for the editor — branches, tracks, levels, active groups, published forms (names only). spotlight:read. */
import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { formsWhere } from '@/lib/forms/engine'
import { loadPlaces } from '@/lib/places/server'
import { fail, staff } from '@/lib/spotlight/http'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const p = await loadPlaces(user!)
    const placeWhere = p.all ? {} : { id: { in: p.campusIds } }
    const [campuses, tracks, levels, groups, forms] = await Promise.all([
      prisma.campus.findMany({ where: { isActive: true, ...placeWhere }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.track.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.level.findMany({ where: { isActive: true }, select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] }),
      prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, ...(p.all ? {} : { campusId: { in: p.campusIds } }) }, select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 300 }),
      prisma.formDef.findMany({ where: { AND: [await formsWhere(user!), { status: 'PUBLISHED' }] }, select: { id: true, titleEn: true, titleAr: true }, orderBy: { updatedAt: 'desc' }, take: 100 }),
    ])
    return successResponse({
      campuses, tracks,
      levels: levels.map((l) => ({ id: l.id, name: `${l.subject.name} · ${l.name}` })),
      groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName}`.trim() })),
      forms: forms.map((f) => ({ id: f.id, name: f.titleAr || f.titleEn, nameEn: f.titleEn || f.titleAr })),
    })
  } catch (e) { return fail(e) }
}
