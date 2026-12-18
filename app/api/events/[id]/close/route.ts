/** Close a finished event: stamps, participation certificates, team pay. events:approve */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { closeEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const POST = withMonthLock(async (_: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await closeEvent(user!, (await params).id), 'Closed') } catch (e) { return fail(e) }
})
