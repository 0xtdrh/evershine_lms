/** S1287: GET — the family's trial report (no sign-in; the token is the key; never the instructor's private note). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publicReport } from '@/lib/trials/engine'
import { fail } from '@/lib/trials/http'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  try { return successResponse(await publicReport(token)) } catch (e) { return fail(e) }
}
