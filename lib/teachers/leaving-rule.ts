import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * S2581 (found by the security chat, 25/12): a group's special pay rule sits on the group's row, not on the instructor. Once the
 * group has another instructor, that row speaks of the NEW one, so the sessions the old one gave were priced with a rate that was
 * never his. The rule he had is written down at the moment he leaves, and his pay statement reads that, never the current row.
 */
export const LEFT_GROUP = 'INSTRUCTOR_LEFT_GROUP'
export const RULE_FIELDS = {
  overrideFixedAmount: true, overridePercentOfStudentPayment: true, overridePerSessionAmount: true, overrideOnlineFixedAmount: true,
  overrideOnlinePercent: true, overrideOnlinePerSessionAmount: true, overrideOneToOnePerSession: true,
} as const
export type GroupRule = Record<keyof typeof RULE_FIELDS, number | null>

/** Numbers only, every field present (a Decimal or a missing field never reaches the pay code). Pure. */
export function plainRule(r: Record<string, unknown> | null | undefined): GroupRule {
  const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))
  return Object.fromEntries(Object.keys(RULE_FIELDS).map((k) => [k, n(r?.[k])])) as GroupRule
}

/** The rule this instructor had in the group when he last left it; null = nothing was written (then: his place rate / his own default). Rows newest first. Pure. */
export function ruleWhenLeft(rows: { changes: unknown }[], teacherId: string): GroupRule | null {
  for (const { changes } of rows) {
    const c = changes as { teacherId?: string; rule?: Record<string, unknown> } | null
    if (c?.teacherId === teacherId) return plainRule(c.rule)
  }
  return null
}

/** Call BEFORE the instructor of these offerings changes, in the same transaction. Offerings with nobody, or already with `to`, are skipped. */
export async function keepLeavingRules(tx: Prisma.TransactionClient, where: Prisma.SubjectOfferingWhereInput, to: string | null, actorUserId: string): Promise<void> {
  const rows = await tx.subjectOffering.findMany({ where: { AND: [where, { teacherId: { not: null } }] }, select: { classSectionId: true, teacherId: true, ...RULE_FIELDS } })
  const data = rows.filter((o) => o.teacherId !== to).map(({ classSectionId, teacherId, ...rule }) => ({
    userId: actorUserId, action: LEFT_GROUP, entityType: 'ClassSection', entityId: classSectionId, changes: { teacherId, newTeacherId: to, rule: plainRule(rule) },
  }))
  if (data.length) await tx.auditLog.createMany({ data })
}

export async function leavingRule(groupId: string, teacherId: string): Promise<GroupRule | null> {
  const rows = await prisma.auditLog.findMany({ where: { entityType: 'ClassSection', entityId: groupId, action: LEFT_GROUP }, orderBy: { timestamp: 'desc' }, select: { changes: true } })
  return ruleWhenLeft(rows, teacherId)
}
