/** GET /api/access?subject=ROLE:X|TITLE:id|USER:id — the table; PUT { subject, changes } — change a role or a title. Super Admin only. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { parseSubject, setSubjectPermissions, tableOf } from '@/lib/access/engine'
import { changesSchema } from '@/lib/access/rules'
import { accessFail, superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const s = parseSubject(req.nextUrl.searchParams.get('subject'))
  if (!s) return errors.badRequest('subject = ROLE:<role> | TITLE:<id> | USER:<id>')
  try {
    return successResponse(await tableOf(s))
  } catch (e) {
    return accessFail(e)
  }
}

export async function PUT(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = changesSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const s = parseSubject(p.data.subject)
  if (!s) return errors.badRequest('Bad subject')
  try {
    return successResponse(await setSubjectPermissions(w.user!.id, s, p.data.changes as Parameters<typeof setSubjectPermissions>[2]))
  } catch (e) {
    return accessFail(e)
  }
}
