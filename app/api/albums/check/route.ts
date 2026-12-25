/** S2402: the photos of my places (?status=PENDING | APPROVED | HIDDEN | MARKETING) — managers. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { checkList } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

export async function GET(req: NextRequest) {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await checkList(user!, req.nextUrl.searchParams.get('status') ?? 'PENDING')) } catch (e) { return failed(e) }
}
