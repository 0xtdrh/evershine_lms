/**
 * S711 (owner 11/12): certificates waiting for a manager's approval longer than `approvalRemindDays` → the branch
 * managers of the student's branch are reminded (Admins when the branch has none). Once per certificate (event REMIND).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { notifyUsers } from '@/lib/notifications/events'
import { getCertSettings } from './settings'
import { logCertEvent } from './engine'

export async function remindApprovals(): Promise<{ certificates: number; people: number }> {
  const { approvalRemindDays } = await getCertSettings()
  const before = new Date(Date.now() - approvalRemindDays * 86_400_000)
  const waiting = await prisma.certificate.findMany({
    where: { status: 'VALID', holdReason: 'APPROVAL', createdAt: { lt: before } },
    select: { id: true, student: { select: { campusId: true } } },
    take: 500,
  })
  if (!waiting.length) return { certificates: 0, people: 0 }
  const done = new Set((await prisma.certificateEvent.findMany({ where: { certificateId: { in: waiting.map((w) => w.id) }, kind: 'REMIND' }, select: { certificateId: true } })).map((e) => e.certificateId))
  const fresh = waiting.filter((w) => !done.has(w.id))
  if (!fresh.length) return { certificates: 0, people: 0 }
  const byCampus = new Map<string, string[]>()
  for (const w of fresh) byCampus.set(w.student.campusId, [...(byCampus.get(w.student.campusId) ?? []), w.id])
  let people = 0
  for (const [campusId, ids] of byCampus) {
    const bms = await prisma.branchManager.findMany({ where: { campusId, user: { isActive: true } }, select: { userId: true } })
    const to = bms.length ? bms.map((b) => b.userId) : (await prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } })).map((u) => u.id)
    people += await notifyUsers(to, 'CERT_APPROVAL_WAITING', {
      title: 'Certificates waiting for you', message: `${ids.length} certificate(s) have waited more than ${approvalRemindDays} days for your approval.`,
      titleAr: 'شهادات مستنياك', messageAr: `${arCount(ids.length, AR_NOUN.certificate)} مستنية موافقتك من أكتر من ${approvalRemindDays} أيام.`,
    })
    for (const id of ids) await logCertEvent(id, 'REMIND', null)
  }
  return { certificates: fresh.length, people }
}
