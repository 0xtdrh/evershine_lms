/**
 * Item 6 batch 6-8: the registration report — the whole door in one page for N days: the 3-step funnel (where people stop,
 * per way in since د6 S422),
 * bookings by where they came from, forms / website requests, tests, gifts, the first-session guarantee, CRM speed.
 * Bookings + guarantee follow the person's places; the rest are company marketing numbers (no names).
 */
import { prisma } from '@/lib/prisma'
import { loadPlaces } from '@/lib/places/server'
import { funnelCounts } from './funnel'
import { stopsByMode } from './follow'

export async function registrationReport(user: { id: string; role: string }, days: number) {
  const since = new Date(Date.now() - Math.max(1, Math.min(365, days)) * 86_400_000)
  const p = await loadPlaces(user)
  const place = p.all ? {} : { campusId: { in: p.campusIds } }
  const [funnelRows, bookings, forms, website, attempts, tests, gifts, guarantee, contacts] = await Promise.all([
    prisma.registerFunnel.findMany({ where: { createdAt: { gte: since } }, select: { step: true, finishedAt: true, source: true, mode: true, remindedAt: true } }),
    prisma.courseBooking.findMany({ where: { createdAt: { gte: since }, ...place }, select: { source: true, status: true, campaign: true } }),
    prisma.formResponse.count({ where: { createdAt: { gte: since } } }),
    prisma.landingInquiry.count({ where: { createdAt: { gte: since } } }),
    prisma.testAttempt.findMany({ where: { createdAt: { gte: since } }, select: { testId: true, finishedAt: true } }),
    prisma.testDef.findMany({ select: { id: true, titleEn: true, titleAr: true, kind: true } }),
    prisma.giftClaim.findMany({ where: { createdAt: { gte: since } }, select: { source: true, rewardAt: true } }),
    prisma.guaranteeAnswer.findMany({ where: { createdAt: { gte: since } }, select: { answer: true, status: true, classSectionId: true } }),
    prisma.crmContact.findMany({ where: { createdAt: { gte: since } }, select: { firstDueAt: true, firstContactAt: true } }),
  ])
  const by = <T,>(rows: T[], key: (r: T) => string) => Object.entries(rows.reduce<Record<string, number>>((m, r) => { const k = key(r); m[k] = (m[k] ?? 0) + 1; return m }, {})).map(([k, n]) => ({ key: k, count: n })).sort((a, b) => b.count - a.count)
  const groupsSeen = p.all ? null : new Set((await prisma.classSection.findMany({ where: { id: { in: guarantee.map((g) => g.classSectionId) }, ...place }, select: { id: true } })).map((g) => g.id))
  const g = guarantee.filter((x) => !groupsSeen || groupsSeen.has(x.classSectionId))
  const late = contacts.filter((c) => c.firstDueAt && (c.firstContactAt ? c.firstContactAt > c.firstDueAt : c.firstDueAt < new Date())).length
  return {
    days,
    funnel: funnelCounts(funnelRows.filter((r) => r.mode === 'PUBLIC')),
    // finished registrations by where they came from (every way in; d7)
    funnelBySource: by(funnelRows.filter((r) => r.finishedAt), (r) => r.source || 'DIRECT'),
    // د6 S422: where people stop, per way in (family account / branch desk / the old public page)
    stops: stopsByMode(funnelRows),
    bookings: { total: bookings.length, confirmed: bookings.filter((b) => b.status === 'CONFIRMED').length, bySource: by(bookings, (b) => b.source || 'ACCOUNT'),
      // د7 «where did they come from»: the website button / campaign that brought the registration (?src=)
      byCampaign: by(bookings.filter((b) => b.campaign), (b) => b.campaign!) },
    forms, website,
    tests: tests.map((t) => ({ id: t.id, kind: t.kind, titleEn: t.titleEn, titleAr: t.titleAr, started: attempts.filter((a) => a.testId === t.id).length, finished: attempts.filter((a) => a.testId === t.id && a.finishedAt).length })).filter((t) => t.started),
    gifts: { total: gifts.length, fromAccounts: gifts.filter((x) => x.source === 'ACCOUNT').length, fromWebsite: gifts.filter((x) => x.source === 'WEBSITE').length, finished: gifts.filter((x) => x.rewardAt).length },
    guarantee: { total: g.length, happy: g.filter((x) => x.answer === 'HAPPY').length, change: g.filter((x) => x.answer === 'CHANGE').length, unhappy: g.filter((x) => x.answer === 'UNHAPPY').length, refunded: g.filter((x) => x.status === 'REFUNDED').length },
    crm: { newContacts: contacts.length, lateFirstContact: late },
  }
}
