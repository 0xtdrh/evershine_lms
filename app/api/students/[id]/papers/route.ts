/** RL06 + NG25: a student's papers. GET = the list (office). POST body = the file; headers x-file-name, x-kind, x-title, x-family (1 / 0). */
import { createdResponse, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { addPaper, listPapers, PaperError } from '@/lib/student-papers/engine'
import { ISSUED_MAX_BYTES } from '@/lib/student-papers/rules'
import { paperFail } from '@/lib/student-papers/http'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    return successResponse(await listPapers(session.user, (await params).id))
  } catch (e) {
    return paperFail(e)
  }
}

export async function POST(req: Request, { params }: P) {
  const { session, error } = await requireSession()
  if (error) return error
  try {
    const len = Number(req.headers.get('content-length') || 0)
    if (len > ISSUED_MAX_BYTES + 1024) throw new PaperError('TOO_BIG', 'The file is too big · الملف كبير قوي')
    const bytes = Buffer.from(await req.arrayBuffer())
    const family = req.headers.get('x-family')
    return createdResponse(await addPaper(session.user, (await params).id, {
      kind: req.headers.get('x-kind'),
      title: decodeURIComponent(req.headers.get('x-title') || ''),
      fileName: decodeURIComponent(req.headers.get('x-file-name') || ''),
      mime: req.headers.get('content-type'),
      familyVisible: family === '1' ? true : family === '0' ? false : null,
      bytes,
    }))
  } catch (e) {
    return paperFail(e)
  }
}
