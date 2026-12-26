/** S2799: who approves the money. GET = account_management:update; PUT = Super Admin only: limits, the expense that waits, and the branch manager's expenses permission together. */
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { limitTable, saveLimits } from '@/lib/approvals/engine'
import { amountsOf, modeOf, modeSchema, tableFor, type Amounts } from '@/lib/approvals/mode'
import { staffGate } from '@/lib/staff/http'
import { getTreasurySettings, saveTreasurySettings } from '@/lib/treasury/engine'
import { upsertRolePermission } from '@/lib/admin/permission-manager'
import { reloadPermissionOverrides } from '@/lib/rbac-overrides'
import { securityAlert } from '@/lib/security/alerts'

export const dynamic = 'force-dynamic'
const GIVEN = ['read', 'approve'] as const
const state = async () => {
  const [table, t, rows] = await Promise.all([limitTable(), getTreasurySettings(), prisma.rolePermission.findMany({ where: { role: 'BRANCH_MANAGER', resource: 'expenses', isEnabled: true }, select: { action: true } })])
  return { mode: modeOf(table), amounts: amountsOf(table), expenses: GIVEN.every((a) => rows.some((r) => r.action === a)), expenseFrom: t.expenseApprovalOn ? t.expenseApprovalFrom : 0, weeklyFrom: t.expenseWeeklyFrom, on: t.expenseApprovalOn }
}
export async function GET() {
  const g = await staffGate('act')
  return g.err ?? successResponse(await state())
}
export async function PUT(req: Request) {
  const g = await staffGate('act')
  if (g.err) return g.err
  if (g.user!.role !== 'SUPER_ADMIN') return errors.forbidden('Only the owner · المالك بس')
  const v = modeSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const d = v.data, by = g.user!.id, before = await state()
  await saveLimits(tableFor(await limitTable(), d.mode, d.amounts as Amounts), by)
  await saveTreasurySettings({ expenseApprovalOn: true, expenseApprovalFrom: d.expenseFrom, expenseWeeklyFrom: d.weeklyFrom }, by)
  if (d.expenses !== before.expenses) {
    for (const action of GIVEN) await upsertRolePermission({ role: 'BRANCH_MANAGER', resource: 'expenses', action, isEnabled: d.expenses, reason: 'S2799', createdById: by })
    await reloadPermissionOverrides()
  }
  const who = d.mode === 'OWNER' ? { en: 'the owner approves everything', ar: 'المالك بيوافق على كل حاجة' } : { en: `the branch manager up to: refund ${d.amounts.REFUND}, expense ${d.amounts.EXPENSE}, discount ${d.amounts.DISCOUNT}%`, ar: `مدير الفرع لحد: استرداد ${d.amounts.REFUND}، مصروف ${d.amounts.EXPENSE}، خصم ${d.amounts.DISCOUNT}%` }
  await securityAlert('MONEY_RULES', { actorId: by, text: `Money approvals: ${who.en}`, textAr: `موافقات الفلوس: ${who.ar}` })
  return successResponse(await state())
}
