/** 6-1-ب: GET ?phone= — the branch desk types the mobile: the family and its children (staff only). Family: its own children. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { familyOf } from '@/lib/accounts/engine'
import { familyByPhone } from '@/lib/register/engine'
import { fail, who } from '@/lib/register/http'
import { familyPaths } from '@/lib/tests/path'

export async function GET(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  try {
    if (w.who!.kind === 'FAMILY') {
      const people = await familyOf(w.who!.guardianId)
      const paths = await familyPaths(w.who!.guardianId, people).catch(() => new Map()) // د3: the child's path result → its course first
      return successResponse({ guardianId: w.who!.guardianId, people: people.map((x) => ({ key: x.key, firstName: x.firstName, lastName: x.lastName, age: x.age, registrationNumber: x.registrationNumber, path: paths.get(x.key)?.track ?? null })) })
    }
    return successResponse(await familyByPhone(req.nextUrl.searchParams.get('phone') ?? ''))
  } catch (e) { return fail(e) }
}
