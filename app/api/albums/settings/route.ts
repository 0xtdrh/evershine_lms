/** S2402: album settings (on, photos per session, a manager checks first) — the management. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { saveAlbumSettings } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

export async function PUT(req: NextRequest) {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await saveAlbumSettings(user!, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
