/** Nova Daily: whose game is it — the signed-in student, or a parent playing with his young child (N3). null = not allowed. */
import { prisma } from '@/lib/prisma'
import { studentViewer } from '@/lib/students/access'

export async function childOf(user: { id: string; role: string }, studentId: unknown): Promise<string | null> {
  if (user.role === 'STUDENT') return (await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true } }))?.id ?? null
  return typeof studentId === 'string' && (await studentViewer(user as never, studentId)) === 'PARENT' ? studentId : null
}
