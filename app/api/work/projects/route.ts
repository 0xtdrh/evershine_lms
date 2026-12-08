/**
 * S141 projects. GET — the projects this person sees (+ progress) and the ready templates.
 * POST { title, description?, templateKey?, startDate, dueDate?, ownerId?, people? } — a project, empty or from a template (work_tasks:create).
 * PATCH { id, status: ACTIVE | DONE | CANCELLED }.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createProject, listProjects, setProjectStatus } from '@/lib/work/engine'
import { allTemplates } from '@/lib/work/templates-engine'
import { fail, worker } from '@/lib/work/http'
import { realDay } from '@/lib/validation/day'

export const dynamic = 'force-dynamic'
const ymd = realDay()

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse({ projects: await listProjects(user!), templates: (await allTemplates()).filter((t) => t.active) }) } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({
      title: z.string().trim().min(2).max(200), description: z.string().max(3000).nullable().optional(), templateKey: z.string().max(40).nullable().optional(),
      startDate: ymd, dueDate: ymd.nullable().optional(), ownerId: z.string().max(40).nullable().optional(), people: z.record(z.string(), z.string().max(40)).optional(),
    }).parse(await request.json())
    return createdResponse(await createProject(user!, v as never), 'Saved · اتحفظ')
  } catch (e) { return fail(e) }
}

export async function PATCH(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ id: z.string().max(40), status: z.enum(['ACTIVE', 'DONE', 'CANCELLED']) }).parse(await request.json())
    return successResponse(await setProjectStatus(user!, v.id!, v.status!))
  } catch (e) { return fail(e) }
}
