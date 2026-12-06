/** 1-ج: POST — «save and tell the families» now (groups with period times). The day-before and «back to normal» messages stay automatic. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { notifyNow } from '@/lib/periods/engine'
import { periodFailure, periodsGate } from '@/lib/periods/http'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await periodsGate('update')
  if (g.error) return g.error
  try { return successResponse(await notifyNow(g.user, (await params).id)) } catch (e) { return periodFailure(e) }
}
