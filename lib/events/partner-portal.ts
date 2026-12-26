/**
 * Events batch 4 — what a partner sees of OUR events on its portal (S1233, S1245): only events it is part of. Never a parent's name,
 * phone or what a family paid; the names of children only to the owner of the place and only on the day itself (for its gate).
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import type { PortalCtx } from '@/lib/partner-portal/server'
import { EventsError, dayLine, lastDay } from './engine'
import { sortDays } from './rules'
import { shareFacts } from './partners'
import { eventShare, piecesOf, proposalSchema, ratingSchema, rolesOf } from './partner-rules'
import { onDay } from './special-rules'

const writes = (ctx: PortalCtx) => {
  if (ctx.preview) throw new EventsError('PREVIEW', 'You are only looking · إنت بتتفرّج بس', 403)
  if (ctx.role === 'VIEWER') throw new EventsError('FORBIDDEN', 'Your account reads only · حسابك للمتابعة بس', 403)
}

/** Does the Events screen open? A partner of events, or any partner that has an event. */
export async function hasEvents(ctx: Pick<PortalCtx, 'partnerId' | 'coops' | 'demo'>) {
  if (ctx.demo) return ctx.demo === 'EVENTS'
  return ctx.coops.includes('EVENTS') || (await prisma.eventPartner.count({ where: { partnerId: ctx.partnerId } })) > 0
}

const DEMO = {
  events: [{
    id: 'd1', title: { en: 'Robots open day', ar: 'يوم الروبوتات المفتوح' }, when: { en: 'Friday 5:00 pm', ar: 'الجمعة 5 م' }, status: 'PUBLISHED', roles: ['VENUE', 'REFERRER'], link: null, seats: 10, usedSeats: 6, holdUntil: null,
    booked: 24, brought: 6, came: 0, views: 180, scans: 0, agreed: null, share: null, benefits: [], names: null, canRate: false, myRating: null,
  }],
  templates: [{ id: 't1', title: { en: 'Build a robot', ar: 'ابني روبوت' }, summary: { en: 'Two hours, 7–12 years', ar: 'ساعتين، من 7 لـ 12 سنة' } }], proposals: [], canWrite: false,
}

export async function portalEvents(ctx: PortalCtx) {
  if (ctx.demo) return DEMO
  const today = cairoToday()
  const [rows, templates, asked] = await Promise.all([
    prisma.eventPartner.findMany({ where: { partnerId: ctx.partnerId, event: { status: { not: 'DRAFT' } } }, include: { event: { include: { days: true } } }, take: 60, orderBy: { createdAt: 'desc' } }),
    prisma.eventTemplate.findMany({ where: { status: 'APPROVED', partnerOk: true }, select: { id: true, titleEn: true, titleAr: true, summaryEn: true, summaryAr: true }, orderBy: { titleAr: 'asc' }, take: 40 }),
    prisma.eventProposal.findMany({ where: { partnerId: ctx.partnerId }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, title: true, date: true, status: true, reply: true } }),
  ])
  const events = []
  for (const r of rows) {
    const e = r.event, roles = rolesOf(r.roles), own = e.payPartnerId === ctx.partnerId, pieces = piecesOf(r.pieces), sponsor = roles.includes('SPONSOR')
    const f = await shareFacts(e.id, ctx.partnerId, own)
    const [links, booked, agreed] = await Promise.all([
      prisma.eventLink.findMany({ where: { eventId: e.id }, select: { channel: true, variant: true, code: true, views: true } }),
      prisma.eventAttendee.count({ where: { eventId: e.id, kind: 'CHILD', booking: { status: 'CONFIRMED' } } }),
      // a number, never who: the family's contact goes to the sponsor only through TechNova
      r.askContact ? prisma.eventBooking.count({ where: { eventId: e.id, status: 'CONFIRMED', partnerOk: true } }) : null,
    ])
    const mine = links.filter((l) => l.channel === `PARTNER:${ctx.partnerId}`)
    const isToday = e.status === 'PUBLISHED' && e.days.some((d) => d.date === today)
    const names = isToday && roles.includes('VENUE') && !ctx.switches.noNames
      ? (await prisma.eventAttendee.findMany({ where: { eventId: e.id, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, select: { name: true, days: true }, orderBy: { name: 'asc' } })).filter((a) => onDay(a.days, today)).map((a) => a.name.trim().split(/\s+/)[0])
      : null
    const money = ctx.role === 'MANAGER' && pieces.length && e.status !== 'CANCELLED' ? eventShare(pieces, f, own) : null
    const pack = r.pack as { ar: string; en: string; benefits: string[] } | null
    events.push({
      id: e.id, title: { en: e.titleEn, ar: e.titleAr }, when: { en: dayLine(e as never, false), ar: dayLine(e as never, true) }, date: sortDays(e.days)[0]?.date ?? '', status: e.status, roles,
      link: mine[0]?.code ?? null, seats: r.seats, usedSeats: f.booked, holdUntil: r.holdUntil, booked, brought: f.booked, came: f.came,
      views: sponsor ? links.reduce((s, l) => s + l.views, 0) : mine.reduce((s, l) => s + l.views, 0), agreed, benefits: pack?.benefits ?? [], names,
      // what it earns / pays by the event's agreement; the families' money only when it is the one who takes it
      share: money && { balance: money.balance, collected: own ? f.income : null, lines: money.lines.map((l) => ({ label: l.label, labelAr: l.labelAr, amount: l.amount, payer: l.payer })), settled: !!r.statementId },
      canRate: e.status === 'DONE' && !ctx.preview && ctx.role !== 'VIEWER', myRating: r.theirRating, over: lastDay(e as never).date < today,
    })
  }
  events.sort((a, b) => Number(a.over) - Number(b.over) || (a.over ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)))
  return {
    events, proposals: asked, canWrite: !ctx.preview && ctx.role !== 'VIEWER',
    templates: templates.map((t) => ({ id: t.id, title: { en: t.titleEn, ar: t.titleAr }, summary: { en: t.summaryEn, ar: t.summaryAr } })),
  }
}

export async function propose(ctx: PortalCtx, input: unknown) {
  writes(ctx)
  const v = proposalSchema.parse(input)
  if (v.date && v.date < cairoToday()) throw new EventsError('DATE', 'That day has passed · اليوم ده فات')
  if (v.templateId && !(await prisma.eventTemplate.count({ where: { id: v.templateId, status: 'APPROVED', partnerOk: true } }))) throw new EventsError('NOT_FOUND', 'This event is not offered any more · الفعالية دي مابقتش معروضة', 404)
  if ((await prisma.eventProposal.count({ where: { partnerId: ctx.partnerId, status: 'NEW' } })) >= 5) throw new EventsError('MANY', 'Five of your requests wait for our answer already · عندك 5 طلبات مستنيين ردنا بالفعل', 409)
  await prisma.eventProposal.create({ data: { partnerId: ctx.partnerId, templateId: v.templateId || null, title: v.title, date: v.date || null, children: v.children ?? null, idea: v.idea || null, byUserId: ctx.userId } })
  try {
    const { notifyUsers } = await import('@/lib/notifications/events')
    const people = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN'] } }, select: { id: true } })
    await notifyUsers(people.map((p) => p.id), 'PARTNER_REQUEST', { title: `${ctx.partnerName} proposes an event`, titleAr: `${ctx.partnerName} بيقترح فعالية`, message: `${v.title}. Answer from Events › Partners.`, messageAr: `${v.title}. رد عليه من الفعاليات › الشركا.`, relatedId: ctx.partnerId })
  } catch (err) { console.warn('[EVENT_PROPOSAL]', err) }
  return portalEvents(ctx)
}

export async function rateUs(ctx: PortalCtx, eventId: string, input: unknown) {
  writes(ctx)
  const v = ratingSchema.parse(input)
  const n = await prisma.eventPartner.updateMany({ where: { eventId, partnerId: ctx.partnerId, event: { status: 'DONE' } }, data: { theirRating: v.rating, theirNote: v.note || null } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  return portalEvents(ctx)
}
