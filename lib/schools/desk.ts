/** Schools board: what staff set for a school (SchoolDesk) is changed by one person at a time, and never lost with a deleted partner. Server-only. */
import { Prisma } from '@prisma/client'
import { withNamedLock } from '@/lib/db/named-lock'
import { CrmError } from '@/lib/crm/engine'
import { EMPTY_DESK, deskFor } from './board-rules'
import { schoolKey } from './rules'

/** S2700: «these codes are free» and the save are one step, for every school. Never take it twice in one request. */
export const DESKS_BUSY = 'Somebody is saving a school now, try again · حد بيحفظ مدرسة دلوقتي، جرّب تاني'
const busy = (): never => { throw new CrmError('INVALID', DESKS_BUSY) }
export const withDesks = <T>(fn: () => Promise<T>) => withNamedLock('tn-school-desks', fn, busy, 20)

/**
 * S2702: the partner is being deleted. Its settings were moved to it from the school's file, so they go back to the oldest file (with
 * what that file kept of its own); with no file they go away, else the codes would stay taken by a school nobody sees. Answers the codes that are linked to nobody now.
 */
export async function giveDeskBack(tx: Prisma.TransactionClient, partnerId: string): Promise<string | null> {
  // its files as the board reads them: tied to it, or with its name (the first partner of that name has them)
  const [me, partners] = await Promise.all([tx.partner.findUnique({ where: { id: partnerId }, select: { name: true } }), tx.partner.findMany({ where: { kind: { in: ['SCHOOL', 'NURSERY'] } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true } })])
  const key = schoolKey(me?.name ?? ''), byName = !!key && (partners.find((p) => schoolKey(p.name) === key)?.id ?? partnerId) === partnerId
  const files = (await tx.crmContact.findMany({ where: { kind: 'SCHOOL', OR: [{ partnerId }, ...(byName ? [{ partnerId: null }] : [])] }, orderBy: { createdAt: 'asc' }, select: { id: true, partnerId: true, name: true, orgName: true } }))
    .filter((c) => c.partnerId === partnerId || schoolKey(c.orgName || c.name) === key)
  await tx.crmContact.updateMany({ where: { partnerId }, data: { partnerId: null } })
  const own = await tx.schoolDesk.findUnique({ where: { partnerId } })
  if (!own) return null
  const file = files[0]?.id
  if (!file) { await tx.schoolDesk.delete({ where: { id: own.id } }); return own.codeBatch }
  const its = await tx.schoolDesk.findUnique({ where: { contactId: file } })
  // the file's own codes come first, then what the partner had
  const { desk } = deskFor([...(its && its.id !== own.id ? [its] : []), { ...own, contactId: file, partnerId: null }], null, [file], new Set())
  if (its && its.id !== own.id) await tx.schoolDesk.delete({ where: { id: its.id } })
  const { schoolId, codeBatch, target, quietUntil, eventIds, badTimes } = { ...EMPTY_DESK, ...desk! }
  await tx.schoolDesk.update({ where: { id: own.id }, data: { contactId: file, partnerId: null, schoolId, codeBatch, target, quietUntil, eventIds: (eventIds ?? []) as Prisma.InputJsonValue, badTimes: (badTimes ?? []) as Prisma.InputJsonValue } })
  return own.codeBatch !== codeBatch ? own.codeBatch : null
}
