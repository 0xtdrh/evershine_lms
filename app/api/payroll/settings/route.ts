/** GET / PUT the payroll settings (refund days of a new student, how many paid months are counted again). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/payroll/http'
import { payrollSettings, savePayrollSettings } from '@/lib/payroll/engine'
import { payrollSettingsSchema } from '@/lib/payroll/rules'

export async function GET() {
  const g = await gate('read')
  if (g.error) return g.error
  return successResponse(await payrollSettings())
}
export async function PUT(req: NextRequest) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = payrollSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await savePayrollSettings({ refundDays: v.data.refundDays, settleMonths: v.data.settleMonths }, g.user.id, g.user.role)) } catch (e) { return failure(e) }
}
