/** «What did you like most?» one tap at the exit (S1262). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { votePiece } from '@/lib/events/template-engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await votePiece(user!, (await params).id, String(((await req.json().catch(() => ({}))) as { pieceId?: string }).pieceId ?? ''))) } catch (e) { return fail(e) }
}
