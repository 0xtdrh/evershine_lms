/** KITS STAGE 1 (owner decision 4): parts that came back missing with each instructor (30 days) — for the manager, never deducted. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { invFailure, invGate } from '@/lib/inventory/http'
import { teacherMissingReport } from '@/lib/inventory/overview'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await invGate('approve')
  if (g.error) return g.error
  try { return successResponse(await teacherMissingReport(g.places)) } catch (e) { return invFailure(e) }
}
