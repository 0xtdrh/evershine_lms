/** 6-6: GET — a published test's cover (title, intro, who answers, ages, how many questions). No sign-in. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publicTest } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try { return successResponse(await publicTest((await params).slug)) } catch (e) { return fail(e) }
}
