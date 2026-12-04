/** GET / POST /api/job-titles — staff overhaul ب (owner 4/12): job titles. Super Admin only. */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { createTitle, ensureReadyTitles, listTitles } from '@/lib/job-titles/engine'
import { titleSchema } from '@/lib/job-titles/rules'
import { superAdmin, titleFail } from '@/lib/job-titles/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const w = await superAdmin()
  if (w.err) return w.err
  try {
    await ensureReadyTitles(w.user!.id)
    return successResponse(await listTitles())
  } catch (e) {
    return titleFail(e)
  }
}

export async function POST(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = titleSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return createdResponse(await createTitle(w.user!.id, p.data as never))
  } catch (e) {
    return titleFail(e)
  }
}
