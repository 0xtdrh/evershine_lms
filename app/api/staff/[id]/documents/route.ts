/** S310 papers: POST body = the file, headers x-file-name + x-kind (ID_CARD / CONTRACT / CERTIFICATE / OTHER). Kept in our DB. */
import { createdResponse } from '@/lib/api-response'
import { addDocument } from '@/lib/staff/hr-engine'
import { DOC_MAX_BYTES } from '@/lib/staff/hr-rules'
import { staffFail, staffGate } from '@/lib/staff/http'
import { StaffError } from '@/lib/staff/engine'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    const len = Number(req.headers.get('content-length') || 0)
    if (len > DOC_MAX_BYTES + 1024) throw new StaffError('TOO_BIG', 'The file must be under 3 MB · الملف لازم يكون أقل من 3 ميجا')
    const bytes = Buffer.from(await req.arrayBuffer())
    const fileName = decodeURIComponent(req.headers.get('x-file-name') || 'file')
    const mime = (req.headers.get('content-type') || '').split(';')[0].trim()
    return createdResponse(await addDocument(g.user!, (await params).id, { kind: req.headers.get('x-kind') || 'OTHER', fileName, mime, bytes }))
  } catch (e) {
    return staffFail(e)
  }
}
