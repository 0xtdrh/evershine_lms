/** S2494: sessions of the last 14 days with no photos (where somebody may be photographed) + groups whose families did not answer. Managers. */
import { successResponse } from '@/lib/api-response'
import { albumGaps } from '@/lib/albums/engine'
import { albumStaff, failed } from '@/lib/albums/http'

export async function GET() {
  const { error, user } = await albumStaff()
  if (error) return error
  try { return successResponse(await albumGaps(user!)) } catch (e) { return failed(e) }
}
