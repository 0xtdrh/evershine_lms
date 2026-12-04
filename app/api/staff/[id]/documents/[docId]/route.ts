/** S310 one paper: GET = open it (logged), DELETE = remove it. */
import { successResponse } from '@/lib/api-response'
import { readDocument, removeDocument } from '@/lib/staff/hr-engine'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string; docId: string }> }

export async function GET(_req: Request, { params }: P) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    const { id, docId } = await params
    const d = await readDocument(g.user!, id, docId)
    return new Response(new Uint8Array(d.data), {
      headers: {
        'Content-Type': d.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.fileName)}`,
      },
    })
  } catch (e) {
    return staffFail(e)
  }
}

export async function DELETE(_req: Request, { params }: P) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    const { id, docId } = await params
    return successResponse(await removeDocument(g.user!, id, docId))
  } catch (e) {
    return staffFail(e)
  }
}
