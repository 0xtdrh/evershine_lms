/** 6-1-ب: GET ?person=<key>&guardianId=(staff)&dob=&campusId=&slug= — the cards for a known child (family / branch desk) or a new one. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { suggest } from '@/lib/register/engine'
import { fail, who } from '@/lib/register/http'
import { prisma } from '@/lib/prisma'
import { loadPlaces } from '@/lib/places/server'

export async function GET(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  const p = req.nextUrl.searchParams
  const guardianId = w.who!.kind === 'FAMILY' ? w.who!.guardianId : p.get('guardianId')
  const partnerId = w.who!.kind === 'FAMILY' ? w.who!.partnerId : guardianId ? (await prisma.guardian.findUnique({ where: { id: guardianId }, select: { partnerId: true } }))?.partnerId ?? null : null
  // S873 (owner 12/12, Claude's call): the desk may book in any branch, but its own branch comes first (and is marked) unless another is picked
  const campusId = p.get('campusId') || (w.who!.kind === 'STAFF' ? (await loadPlaces({ id: w.who!.userId, role: w.who!.role } as Parameters<typeof loadPlaces>[0])).primary : null)
  try {
    return successResponse(await suggest({ dob: p.get('dob'), person: p.get('person'), guardianId, partnerId, campusId, slug: p.get('slug'), byCity: w.who!.kind === 'FAMILY', showAll: p.get('all') === '1' }))
  } catch (e) { return fail(e) }
}
