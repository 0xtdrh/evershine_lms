/**
 * 6-6 (S129): GET ?campusId= — the best groups with seats for the child's age and the result's course.
 * Registration د4 (owner 6/12): groups / prices only for someone signed in; a visitor gets { top: [], signIn: true }.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { successResponse } from '@/lib/api-response'
import { resultSuggestions } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const user = (await auth())?.user
  if (!user) return successResponse({ top: [], signIn: true })
  try { return successResponse(await resultSuggestions((await params).token, req.nextUrl.searchParams.get('campusId'), user.id)) } catch (e) { return fail(e) }
}
