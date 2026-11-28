/** L5: GET [?s=<studentId> for a parent] — today's online sessions of the student with the Join state. */

import { successResponse } from '@/lib/api-response'
import { onlineViewer } from '@/lib/online/viewer'
import { myOnlineSessions } from '@/lib/online/engine'

export async function GET(req: Request) {
  const v = await onlineViewer(new URL(req.url).searchParams.get('s'))
  if (v.err) return v.err
  // S59: for a parent, each row says whether the parent may press «join» (else the child joins from their own account)
  const rows = await myOnlineSessions(v.studentId!)
  return successResponse(rows.map((r) => ({ ...r, byChild: v.parent ? !v.parentMayJoin : false })))
}
