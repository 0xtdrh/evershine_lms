/** 6-1 forms: the choices of a «from the system» question (?field=) — names of active tracks / courses / levels / branches / groups. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { refOptions } from '@/lib/forms/engine'
import { fail } from '@/lib/forms/http'

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try { return successResponse(await refOptions((await params).slug, req.nextUrl.searchParams.get('field') ?? '')) } catch (e) { return fail(e) }
}
