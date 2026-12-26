/** A private event (S1193, S1194): GET its host and money, PUT makes it private / changes the host, POST { amount? } issues the invoice. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { z } from 'zod'
import { agree, hostView, saveHost } from '@/lib/events/private'
import { withMonthLock } from '@/lib/month-close/with-lock'

const amount = z.object({ amount: z.number().min(0).max(10_000_000).nullish() })

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await hostView(user!, (await params).id)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveHost(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
export const POST = withMonthLock(async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await agree(user!, (await params).id, amount.parse((await req.json().catch(() => null)) ?? {})), 'Issued') } catch (e) { return fail(e) }
})
