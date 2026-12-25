/** S2402: POST { action: APPROVE | HIDE (why) | MARKETING (on) } — managers of the place; the uploader may hide his own photo. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { actPhoto } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ photoId: string }> }) {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await actPhoto(user!, (await params).photoId, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
