/**
 * Night 25/12 (S2526): who may do what is kept 30 s in memory (session, permissions, places). The site runs as several
 * copies of the server, and «forget» only reached the copy that saved: an account that was stopped, a permission taken away or
 * a branch removed kept working for up to 30 s on the others.
 *
 * Now every change that can take a right away leaves a small row (RateLimitHit, key `rights:<person>` or `rights:*`; those
 * rows are cleaned after 24 h) in the SAME save, and every copy looks for such rows every 3 s and forgets what they name.
 * One small indexed read per 3 s per copy. A failure changes nothing: the 30 s limit still holds.
 *
 * Imports nothing: lib/prisma.ts (through flush-on-write) and the memories themselves load it.
 */

const PREFIX = 'rights:'
const CHECK_MS = 3_000
/** longer than the 30 s memories + one look, so a memory filled while a save was still open is forgotten too */
const LOOK_BACK_MS = 40_000

/** A change of one of these fields (or any delete) can take a right away. `true` = every write. */
const PROFILE = ['campusId', 'isActive', 'partnerId']
const RIGHTS: Record<string, string[] | true> = {
  User: ['isActive', 'role', 'sessionsRevokedAt', 'jobTitleId', 'allLocations', 'partnerId', 'partnerRole', 'admin', 'secretary', 'branchManager', 'accountant', 'marketingStaff', 'teacher'],
  Admin: PROFILE, Secretary: PROFILE, BranchManager: PROFILE, Accountant: PROFILE, MarketingStaff: PROFILE, Teacher: PROFILE,
  RolePermission: true, UserPermissionOverride: true, LocationPermissionOverride: true, TemporaryGrant: true, StaffDeputy: true, JobTitle: true, JobTitlePermission: true,
  UserPlaceAccess: true, UserGroupAccess: true,
  SubjectOffering: ['teacherId', 'teacher'], SubstituteAssignment: true,
  ClassSection: ['status', 'completedAt'], // a finished group leaves its instructor's list
  Campus: ['partnerId', 'partner', 'isActive'], Partner: ['leadCampusId', 'accountManagerId', 'isActive'],
}

/** Whose rights this write may change: a person's id, '*' = many people, null = nobody's. */
export function rightsTouched(model: string | undefined, operation: string, args: unknown): string | null {
  const rule = model ? RIGHTS[model] : undefined
  if (!rule) return null
  const a = (args ?? {}) as { where?: { id?: unknown }; data?: unknown; update?: unknown }
  if (model === 'User' && operation.startsWith('create')) return null // a new account has no memory yet
  if (rule !== true && !operation.startsWith('delete')) {
    const rows = [a.data, a.update].flat().filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    if (!rows.some((r) => rule.some((f) => r[f] !== undefined))) return null
  }
  return model === 'User' && typeof a.where?.id === 'string' ? a.where.id : '*'
}

interface Db { rateLimitHit: { create: (a: { data: { key: string } }) => PromiseLike<unknown>; findMany: (a: unknown) => PromiseLike<{ key: string }[]> } }

/** Tells every copy of the server. `db` = the save the change is made in, so nobody hears before it is really saved. */
export async function stampRights(db: unknown, who: string) {
  try { await (db as Db).rateLimitHit.create({ data: { key: `${PREFIX}${who}`.slice(0, 191) } }) } catch (e) { console.error('[RIGHTS_STAMP]', e) }
}

const listeners = new Set<(who: string | null) => void>()
/** A memory of rights says how to forget one person (null = everybody). */
export function onRightsChanged(forget: (who: string | null) => void) { listeners.add(forget) }

let lookedAt = 0
let looking: Promise<void> | null = null
/** Called at the start of every signed-in request (lib/auth.ts), before the memories are read. */
export async function hearRightsChanges(db: unknown): Promise<void> {
  if (looking) return looking
  if (Date.now() - lookedAt < CHECK_MS) return
  lookedAt = Date.now()
  looking = (async () => {
    try {
      const rows = await (db as Db).rateLimitHit.findMany({ where: { key: { startsWith: PREFIX }, createdAt: { gte: new Date(Date.now() - LOOK_BACK_MS) } }, select: { key: true }, distinct: ['key'], take: 500 })
      const who = rows.map((r) => r.key.slice(PREFIX.length))
      const all = who.includes('*') || who.length >= 500
      for (const forget of listeners) { if (all) forget(null); else for (const id of who) forget(id) }
    } catch (e) { console.error('[RIGHTS_LOOK]', e) } finally { looking = null }
  })()
  return looking
}
