/** S547: GET = one report · POST { action: NOTE | TOLD | PARTNER | FOLLOW | SEVERITY | CLOSE | REOPEN, … } = its next step (never edits what was written). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { act, incidentView } from '@/lib/incidents/engine'
import { failed, reporter } from '@/lib/incidents/http'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error, user } = await reporter()
  if (error) return error
  try { return successResponse(await incidentView(user!, (await params).id)) } catch (e) { return failed(e) }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { error, user } = await reporter()
  if (error) return error
  try { return successResponse(await act(user!, (await params).id, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
