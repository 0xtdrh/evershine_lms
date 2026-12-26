/** 2-هـ (S2747 / S2060): the top of the student page — «needed now» and the facts the page did not show. Every line only for who may open its own screen. */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoToday, cairoNextMidnight } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { studentUpcomingSessions } from '@/lib/schedule/student-upcoming'

export interface NowLine { key: string; tone: 'bad' | 'wait' | 'info'; en: string; ar: string; href: string }
const DAY = 86_400_000
export async function studentNow(role: string, studentId: string): Promise<{ needs: NowLine[]; facts: NowLine[]; siblings: { id: string; name: string }[] }> {
  const can = (r: string, a = 'read') => checkPermission(role as never, r as never, a as never)
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, guardians: { select: { id: true, students: { where: { isActive: true, id: { not: studentId } }, select: { id: true, firstName: true, lastName: true } } } }, enrollments: { where: { status: 'ACTIVE' }, select: { classSection: { select: { className: true, sectionName: true, level: { select: { name: true } } } } } } } })
  if (!s) return { needs: [], facts: [], siblings: [] }
  const today = cairoToday(), start = new Date(`${today}T00:00:00Z`), end = cairoNextMidnight(today), needs: NowLine[] = [], facts: NowLine[] = [], since60 = new Date(Date.now() - 60 * DAY)
  const need = (key: string, tone: NowLine['tone'], en: string, ar: string, href: string) => needs.push({ key, tone, en, ar, href })
  const fact = (key: string, en: string, ar: string, href: string) => facts.push({ key, tone: 'info', en, ar, href })
  const gid = s.guardians.map((g) => g.id)
  await Promise.all([
    can('fees') && prisma.feeInvoice.findMany({ where: { studentId, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: start } }, select: { totalAmount: true, paidAmount: true, dueDate: true } }).then((r) => {
      if (!r.length) return
      const sum = r.reduce((t, x) => t + Number(x.totalAmount) - Number(x.paidAmount), 0), d = Math.max(...r.map((x) => Math.floor((start.getTime() - x.dueDate.getTime()) / DAY)))
      if (sum > 0) need('pay', 'bad', `${Math.round(sum)} EGP late by ${d} day(s)`, `${Math.round(sum)} ج.م متأخرين من ${arCount(d, AR_NOUN.day)}`, `/dashboard/fees?studentId=${studentId}`)
    }),
    can('complaints') && prisma.complaint.count({ where: { studentId, status: { in: ['NEW', 'IN_PROGRESS', 'PENDING'] } } }).then((n) => { if (n) need('complaint', 'bad', `${n} open complaint(s)`, n === 1 ? 'شكوى مفتوحة' : `${n} شكاوى مفتوحة`, '/dashboard/complaints') }),
    can('contact_logs') && prisma.contactLog.findFirst({ where: { studentId, followUpDoneAt: null, followUpAt: { not: null, lt: end } }, orderBy: { followUpAt: 'asc' }, select: { summary: true } }).then((r) => { if (r) need('call', 'bad', `Call the family: ${r.summary.slice(0, 80)}`, `كلّم الأهل: ${r.summary.slice(0, 80)}`, '/dashboard/follow-ups') }),
    can('renewals') && prisma.renewalRequest.findFirst({ where: { studentId, status: { in: ['PENDING', 'NO'] }, createdAt: { gte: since60 } }, orderBy: { createdAt: 'desc' }, select: { status: true } }).then((r) => { if (r) need('renew', r.status === 'NO' ? 'bad' : 'wait', r.status === 'NO' ? 'Said he will not continue' : 'Next month: waiting for the family’s answer', r.status === 'NO' ? 'قالوا مش هيكمّل' : 'الشهر الجاي: مستنيين رد الأهل', '/dashboard/renewals') }),
    can('absence_excuses') && prisma.absenceExcuse.count({ where: { studentId, status: 'PENDING' } }).then((n) => { if (n) need('excuse', 'wait', 'An absence excuse to answer', 'عذر غياب مستني رد', '/dashboard/absence-excuses') }),
    can('learning_followup') && prisma.learningFollowUp.findUnique({ where: { studentId }, select: { stage: true, lastActiveAt: true } }).then((r) => { if (!r) return; const d = Math.max(0, Math.floor((Date.now() - r.lastActiveAt.getTime()) / DAY)); if (r.stage >= 2) need('quiet', 'wait', `Did not open the platform for ${d} days`, `مافتحش المنصة من ${arCount(d, AR_NOUN.day)}`, '/dashboard/learning-follow-up'); else fact('active', d ? `Last on the platform ${d} day(s) ago` : 'On the platform today', d ? `آخر دخول للمنصة من ${arCount(d, AR_NOUN.day)}` : 'دخل المنصة النهارده', '/dashboard/learning-follow-up') }),
    can('inventory') && prisma.invUnit.findMany({ where: { locType: 'STUDENT', holderId: studentId }, select: { dueBackAt: true, item: { select: { nameAr: true, nameEn: true } } } }).then((r) => { for (const u of r) { const d = u.dueBackAt ? cairoToday(new Date(u.dueBackAt)) : null, late = !!d && d < today, dm = d?.split('-').reverse().slice(0, 2).join('/'); (late ? (a: string, b: string) => need('kit', 'bad', a, b, '/dashboard/inventory?tab=rented') : (a: string, b: string) => fact('kit', a, b, '/dashboard/inventory?tab=rented'))(`Has ${u.item.nameEn || u.item.nameAr}${dm ? `, back by ${dm}` : ''}`, `معاه ${u.item.nameAr}${dm ? `، يرجع ${dm}` : ''}`) } }),
    can('waiting_list') && prisma.waitingListEntry.findMany({ where: { studentId, status: 'WAITING' }, select: { offerUntil: true, subject: { select: { name: true } } } }).then((r) => { for (const w of r) fact('wait', `Waiting for ${w.subject.name}`, `في قايمة انتظار ${w.subject.name}`, '/dashboard/waiting-list') }),
    can('crm') && gid.length && prisma.crmContact.findFirst({ where: { guardianId: { in: gid } }, select: { id: true } }).then((c) => { if (c) fact('crm', 'Customer file', 'ملف العميل', `/dashboard/crm/${c.id}`) }),
    can('nova_daily') && prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { xp: true } }).then((r) => { if (r._sum.xp) fact('nova', `Nova: ${r._sum.xp} points`, `نوفا: ${r._sum.xp} نقطة`, '/dashboard/nova') }),
    can('nova_daily') && prisma.dailyPlay.findFirst({ where: { studentId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }).then((r) => { if (r) { const d = Math.max(0, Math.floor((Date.now() - r.createdAt.getTime()) / DAY)); fact('gym', d ? `Brain gym ${d} day(s) ago` : 'Brain gym today', d ? `جيم المخ من ${arCount(d, AR_NOUN.day)}` : 'لعب جيم المخ النهارده', '/dashboard/nova-daily') } }),
    can('ratings') && prisma.sessionFeedback.aggregate({ where: { studentId, createdAt: { gte: since60 } }, _avg: { rating: true }, _count: { _all: true } }).then((r) => { if (r._count._all) fact('rating', `Rates the sessions ${r._avg.rating?.toFixed(1)} of 5`, `تقييمه للحصص ${r._avg.rating?.toFixed(1)} من 5`, '/dashboard/ratings') }),
    can('class_sections') && studentUpcomingSessions(studentId, { days: 14, limit: 4 }).then(({ sessions }) => {
      const n = sessions.find((x) => x.status === 'SCHEDULED' || x.status === 'NOT_STARTED'); if (!n) return
      const dm = n.date.split('-').reverse().slice(0, 2).join('/')
      fact('next', `Next session ${n.date === today ? 'today' : dm} at ${n.time}`, `الحصة الجاية ${n.date === today ? 'النهارده' : dm} الساعة ${n.time}`, `/dashboard/groups?group=${n.groupId}`)
    }),
    can('events') && prisma.eventAttendee.findMany({ where: { studentId, booking: { status: 'CONFIRMED' }, event: { status: { not: 'CANCELLED' }, days: { some: { date: { gte: today } } } } }, distinct: ['eventId'], take: 2, select: { event: { select: { titleEn: true, titleAr: true, days: { where: { date: { gte: today } }, orderBy: { date: 'asc' }, take: 1, select: { date: true } } } } } }).then((r) => { for (const { event: e } of r) { const dm = e.days[0].date.split('-').reverse().slice(0, 2).join('/'); fact('event', `${e.titleEn || e.titleAr} on ${dm}`, `فعالية «${e.titleAr || e.titleEn}» يوم ${dm}`, '/dashboard/events') } }),
    can('tests') && prisma.familyMember.findMany({ where: { studentId }, select: { id: true } }).then((m) => prisma.testAttempt.findFirst({ where: { personKey: { in: [`s:${studentId}`, ...m.map((x) => `m:${x.id}`)] }, finishedAt: { not: null } }, orderBy: { finishedAt: 'desc' }, select: { testId: true, finishedAt: true } })).then(async (a) => {
      const t = a && await prisma.testDef.findUnique({ where: { id: a.testId }, select: { titleEn: true, titleAr: true } }); if (!a || !t) return
      const dm = cairoToday(a.finishedAt!).split('-').reverse().slice(0, 2).join('/')
      fact('test', `Did «${t.titleEn || t.titleAr}» on ${dm}`, `عمل «${t.titleAr || t.titleEn}» يوم ${dm}`, `/dashboard/tests/${a.testId}`)
    }),
  ].filter(Boolean))
  for (const e of s.enrollments) if (e.classSection?.level) facts.unshift({ key: 'level', tone: 'info', en: `${e.classSection.level.name} · ${e.classSection.className} ${e.classSection.sectionName}`.trim(), ar: `${e.classSection.level.name} · ${e.classSection.className} ${e.classSection.sectionName}`.trim(), href: '/dashboard/groups' })
  needs.sort((a, b) => Number(b.tone === 'bad') - Number(a.tone === 'bad'))
  const siblings = [...new Map(s.guardians.flatMap((g) => g.students).map((x) => [x.id, { id: x.id, name: `${x.firstName} ${x.lastName}`.trim() }])).values()]
  return { needs, facts, siblings }
}
