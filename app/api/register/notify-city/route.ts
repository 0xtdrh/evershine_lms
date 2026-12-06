/** Registration د1 (owner 6/12): POST — a signed-in family whose city has no branch: «tell me when you open here» (CRM tag). */
import { successResponse, errors } from '@/lib/api-response'
import { notifyWhenOpen } from '@/lib/register/engine'
import { fail, who } from '@/lib/register/http'

export async function POST() {
  const w = await who()
  if (w.error) return w.error
  if (w.who!.kind !== 'FAMILY') return errors.forbidden()
  try { return successResponse(await notifyWhenOpen(w.who!.guardianId)) } catch (e) { return fail(e) }
}
