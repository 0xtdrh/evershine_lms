/** «Continue in a group» (owner 21/12): the company's and each branch's choices. GET (events:update) · PUT { campusId|null, layer } (events:approve) */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { fail, staff } from '@/lib/events/http'
import { goStore, saveGoLayer } from '@/lib/events/go'
import { DEFAULT_GO } from '@/lib/events/go-rules'

async function view() {
  const [store, campuses, users, tests] = await Promise.all([
    goStore(),
    prisma.campus.findMany({ where: { isActive: true, kind: { in: ['MAIN', 'PARTNER'] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY'] as never[] } }, select: { id: true, displayName: true, email: true }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.testDef.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, titleAr: true, titleEn: true }, take: 50 }),
  ])
  const { publicCatalog } = await import('@/lib/site/courses-store')
  return { company: store.company, layers: store.campuses, defaults: DEFAULT_GO, places: campuses, users: users.map((u) => ({ id: u.id, name: u.displayName || u.email })), tests: tests.map((t) => ({ slug: t.slug, title: t.titleAr || t.titleEn })), courses: (await publicCatalog()).map((c) => ({ slug: c.slug, title: c.title.ar || c.title.en || c.slug })) }
}

export async function GET() {
  const { error } = await staff('update')
  if (error) return error
  try { return successResponse(await view()) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { campusId?: string | null; layer?: unknown }
    await saveGoLayer(user!.id, b.campusId || null, b.layer ?? {})
    return successResponse(await view(), 'Saved')
  } catch (e) { return fail(e) }
}
