/** KITS STAGE 1: the settings (inventory.settings) — GET inventory:read, PUT inventory:approve. Works with the module off. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { invSettings, saveInvSettings } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await invGate('read', { module: false })
  if (g.error) return g.error
  try { return successResponse(await invSettings()) } catch (e) { return invFailure(e) }
}

export async function PUT(request: NextRequest) {
  const g = await invGate('approve', { module: false })
  if (g.error) return g.error
  const b = await body(request)
  if (!b || typeof b !== 'object') return errors.badRequest('settings · الإعدادات')
  try { return successResponse(await saveInvSettings({ ...(await invSettings()), ...(b as object) }, g.user.id)) } catch (e) { return invFailure(e) }
}
