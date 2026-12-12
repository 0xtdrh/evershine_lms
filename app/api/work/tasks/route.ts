/**
 * S141 tasks. GET ?scope=MINE|GIVEN|TEAM&projectId=&status=OPEN|TODO|DOING|DONE — the list (late first).
 * POST { title, notes?, assigneeId?, dueDate?, priority?, repeat?, projectId? } — a task (for someone else: work_tasks:create).
 */
import { NextRequest } from 'next/server'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, successResponse } from '@/lib/api-response'
import { listTasks, peopleWithLoad, saveTask } from '@/lib/work/engine'
import { taskSchema } from '@/lib/work/schema'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    const scope = (['MINE', 'GIVEN', 'TEAM'].includes(sp.get('scope') ?? '') ? sp.get('scope') : 'MINE') as 'MINE' | 'GIVEN' | 'TEAM'
    const [{ tasks, counts }, list] = await Promise.all([listTasks(user!, { scope, projectId: sp.get('projectId'), status: sp.get('status') }), peopleWithLoad(user!)])
    return successResponse({ tasks, counts, people: list, me: user!.id, canGive: checkPermission(user!.role as never, 'work_tasks', 'create'), canSeeTeam: checkPermission(user!.role as never, 'work_tasks', 'read') })
  } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return createdResponse(await saveTask(user!, null, taskSchema.parse(await request.json()) as never), 'Saved · اتحفظت') } catch (e) { return fail(e) }
}
