/** 6-7-ب: GET / PUT the guarantee switches (company + branch / course / group), «decided by staff», window, refund to. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { guaranteeSettings, saveGuaranteeSettings } from '@/lib/guarantee/engine'
import { guaranteeSettingsSchema } from '@/lib/guarantee/rules'
import { fail, staff } from '@/lib/guarantee/http'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await guaranteeSettings()) } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveGuaranteeSettings(user!.id, guaranteeSettingsSchema.partial().parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
