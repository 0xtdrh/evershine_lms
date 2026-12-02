/** S141 one task. PATCH { status } (move) or the task fields (change) · DELETE (the person who made it, or work_tasks:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { deleteTask, saveTask, setStatus, updateDetails } from '@/lib/work/engine'
import { taskSchema } from '@/lib/work/schema'
import { fail, worker } from '@/lib/work/http'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const id = (await params).id
    const body = await request.json()
    if (body && typeof body === 'object' && 'status' in body && Object.keys(body).length === 1) {
      const v = z.object({ status: z.enum(['TODO', 'DOING', 'DONE']) }).parse(body)
      return successResponse(await setStatus(user!, id, v.status!))
    }
    // batch 2: details — steps, proof, «the manager checks it», waits for, what it is about, postpone, the check itself
    if (body && typeof body === 'object' && 'details' in body) {
      const v = z.object({
        steps: z.array(z.object({ id: z.string().max(20).optional(), text: z.string().max(200), done: z.boolean().optional() })).max(30).optional(),
        stepToggle: z.string().max(20).optional(), proof: z.string().max(2000).nullable().optional(), needsCheck: z.boolean().optional(),
        dependsOnId: z.string().max(40).nullable().optional(), linkType: z.enum(['STUDENT', 'GROUP', 'INVOICE', 'FAMILY']).nullable().optional(), linkId: z.string().max(40).nullable().optional(),
        snooze: z.object({ until: z.string().max(10), reason: z.string().max(300) }).nullable().optional(), check: z.object({ ok: z.boolean(), note: z.string().max(300).nullable().optional() }).optional(),
      }).parse((body as { details: unknown }).details)
      return successResponse(await updateDetails(user!, id, v as never), 'Saved · اتحفظت')
    }
    return successResponse(await saveTask(user!, id, taskSchema.parse(body) as never), 'Saved · اتحفظت')
  } catch (e) { return fail(e) }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { await deleteTask(user!, (await params).id); return successResponse({ ok: true }, 'Deleted · اتمسحت') } catch (e) { return fail(e) }
}
