/** 6-6: GET — who took the test and their results (tests:read). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { testResults } from '@/lib/tests/engine'
import { fail, staff } from '@/lib/tests/http'
import { checkPermission } from '@/lib/rbac'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const r = await testResults((await params).id)
    // hunt 18/12: the people who took a public test are leads — their mobile only for who works the CRM (never instructors)
    if (!checkPermission(user!.role as never, 'crm', 'read')) r.rows = r.rows.map((x) => ({ ...x, phone: null as unknown as string }))
    return successResponse(r)
  } catch (e) { return fail(e) }
}
