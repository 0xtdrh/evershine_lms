/**
 * One course for one child of the family (owner 13/12). GET ?person= — the whole course page + the ways to learn it.
 * POST { person, about: COURSE | ONE_TO_ONE } — «tell me when it opens»: the branch calls the family.
 */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { coursePageFor, wantCourse } from '@/lib/accounts/journey'
import { familyOf } from '@/lib/accounts/engine'
import { familySession } from '@/lib/accounts/portal'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'

type P = { params: Promise<{ slug: string }> }
const body = z.object({ person: z.string().min(1).max(60), about: z.enum(['COURSE', 'ONE_TO_ONE']) })

export async function GET(request: Request, { params }: P) {
  const f = await familySession()
  if (f.error) return f.error
  const key = new URL(request.url).searchParams.get('person')
  const person = (await familyOf(f.guardian.id)).find((p) => p.key === key)
  if (!person) return errors.notFound('Person')
  const page = await coursePageFor(f.guardian.id, person, (await params).slug)
  return page ? successResponse(page) : errors.notFound('Course')
}

export async function POST(request: Request, { params }: P) {
  const f = await familySession()
  if (f.error) return f.error
  const limited = await rateLimit(`course-want:${f.session.user.id}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const person = (await familyOf(f.guardian.id)).find((p) => p.key === parsed.data.person)
  if (!person) return errors.notFound('Person')
  const r = await wantCourse(f.guardian.id, person, (await params).slug, parsed.data.about)
  return r ? successResponse(r) : errors.notFound('Course')
}
