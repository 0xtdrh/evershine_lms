/** S2770: GET — the lesson the student left, or null. */
import { successResponse } from '@/lib/api-response'
import { portalLessonViewer } from '@/lib/lms/api'
import { continueLesson } from '@/lib/lms/continue'

export async function GET() {
  const { v, err } = await portalLessonViewer(null)
  if (err) return err
  return successResponse(v!.asParent ? null : await continueLesson(v!.studentId, v!.userId))
}
