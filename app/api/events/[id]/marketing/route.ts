/**
 * Batch 3 — an event's marketing: GET the kit (texts' facts, links, posting plan, photos, numbers); PUT what changed; POST one
 * action: { add: { name | partnerId } } a channel · { cost: { linkId, cost } } what it cost · { words: { bookingId, show } }.
 * events:read / events:update (instructors only read, without money).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { addLink, kit, saveMarketing, setLinkCost, showWords } from '@/lib/events/marketing'
import { fail, staff } from '@/lib/events/http'

type P = { params: Promise<{ id: string }> }
const mayEdit = (role: string) => role !== 'TEACHER' && checkPermission(role as never, 'events', 'update')

export async function GET(_: NextRequest, { params }: P) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await kit(user!, (await params).id, mayEdit(user!.role))) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveMarketing(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
const action = z.union([
  z.object({ add: z.object({ name: z.string().optional(), partnerId: z.string().optional() }) }),
  z.object({ cost: z.object({ linkId: z.string().max(40), cost: z.number().min(0).max(1_000_000) }) }),
  z.object({ words: z.object({ bookingId: z.string().max(40), show: z.boolean() }) }),
])
export async function POST(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  if (!mayEdit(user!.role)) return errors.forbidden()
  const v = action.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const id = (await params).id
  try {
    if ('add' in v.data) return successResponse(await addLink(user!, id, v.data.add))
    if ('cost' in v.data) return successResponse(await setLinkCost(user!, id, v.data.cost.linkId!, v.data.cost.cost!))
    if ('words' in v.data) return successResponse(await showWords(user!, id, v.data.words.bookingId!, !!v.data.words.show))
    return errors.validation({ issues: [] } as never)
  } catch (e) { return fail(e) }
}
