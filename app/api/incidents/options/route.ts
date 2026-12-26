/** S547: for the report form — my groups and places; ?groupId = its children; ?name = children by name. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { reportOptions } from '@/lib/incidents/engine'
import { failed, reporter } from '@/lib/incidents/http'

export async function GET(req: NextRequest) {
  const { error, user } = await reporter()
  if (error) return error
  const p = req.nextUrl.searchParams
  try { return successResponse(await reportOptions(user!, { groupId: p.get('groupId'), name: p.get('name') })) } catch (e) { return failed(e) }
}
