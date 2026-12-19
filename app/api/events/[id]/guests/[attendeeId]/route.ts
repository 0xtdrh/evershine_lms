/** S1331: what the instructor gives a child for the passport. GET = a signed upload · PUT { note, projectUrl, video, addPhoto, removePhotos }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { saveGuestNote, uploadSignatureFor } from '@/lib/events/guest-staff'

type P = { params: Promise<{ id: string; attendeeId: string }> }

export async function GET(_: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  const p = await params
  try { return successResponse(await uploadSignatureFor(user!, p.id, p.attendeeId)) } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  const p = await params
  try { return successResponse(await saveGuestNote(user!, p.id, p.attendeeId, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
