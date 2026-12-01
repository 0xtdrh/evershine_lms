/** 6-1 forms: publish (a new version; answers keep theirs) — forms:update. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publishForm } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await publishForm(user!, (await params).id), 'Published') } catch (e) { return fail(e) }
}
