/** 6-8: GET — what each child's file is missing (school, experience) · POST { person, school?, experience? } — fill it. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { fillGaps, profileGaps } from '@/lib/register/profile-gaps'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  try { return successResponse(await profileGaps(f.guardian.id)) } catch { return errors.internal() }
}

const schema = z.object({ person: z.string().min(3).max(60), school: z.string().trim().max(120).nullish(), experience: z.string().trim().max(300).nullish() })

export async function POST(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return successResponse(await fillGaps(f.guardian.id, parsed.data.person, parsed.data)) }
  catch (e) { return (e as Error).message === 'NOT_FOUND' ? errors.notFound('Not in your family · مش في عيلتك') : errors.internal() }
}
