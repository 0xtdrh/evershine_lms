/** Batch B (owner 5/12): GET — the family's own sheet: every open invoice of the children + instalment parts. */
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { familySheet } from '@/lib/family-invoice/engine'
import { parentMay } from '@/lib/family/access'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  // X13: money switched off for this parent → that child is left out
  try { return successResponse(await familySheet(f.guardian.id, { canSeeStudent: (id) => parentMay(f.session.user.id, id, 'MONEY') })) } catch (e) { console.error('[FAMILY_SHEET]', e); return errors.internal() }
}
