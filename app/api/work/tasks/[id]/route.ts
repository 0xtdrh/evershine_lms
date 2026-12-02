/** S141 one task. PATCH { status } (move) or the task fields (change) · DELETE (the person who made it, or work_tasks:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { deleteTask, saveTask, setStatus } from '@/lib/work/engine'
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
    return successResponse(await saveTask(user!, id, taskSchema.parse(body) as never), 'Saved · اتحفظت')
  } catch (e) { return fail(e) }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { await deleteTask(user!, (await params).id); return successResponse({ ok: true }, 'Deleted · اتمسحت') } catch (e) { return fail(e) }
}
