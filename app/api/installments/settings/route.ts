/** Batch B (owner 5/12): GET / PUT — the instalment plans (company, per level, per group) + reminder days. Read: fees:read · change: fees:update for Admins (Super Admin / Admin / Accountant by the matrix). */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { installmentSettings, saveInstallmentSettings } from '@/lib/installments/engine'
import { plansSettingsSchema } from '@/lib/installments/rules'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'fees', 'read')) return errors.forbidden()
  return successResponse(await installmentSettings())
}

export async function PUT(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['SUPER_ADMIN', 'ADMIN'].includes(session.user.role as string) || !checkPermission(session.user.role as never, 'fees', 'update')) return errors.forbidden()
  const p = plansSettingsSchema.partial().safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return successResponse(await saveInstallmentSettings(session.user.id as string, p.data as never), 'Saved · اتحفظ')
}
