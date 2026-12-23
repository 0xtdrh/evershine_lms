/**
 * S2433 (owner 24/12) — who receives each team notification (server). Pure rules: ./recipients-rules.ts.
 * Setting `notifications.recipients` (card on /dashboard/admin/notifications). Used by `notifyUsers` for STAFF events, so
 * every team notification that goes through it follows the owner's choice; no rule = today's way.
 * «The owner gets a summary only» → rows in NotificationHeld, sent as ONE OWNER_DIGEST notification by the daily job.
 * Never throws.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanRules, filters, pickRecipients, digestText, type Person, type RecipientRules } from './recipients-rules'

const KEY = 'notifications.recipients'
/** never routed: the summary itself, and errors for the system's owner */
const NEVER = new Set(['OWNER_DIGEST'])

let cache: { at: number; v: RecipientRules } | null = null
async function staffKeys(): Promise<string[]> {
  const { NOTIFICATION_EVENTS } = await import('./events')
  return NOTIFICATION_EVENTS.filter((e) => e.audience === 'STAFF' && !NEVER.has(e.key)).map((e) => e.key)
}
export async function recipientRules(): Promise<RecipientRules> {
  if (cache && Date.now() - cache.at < 30_000) return cache.v
  const v = cleanRules(await getSetting<unknown>(KEY, {}), await staffKeys())
  cache = { at: Date.now(), v }
  return v
}
export async function saveRecipientRules(raw: unknown, userId: string): Promise<RecipientRules> {
  const v = cleanRules(raw, await staffKeys())
  await setSetting(KEY, v, userId)
  cache = null
  return v
}

const PROFILE = { admin: true, secretary: true, branchManager: true, accountant: true, marketingStaff: true, teacher: true } as const
type Row = { id: string; role: string; jobTitleId: string | null; allLocations: boolean; admin: { campusId: string | null } | null; secretary: { campusId: string | null } | null; branchManager: { campusId: string | null } | null; accountant: { campusId: string | null } | null; marketingStaff: { campusId: string | null } | null; teacher: { campusId: string | null } | null }
const placeOf = (u: Row) => u.admin?.campusId ?? u.branchManager?.campusId ?? u.secretary?.campusId ?? u.accountant?.campusId ?? u.marketingStaff?.campusId ?? u.teacher?.campusId ?? null
const sel = { id: true, role: true, jobTitleId: true, allLocations: true, ...Object.fromEntries(Object.keys(PROFILE).map((k) => [k, { select: { campusId: true } }])) }

/** Who gets it now + which Super Admins wait for the summary. `ids` = the active people the code picked. */
export async function routeRecipients(key: string, ids: string[], campusId?: string | null): Promise<{ now: string[]; held: string[] }> {
  try {
    if (NEVER.has(key)) return { now: ids, held: [] }
    const rule = (await recipientRules())[key]
    if (!rule) return { now: ids, held: [] }
    const base = ids.length ? (await prisma.user.findMany({ where: { id: { in: ids } }, select: sel as never })) as unknown as Row[] : []
    let extra: Row[] = []
    if (filters(rule)) {
      const or: object[] = []
      if (rule.userIds.length) or.push({ id: { in: rule.userIds } })
      if (rule.jobTitleIds.length) or.push({ jobTitleId: { in: rule.jobTitleIds } })
      if (campusId && rule.roles.length) or.push({ role: { in: rule.roles } })
      const found = or.length ? ((await prisma.user.findMany({ where: { isActive: true, OR: or }, select: sel as never })) as unknown as Row[]) : []
      // named people always; role / title people only of this place (or of every place)
      extra = found.filter((u) => rule.userIds.includes(u.id) || u.role === 'SUPER_ADMIN' || !campusId || u.allLocations || !placeOf(u) || placeOf(u) === campusId)
    }
    const asPerson = (u: Row): Person => ({ id: u.id, role: String(u.role), jobTitleId: u.jobTitleId })
    return pickRecipients(base.map(asPerson), rule, extra.map(asPerson))
  } catch (e) {
    console.error('[NOTIFY_ROUTE]', key, e)
    return { now: ids, held: [] }
  }
}

/** Keep the notification for the owner's evening summary. */
export async function holdForDigest(userIds: string[], key: string, c: { title: string; titleAr?: string; relatedId?: string | null }) {
  if (!userIds.length) return 0
  try {
    await prisma.notificationHeld.createMany({ data: userIds.map((userId) => ({ userId, type: key, title: c.title.slice(0, 190), titleAr: c.titleAr ? c.titleAr.slice(0, 190) : null, relatedId: c.relatedId ?? null })) })
    return userIds.length
  } catch (e) {
    console.error('[NOTIFY_HOLD]', key, e)
    return 0
  }
}

/** Daily job: ONE summary per person for what waited; stamped so it is never sent twice. */
export async function ownerDigestJob() {
  const held = await prisma.notificationHeld.findMany({ where: { sentAt: null }, orderBy: { createdAt: 'asc' }, take: 5000 })
  if (!held.length) return { people: 0, items: 0 }
  const { NOTIFICATION_EVENTS, notifyUsers } = await import('./events')
  const { EVENT_AR } = await import('./events-ar')
  const label = (t: string): [string, string] => [NOTIFICATION_EVENTS.find((e) => e.key === t)?.label ?? t, EVENT_AR[t]?.[0] ?? t]
  const byUser = new Map<string, typeof held>()
  for (const h of held) byUser.set(h.userId, [...(byUser.get(h.userId) ?? []), h])
  for (const [userId, items] of byUser) {
    await notifyUsers([userId], 'OWNER_DIGEST', digestText(items, label))
    await prisma.notificationHeld.updateMany({ where: { id: { in: items.map((i) => i.id) } }, data: { sentAt: new Date() } })
  }
  return { people: byUser.size, items: held.length }
}

/** The people and job titles to choose from (settings screen). */
export async function recipientChoices() {
  const [users, titles] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] as never } }, select: { id: true, role: true }, take: 300 }),
    prisma.jobTitle.findMany({ where: { isActive: true }, select: { id: true, nameAr: true, nameEn: true }, orderBy: { sortOrder: 'asc' } }).catch(() => [] as { id: string; nameAr: string; nameEn: string }[]),
  ])
  const names = await (await import('@/lib/contacts/contact-log')).staffNames(users.map((u) => u.id))
  return { people: users.map((u) => ({ id: u.id, name: names.get(u.id) ?? u.id, role: String(u.role) })).sort((a, b) => a.name.localeCompare(b.name)), jobTitles: titles }
}
