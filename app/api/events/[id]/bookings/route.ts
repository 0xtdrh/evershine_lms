/**
 * The branch desk books an event for a family (events:create): by mobile — the family account is found or made
 * (like the branch-desk register), new children are added to it, then the normal booking (invoice, wallet, waiting list).
 * Body: { phone, firstName, lastName, children: [{ memberId? | studentId? | firstName, lastName?, dob, gender }], adults?, photoConsent?, note? }
 */
import { isRealDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors } from '@/lib/api-response'
import { book, eventFor } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

const body = z.object({
  phone: z.string().trim().min(8).max(20),
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(1).max(60),
  children: z.array(z.object({
    memberId: z.string().max(40).optional().nullable(), studentId: z.string().max(40).optional().nullable(),
    firstName: z.string().trim().max(60).optional(), lastName: z.string().trim().max(60).optional(), dob: z.string().refine(isRealDay).optional(), gender: z.enum(['MALE', 'FEMALE']).optional(),
    days: z.array(z.string().refine(isRealDay)).max(60).nullish(),
  })).min(1).max(8),
  adults: z.number().int().min(0).max(6).optional(),
  photoConsent: z.boolean().optional().nullable(),
  note: z.string().trim().max(300).optional().nullable(),
  /** batch 5: a scholarship seat, a trip's signed paper, the address of the tools box */
  grant: z.boolean().optional(),
  permission: z.object({ name: z.string().trim().max(120).nullish(), emergency: z.string().trim().max(20).nullish() }).nullish(),
  shipping: z.object({ address: z.string().trim().max(300), phone: z.string().trim().max(20).nullish() }).nullish(),
})

async function POST_(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('create')
  if (error) return error
  // hunt 18/12: the desk also makes family accounts / adds children — the same right as the branch-desk register
  const { checkPermission } = await import('@/lib/rbac')
  if (!checkPermission(user!.role as never, 'family_accounts', 'create')) return errors.forbidden()
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try {
    const id = (await params).id
    const event = await eventFor(user!, id)
    const acc = await import('@/lib/accounts/engine')
    const phone = acc.canonicalPhone(v.data.phone)
    if (!phone) return errors.badRequest('Check the mobile number · راجع رقم الموبايل')
    let guardianId = (await acc.accountByPhone(phone))?.id ?? null
    if (!guardianId) guardianId = (await acc.staffCreateAccount(user!.id, { who: 'PARENT', firstName: v.data.firstName, lastName: v.data.lastName, phone, members: [] } as never)).guardianId
    const { sameChild, askBirthDate } = await import('@/lib/accounts/same-child')
    const people = []
    const checkDates: string[] = []
    for (const c of v.data.children) {
      if (c.memberId || c.studentId) { people.push({ memberId: c.memberId ?? null, studentId: c.studentId ?? null, name: c.firstName ?? '', days: c.days ?? null }); continue }
      if (!c.firstName || !c.dob || !c.gender) return errors.badRequest('Each new child needs a name, birth date and boy / girl · كل طفل جديد محتاج اسم وتاريخ ميلاد وولد / بنت')
      const fam = await acc.familyOf(guardianId)
      // S1391: the same first name in this family = the same child; another birth date is checked by the office
      const same = sameChild(fam, { firstName: c.firstName, dob: c.dob })
      if (same) {
        people.push({ memberId: same.person.memberId, studentId: same.person.studentId, name: same.person.firstName, days: c.days ?? null })
        if (same.doubt) { checkDates.push(same.person.firstName); await askBirthDate(guardianId, same.person, c.dob, event.campusId) }
        continue
      }
      const m = await acc.addMember(guardianId, { firstName: c.firstName, lastName: c.lastName || v.data.lastName, dob: c.dob, gender: c.gender })
      people.push({ memberId: m.id, studentId: null, name: c.firstName, days: c.days ?? null })
    }
    const b = await book({ eventId: id, guardianId, people, adults: v.data.adults ?? 0, source: 'DESK', channel: 'DESK', photoConsent: v.data.photoConsent ?? null, termsAccepted: true, byUserId: user!.id, note: v.data.note ?? null, grant: v.data.grant, permission: v.data.permission ?? null, shipping: v.data.shipping ? { address: v.data.shipping.address ?? '', phone: v.data.shipping.phone ?? null } : null })
    return createdResponse({ ...b, checkDates }, 'Booked')
  } catch (e) { return fail(e) }
}
export const POST = withOnce(withMonthLock(POST_), async ({ user, params }) => {
  const { checkPermission } = await import('@/lib/rbac')
  return checkPermission(user.role, 'events', 'create') && checkPermission(user.role, 'family_accounts', 'create') && eventFor(user, params.id).then(() => true, () => false)
})
