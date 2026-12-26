/**
 * S2433 (owner 24/12: «when we grow, fewer things should come to me») — who receives each TEAM notification, as a setting.
 * Pure: no Prisma. Server: ./recipients.ts. Tests: tests/loss-rules.test.ts.
 *  - No rule for an event = exactly what happens today (the people the code picks by permission / place).
 *  - A rule keeps, of those people, only the chosen ROLES / JOB TITLES, plus the named PEOPLE always; when the code knows the
 *    place it also adds the people of those roles / titles in that place.
 *  - ownerDigest: Super Admins do not get it at once — it waits for ONE summary at the end of the day.
 */

export interface RecipientRule { roles: string[]; jobTitleIds: string[]; userIds: string[]; ownerDigest: boolean }
export type RecipientRules = Record<string, RecipientRule>

export const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] as const

const ids = (v: unknown, max = 50) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 40)))].slice(0, max) : [])

/** Keep only known events + known roles; an empty rule (nothing chosen, no digest) is dropped = back to today's way. */
export function cleanRules(raw: unknown, knownKeys: Iterable<string>): RecipientRules {
  const known = new Set(knownKeys)
  const out: RecipientRules = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!known.has(k) || !v || typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    const rule: RecipientRule = {
      roles: ids(r.roles, 10).filter((x) => (STAFF_ROLES as readonly string[]).includes(x)),
      jobTitleIds: ids(r.jobTitleIds),
      userIds: ids(r.userIds),
      ownerDigest: r.ownerDigest === true,
    }
    if (rule.roles.length || rule.jobTitleIds.length || rule.userIds.length || rule.ownerDigest) out[k] = rule
  }
  return out
}

/** Does the rule choose people (roles / titles / names), or only switch the owner's summary on? */
export const filters = (r: RecipientRule) => r.roles.length > 0 || r.jobTitleIds.length > 0 || r.userIds.length > 0

export interface Person { id: string; role: string; jobTitleId?: string | null }

/**
 * base  = the people the code picked (today's way) · extra = people of the rule's roles / titles in the place + named people.
 * Returns who gets it now and which Super Admins get it in the evening summary instead.
 */
export function pickRecipients(base: Person[], rule: RecipientRule | null | undefined, extra: Person[] = []): { now: string[]; held: string[] } {
  if (!rule) return { now: [...new Set(base.map((p) => p.id))], held: [] }
  const allowed = (p: Person) => rule.userIds.includes(p.id) || rule.roles.includes(p.role) || (!!p.jobTitleId && rule.jobTitleIds.includes(p.jobTitleId))
  const pool = new Map<string, Person>()
  for (const p of [...base, ...(filters(rule) ? extra : [])]) if (!pool.has(p.id)) pool.set(p.id, p)
  const chosen = [...pool.values()].filter((p) => !filters(rule) || allowed(p))
  // the owner's summary: every Super Admin the system would have told (or the rule chose) — unless named by hand
  const held = rule.ownerDigest ? [...pool.values()].filter((p) => p.role === 'SUPER_ADMIN' && !rule.userIds.includes(p.id)).map((p) => p.id) : []
  return { now: chosen.map((p) => p.id).filter((id) => !held.includes(id)), held }
}

/** The one evening summary: «7 notifications waited for you: 3 × Group may lose, 4 × Late tasks». */
export function digestText(items: { type: string; title: string; titleAr?: string | null }[], label: (type: string) => [en: string, ar: string]) {
  const byType = new Map<string, number>()
  for (const i of items) byType.set(i.type, (byType.get(i.type) ?? 0) + 1)
  const rows = [...byType.entries()].sort((a, b) => b[1] - a[1])
  return {
    title: `${items.length} notification${items.length === 1 ? '' : 's'} waited for your summary`,
    titleAr: `ملخصك: ${items.length} تنبيه اتجمعوا ليك`,
    message: rows.map(([t, n]) => `${n} × ${label(t)[0]}`).join(' · '),
    messageAr: rows.map(([t, n]) => `${label(t)[1]}: ${n}`).join(' · '),
  }
}
