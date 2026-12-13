/**
 * The one place for courses (owner 13/12).
 * GET  — every course with its levels, curriculum state, display state, groups, students and what is still missing (each part
 *        only when the person may read it). POST — a new course: track + course + its levels in one step.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { createHubCourse, hubItems, type NewCourse } from '@/lib/courses/hub-engine'
import { hubUser } from '@/lib/courses/hub-http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const u = await hubUser()
  if ('error' in u) return u.error
  return successResponse({ items: await hubItems(u.user, u.access), access: u.access })
}

const age = z.number().int().min(0).max(100).nullish()
const schema = z.object({
  name: z.string().trim().min(2).max(100), minAge: age, maxAge: age, description: z.string().trim().max(500).nullish(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
  levels: z.number().int().min(1).max(24), months: z.number().int().min(1).max(24), sessions: z.number().int().min(1).max(200),
  pricingType: z.enum(['MONTHLY', 'FULL_LEVEL']), price: z.number().positive().max(1_000_000),
}).refine((d) => d.minAge == null || d.maxAge == null || d.minAge <= d.maxAge, { message: 'The smallest age is bigger than the biggest · أصغر سن أكبر من أكبر سن', path: ['maxAge'] })

export async function POST(request: NextRequest) {
  const u = await hubUser()
  if ('error' in u) return u.error
  const role = u.user.role as Role
  if (!checkPermission(role, 'class_sections', 'create') || !checkPermission(role, 'subject_offerings', 'create')) return errors.forbidden()
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const made = await createHubCourse(u.user.id, parsed.data as NewCourse)
  if (made === 'NAME_TAKEN') return errors.conflict('There is already a course with this name · فيه كورس بالاسم ده')
  return createdResponse(made)
}
