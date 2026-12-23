/** GET / PUT /api/profitability/settings — how shared costs are split (step 4). Read: business_growth:read; save: update (company-wide people only). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { loadPlaces } from '@/lib/places/server'
import { profitSettings, saveProfitSettings, type ProfitSettings } from '@/lib/profit/engine'
import { BASES } from '@/lib/profit/rules'

export const dynamic = 'force-dynamic'

const schema = z.object({
  methods: z.object({ branch: z.enum(BASES), company: z.enum(BASES) }),
  lowMarginPct: z.number().min(0).max(90),
  companyCampusIds: z.array(z.string().max(40)).max(50),
  companyCategoryKeys: z.array(z.string().max(40)).max(50),
  defaultSessionMinutes: z.number().int().min(15).max(600),
  // S1720 / S1725: an old screen that does not send them keeps what was saved
  lossAlerts: z.boolean().optional(),
  expensesReminderDay: z.number().int().min(1).max(28).optional(),
})

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'read')) return errors.forbidden()
  return successResponse(await profitSettings())
}

export async function PUT(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'update') || role === 'BRANCH_MANAGER') return errors.forbidden()
  if (!(await loadPlaces({ id: session.user.id, role })).all) return errors.forbidden()
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.badRequest('Bad settings')
  const was = await profitSettings()
  await saveProfitSettings({ ...p.data, lossAlerts: p.data.lossAlerts ?? was.lossAlerts, expensesReminderDay: p.data.expensesReminderDay ?? was.expensesReminderDay } as ProfitSettings, session.user.id)
  return successResponse(await profitSettings())
}
