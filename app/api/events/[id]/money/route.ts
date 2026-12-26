/** The event's account (S1197): GET; POST { expenseId, link } ties an expense; PUT { budget }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { eventMoney, linkEventExpense, setEventBudget } from '@/lib/events/money'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await eventMoney(user!, (await params).id)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await linkEventExpense(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await setEventBudget(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
