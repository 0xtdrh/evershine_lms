import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/**
 * Step 4 (owner 4/12, docs/design-step4.md) — temporary permissions, pure rules.
 * A Super Admin or an Admin gives a staff member an extra permission until a date (max 30 days); it ends by itself.
 * An Admin can never give a permission he does not have himself, nor give anything to himself. Each grant is logged and the
 * Super Admins are told; the person is told a day before it ends.
 */
export const GRANTERS = ['SUPER_ADMIN', 'ADMIN'] as const
export const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']
export const MAX_DAYS = 30
const DAY = 86_400_000

export interface GrantInput {
  granter: { id: string; role: string }
  target: { id: string; role: string; isActive: boolean }
  resource: string
  actions: string[]
  endsAt: Date
  reason: string
}

/** null = fine, else the reason (bilingual). `granterHas(resource, action)` = the granter's own effective permission. */
export function grantProblem(g: GrantInput, now: Date, granterHas: (resource: string, action: string) => boolean): string | null {
  if (!(GRANTERS as readonly string[]).includes(g.granter.role)) return 'Only a Super Admin or an Admin can give a temporary permission · السوبر أدمن أو الأدمن بس'
  if (g.granter.id === g.target.id) return 'You cannot give yourself a permission · مينفعش تدي نفسك صلاحية'
  if (!g.target.isActive || PORTAL.includes(g.target.role)) return 'Only an active staff member · لموظف شغال بس'
  if (g.target.role === 'SUPER_ADMIN') return 'A Super Admin already has everything · السوبر أدمن عنده كل حاجة'
  if (!g.actions.length) return 'Pick at least one action · اختار صلاحية واحدة على الأقل'
  if (g.reason.trim().length < 3) return 'Write the reason · اكتب السبب'
  if (g.endsAt.getTime() <= now.getTime()) return 'The end must be in the future · النهاية لازم تكون بعد دلوقتي'
  if (g.endsAt.getTime() - now.getTime() > MAX_DAYS * DAY + 60_000) return `At most ${MAX_DAYS} days · ${arCount(MAX_DAYS, AR_NOUN.day)} بالكتير`
  if (g.granter.role !== 'SUPER_ADMIN') {
    const missing = g.actions.filter((a) => !granterHas(g.resource, a))
    if (missing.length) return `You do not have this permission yourself (${missing.join(', ')}) · الصلاحية دي مش عندك إنت نفسك`
  }
  return null
}

export interface Grant { resource: string; actions: string[]; startsAt: Date; endsAt: Date; revokedAt: Date | null }

export const isActiveGrant = (g: Grant, now: Date) => !g.revokedAt && g.startsAt.getTime() <= now.getTime() && now.getTime() < g.endsAt.getTime()

/** The extra actions a person has now from grants (added on top of the normal permissions, never taking any away). */
export function extraActions(grants: Grant[], resource: string, now: Date): Set<string> {
  return new Set(grants.filter((g) => g.resource === resource && isActiveGrant(g, now)).flatMap((g) => g.actions))
}

/** Grants that end within the next 24 hours (the person is told once). */
export const endingSoon = (grants: (Grant & { warnedAt?: Date | null })[], now: Date) =>
  grants.filter((g) => isActiveGrant(g, now) && !g.warnedAt && g.endsAt.getTime() - now.getTime() <= DAY)
