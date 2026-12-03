/** Item 8-أ: a signed-in student joins the open live lesson of his group at once (no code). { token } or null when none is open. */
import { successResponse } from '@/lib/api-response'
import { portalLessonViewer } from '@/lib/lms/api'
import { joinByAccount } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function POST() {
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  if (v!.asParent) return successResponse(null)
  try { return successResponse(await joinByAccount(v!.studentId)) } catch (e) { return liveFail(e) }
}
