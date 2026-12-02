/**
 * S159: a project's money. GET — budget, spent (its linked expenses), what is left, expenses to link.
 * PUT { budget } (the owner / the maker / managers) · POST { expenseId, link } (expenses:update — finance people).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { linkExpense, projectMoney, setBudget } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await projectMoney(user!, (await params).id)) } catch (e) { return fail(e) }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ budget: z.number().min(0).max(100_000_000).nullable() }).parse(await request.json())
    return successResponse(await setBudget(user!, (await params).id, v.budget ?? null))
  } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ expenseId: z.string().max(40), link: z.boolean() }).parse(await request.json())
    return successResponse(await linkExpense(user!, (await params).id, v.expenseId!, !!v.link))
  } catch (e) { return fail(e) }
}
