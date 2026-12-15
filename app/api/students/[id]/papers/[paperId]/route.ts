/** RL06 + NG25: one paper. GET = open it (office, or the family when it is shown to them; logged), PATCH = show to the parent / rename, DELETE. */
import { successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { openPaper, removePaper, updatePaper } from '@/lib/student-papers/engine'
import { paperFail } from '@/lib/student-papers/http'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string; paperId: string }> }

export async function GET(_req: Request, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const { id, paperId } = await params
    const p = await openPaper(session.user, id, paperId)
    return new Response(new Uint8Array(p.data), {
      headers: {
        'Content-Type': p.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(p.fileName)}`,
      },
    })
  } catch (e) {
    return paperFail(e)
  }
}

export async function PATCH(req: Request, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const { id, paperId } = await params
    const body = await req.json().catch(() => ({}))
    return successResponse(await updatePaper(session.user, id, paperId, body ?? {}))
  } catch (e) {
    return paperFail(e)
  }
}

export async function DELETE(_req: Request, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const { id, paperId } = await params
    return successResponse(await removePaper(session.user, id, paperId))
  } catch (e) {
    return paperFail(e)
  }
}
