/** 6-4 CRM: the people a file can be given to + the places (inside the viewer's places). crm:read. */
import { accountName } from '@/lib/staff/account-name'
import { staffNames } from '@/lib/contacts/contact-log'
import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { loadPlaces, visibleUserIds } from '@/lib/places/server'
import { fail, staff } from '@/lib/crm/http'

const CRM_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING']

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const [ids, p] = await Promise.all([visibleUserIds(user!), loadPlaces(user!)])
    const [people, campuses] = await Promise.all([
      prisma.user.findMany({ where: { isActive: true, role: { in: CRM_ROLES as never[] }, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true, displayName: true, email: true, role: true }, orderBy: { displayName: 'asc' }, take: 300 }),
      prisma.campus.findMany({ where: p.all ? {} : { id: { in: p.campusIds } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ])
    const names = await staffNames(people.map((u) => u.id)) // the person's name, never the e-mail
    const ads = await prisma.adLink.findMany({ where: { active: true }, select: { id: true, name: true, code: true }, orderBy: { createdAt: 'desc' }, take: 50 })
    return successResponse({ ads, people: people.map((u) => ({ id: u.id, name: names.get(u.id) || accountName(u), role: u.role })), campuses, me: user!.id })
  } catch (e) { return fail(e) }
}
