/** S166: write what happened to a task (who made it, moved it, changed the date / the person, checked, postponed, closed by
 *  itself, climbed). Never breaks the action. Its own file so the task engines can all use it without importing each other. */
import { prisma } from '@/lib/prisma'

export async function logTask(taskId: string, userId: string | null, action: string, detail?: string | null) {
  try { await prisma.workTaskLog.create({ data: { taskId, userId, action: action.slice(0, 20), detail: detail?.slice(0, 300) || null } }) } catch (e) { console.error('[WORK_LOG]', e) }
}
