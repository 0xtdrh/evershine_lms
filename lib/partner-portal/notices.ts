/**
 * Partner notices (owner 24/12): who at a partner reads news about ONE group, and the notices sent there.
 * Readers = the partner's managers + coordinators, and a class teacher (VIEWER) only for the groups given to him.
 * S2425: another instructor for one session (with his first name: setting «notices.substituteName», owner «باسمه»). Used by S2406 (attendance sheet) too.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { notifyUsers, type EventKey } from '@/lib/notifications/events'
import { sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { partnerPrefs } from '@/lib/partners/settings'
import { substituteMessage } from '@/lib/partners/settings-rules'
import { cleanSlots, weeklySlotsOn } from '@/lib/groups/schedule-calendar'

/** The partner of a group's place (null = our own branch). */
export async function partnerOfGroup(classSectionId: string) {
  const g = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { className: true, sectionName: true, scheduleSlots: true, campus: { select: { partnerId: true } } } })
  return g?.campus.partnerId ? { partnerId: g.campus.partnerId, name: `${g.className ?? ''} ${g.sectionName ?? ''}`.trim(), slots: cleanSlots(g.scheduleSlots) } : null
}

/** Who reads news about this group at the partner. */
export async function readers(partnerId: string, classSectionId: string) {
  const users = await prisma.user.findMany({ where: { partnerId, role: 'PARTNER', isActive: true, partnerRole: { in: ['MANAGER', 'COORDINATOR', 'VIEWER'] } }, select: { id: true, partnerRole: true, partnerPhone: true } })
  const viewers = users.filter((u) => u.partnerRole === 'VIEWER').map((u) => u.id)
  const given = viewers.length ? new Set((await prisma.userGroupAccess.findMany({ where: { userId: { in: viewers }, classSectionId }, select: { userId: true } })).map((g) => g.userId)) : new Set<string>()
  return users.filter((u) => u.partnerRole !== 'VIEWER' || given.has(u.id))
}

/** Bell (+ WhatsApp when asked) to the readers of one group. Returns how many were told. */
export async function tellGroupReaders(partnerId: string, classSectionId: string, event: EventKey, msg: { title: string; titleAr: string; message: string; messageAr: string }, whatsapp: boolean) {
  const people = await readers(partnerId, classSectionId)
  const told = await notifyUsers(people.map((p) => p.id), event, { ...msg, relatedId: classSectionId })
  let sent = 0
  if (whatsapp) {
    for (const p of people) {
      if (!p.partnerPhone) continue
      try { if (await sendWhatsAppText(p.partnerPhone, `${msg.titleAr}\n${msg.messageAr}`, { kind: 'SERVICE' })) sent++ } catch (err) { console.error('[partner-notice] whatsapp failed', partnerId, event, err) }
    }
  }
  return { told, whatsapp: sent }
}

/** S2425: a substitute accepted a session of a partner's group → the partner is told (never breaks the caller). */
export async function substituteToPartner(classSectionId: string, day: string, substituteTeacherId: string) {
  try {
    if (day < cairoToday()) return null
    const g = await partnerOfGroup(classSectionId)
    if (!g) return null
    const prefs = (await partnerPrefs(g.partnerId)).notices
    if (!prefs.substitute) return null
    const trainer = prefs.substituteName ? (await prisma.teacher.findUnique({ where: { id: substituteTeacherId }, select: { firstName: true } }))?.firstName ?? null : null
    const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
    const time = weeklySlotsOn(g.slots, undefined, day).filter((x) => x.dayOfWeek === dow)[0]?.time ?? null
    const msg = substituteMessage(g.name, day, sessionDay(day, true), time, trainer)
    return await tellGroupReaders(g.partnerId, classSectionId, 'PARTNER_SUBSTITUTE', msg, prefs.whatsapp)
  } catch (err) {
    console.error('[PARTNER_SUBSTITUTE]', err)
    return null
  }
}
