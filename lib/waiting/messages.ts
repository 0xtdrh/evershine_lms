/**
 * The messages a family gets while its child waits, in the team's own words when the template was edited
 * (texts: ./message-texts.ts). A template that is switched off falls back to ours: an offer is never silent.
 * The messages themselves are switched on / off in Notifications (WAITING_LIST, SEAT_OFFER).
 */
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { fill, type Vars } from '@/lib/messages/render'
import { notifyFamilies, type NotifyContent } from '@/lib/notifications/events'
import type { Places } from '@/lib/places/rules'
import { logWaiting } from './engine'
import { WAITING_TEMPLATES, type WaitingTemplateKey } from './message-texts'
import { queueKey } from './queues-rules'
import { offerGroup, remindDue } from './rules'

const HOUR = 3_600_000

export const familyLink = () => `${(process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')}/dashboard/parent-home`
export const clock = (d: Date, ar: boolean) => d.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })

/** The template's text for one language each: `both` = the same value in both, `en` / `ar` = the words that change (a date). */
export async function waitingText(key: WaitingTemplateKey) {
  const own = await prisma.messageTemplate.findFirst({ where: { key, isActive: true }, select: { subjectEn: true, subjectAr: true, bodyEn: true, bodyAr: true } })
  const base = WAITING_TEMPLATES.find((t) => t.key === key)!
  return (both: Vars, en: Vars = {}, ar: Vars = {}): NotifyContent => ({
    title: fill(own?.subjectEn || base.subjectEn!, { ...both, ...en }), message: fill(own?.bodyEn || base.bodyEn, { ...both, ...en }),
    titleAr: fill(own?.subjectAr || base.subjectAr!, { ...both, ...ar }), messageAr: fill(own?.bodyAr || base.bodyAr, { ...both, ...ar }),
  })
}

const courseOf = (e: { subject: { name: string }; level: { name: string } | null }) => [e.subject.name, e.level?.name].filter(Boolean).join(' — ')

/** «He is in the list», and to the families already waiting «one more child and the group can start» (once each). Never throws. */
export async function tellJoined(entryId: string) {
  try {
    const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { studentId: true, subjectId: true, levelId: true, campusId: true, campus: { select: { name: true } }, subject: { select: { name: true } }, level: { select: { name: true } } } })
    if (!e) return
    const vars = { course: courseOf(e), branch: e.campus.name, link: familyLink() }
    const joined = await waitingText('WAIT_JOINED')
    await notifyFamilies([e.studentId], 'WAITING_LIST', (s) => ({ ...joined({ ...vars, child: s.firstName }), relatedId: entryId }))
    if (!e.levelId) return
    const here: Places = { all: false, campusIds: [e.campusId], groupIds: [], primary: e.campusId }
    const q = (await (await import('./queues')).queues(here, e.subjectId)).find((x) => x.key === queueKey(e.campusId, e.subjectId, e.levelId))
    if (!q || q.needed - q.waiting !== 1) return
    const others = await prisma.waitingListEntry.findMany({ where: { subjectId: e.subjectId, levelId: e.levelId, campusId: e.campusId, status: 'WAITING', studentId: { not: e.studentId } }, select: { id: true, studentId: true } })
    const told = new Set((await prisma.waitingEvent.findMany({ where: { entryId: { in: others.map((o) => o.id) }, kind: 'NEAR' }, select: { entryId: true } })).map((x) => x.entryId))
    const tell = others.filter((o) => !told.has(o.id))
    if (!tell.length) return
    await logWaiting(tell.map((o) => ({ entryId: o.id, studentId: o.studentId, kind: 'NEAR' as const })))
    const near = await waitingText('WAIT_NEAR')
    await notifyFamilies(tell.map((o) => o.studentId), 'WAITING_LIST', (s) => ({ ...near({ ...vars, child: s.firstName }), relatedId: tell.find((o) => o.studentId === s.id)?.id }))
  } catch (err) { console.error('[WAITING_TELL]', entryId, err) }
}

/** Offers that end in the next hours with no answer yet: one reminder each. */
export async function remindEnding(now = new Date()): Promise<number> {
  return withNamedLock('tn-waiting-remind', async () => {
    // an end in the morning is reminded the evening before, so look further than the 3 hours
    const rows = (await prisma.waitingListEntry.findMany({
      where: { status: 'WAITING', offerUntil: { gt: now, lte: new Date(now.getTime() + 18 * HOUR) }, offeredAt: { lt: new Date(now.getTime() - HOUR) } },
      select: { id: true, studentId: true, offeredAt: true, offerUntil: true, offerGroupId: true, classSectionId: true }, take: 200,
    })).filter((r) => remindDue(r.offerUntil!, now))
    if (!rows.length) return 0
    const done = await prisma.waitingEvent.findMany({ where: { entryId: { in: rows.map((r) => r.id) }, kind: 'REMIND' }, select: { entryId: true, createdAt: true } })
    const groups = await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => offerGroup(r)).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true } })
    const text = await waitingText('WAIT_ENDING')
    let sent = 0
    for (const r of rows.filter((x) => !done.some((d) => d.entryId === x.id && d.createdAt >= x.offeredAt!))) {
      const g = groups.find((x) => x.id === offerGroup(r))
      await logWaiting([{ entryId: r.id, studentId: r.studentId, kind: 'REMIND' }])
      sent += await notifyFamilies([r.studentId], 'SEAT_OFFER', (s) => ({
        ...text({ child: s.firstName, group: `${g?.className ?? ''} ${g?.sectionName ?? ''}`.trim(), link: familyLink() }, { when: clock(r.offerUntil!, false) }, { when: clock(r.offerUntil!, true) }), relatedId: r.id,
      })) ? 1 : 0
    }
    return sent
  }, () => 0, 2)
}
