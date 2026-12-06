/** Registration د5 S420: GET — the family's welcome cards (?ids=<bookingIds> after registering); the desk passes ?guardianId=. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { welcomeCards } from '@/lib/register/welcome-engine'
import { fail, who } from '@/lib/register/http'

export async function GET(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  const p = req.nextUrl.searchParams
  const guardianId = w.who!.kind === 'FAMILY' ? w.who!.guardianId : p.get('guardianId')
  if (!guardianId) return errors.badRequest('guardianId')
  const ids = p.get('ids')?.split(',').filter(Boolean).slice(0, 10)
  try { return successResponse(await welcomeCards(guardianId, ids?.length ? ids : undefined)) } catch (e) { return fail(e) }
}
