/** Batch B (owner 5/12): GET — the family's own sheet: every open invoice of the children + instalment parts. */
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { familySheet } from '@/lib/family-invoice/engine'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  try { return successResponse(await familySheet(f.guardian.id)) } catch (e) { console.error('[FAMILY_SHEET]', e); return errors.internal() }
}
