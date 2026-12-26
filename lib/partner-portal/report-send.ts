/**
 * S2405 + S2413 (owner 24/12 «اعمله» + «قبل الاطلاق»): the month's report goes to the partner by itself, in ONE message with the
 * month's statement (and the term report after a month that ends a term). Runs from the daily job, right after the statements are made.
 * Rules (when, what is said): lib/partners/settings-rules.ts. Settings per company / kind / partner: lib/partners/settings.ts.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { notifyUsers } from '@/lib/notifications/events'
import { sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { companyPrefs, partnerPrefs } from '@/lib/partners/settings'
import { endsTerm, monthMessage, reportMonthOf, reportWindow, worthSending, type StatementFact } from '@/lib/partners/settings-rules'
import { monthReport } from './growth'

const dayStart = (ym: string) => new Date(`${ym}-01T00:00:00Z`)
const nextMonth = (ym: string) => { const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }

/** The partner's managers (the people who read reports and money), with their numbers for WhatsApp. */
async function managers(partnerId: string) {
  return prisma.user.findMany({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true }, select: { id: true, partnerPhone: true } })
}

/** One-month statements of `ym` the job made and shared without a message of their own (S2413). */
async function quietStatements(partnerId: string, ym: string): Promise<StatementFact[]> {
  const rows = await prisma.partnerStatement.findMany({
    where: { partnerId, auto: true, sharedAt: { not: null }, status: 'DRAFT', periodFrom: { gte: dayStart(ym), lt: dayStart(nextMonth(ym)) }, periodTo: { lt: dayStart(nextMonth(ym)) } },
    select: { number: true, autoApproveOn: true },
    orderBy: { number: 'asc' },
  })
  return rows.map((r) => ({ number: r.number, reviewUntil: r.autoApproveOn ? sessionDay(r.autoApproveOn.toISOString().slice(0, 10), true) : null }))
}

export interface SendResult { partnerId: string; ym: string; told: number; whatsapp: number; term: boolean; statements: string[] }

/** Send the month's message to one partner now (the job, or staff «send it now»). null = nothing to send / already sent. */
export async function sendMonthReport(partnerId: string, ym: string, opts: { force?: boolean } = {}): Promise<SendResult | null> {
  const prefs = (await partnerPrefs(partnerId)).reports
  if (!opts.force && !prefs.monthly) return null
  if (!opts.force && (await prisma.partnerReportSend.count({ where: { partnerId, ym, kind: 'MONTH' } }))) return null
  const rep = await monthReport(partnerId, ym)
  const groups = rep?.groups.length ?? 0
  const statements = prefs.withStatement ? await quietStatements(partnerId, ym) : []
  if (!worthSending(groups, statements.length)) return null
  const term = groups > 0 && endsTerm(ym, prefs)
  const msg = monthMessage(ym, rep ? { students: rep.totals.students, sessionsHeld: rep.totals.sessionsHeld, attendancePct: rep.totals.attendancePct, certificates: rep.certificates, groups } : null, statements, term)

  // the row first: a second run (or two servers) never sends the same month twice
  let rowId: string
  try {
    rowId = (await prisma.partnerReportSend.create({ data: { partnerId, ym, kind: 'MONTH', statements: statements.map((s) => s.number).join(',').slice(0, 255) || null } })).id
  } catch {
    if (!opts.force) return null
    rowId = (await prisma.partnerReportSend.findUnique({ where: { partnerId_ym_kind: { partnerId, ym, kind: 'MONTH' } }, select: { id: true } }))!.id
  }
  if (term) await prisma.partnerReportSend.create({ data: { partnerId, ym, kind: 'TERM' } }).catch(() => null)

  const people = await managers(partnerId)
  const told = await notifyUsers(people.map((p) => p.id), 'PARTNER_REPORT', { ...msg, relatedId: partnerId })
  let whatsapp = 0
  if (prefs.whatsapp) {
    for (const p of people) {
      if (!p.partnerPhone) continue
      try { if (await sendWhatsAppText(p.partnerPhone, `${msg.titleAr}\n${msg.messageAr}`, { kind: 'SERVICE' })) whatsapp++ } catch (err) { console.error('[partner-report] whatsapp failed', partnerId, err) }
    }
  }
  await prisma.partnerReportSend.update({ where: { id: rowId }, data: { told, whatsapp, sentAt: new Date() } })
  return { partnerId, ym, told, whatsapp, term, statements: statements.map((s) => s.number) }
}

/** Daily: in the first days of the month, every partner with sessions (or a statement) last month gets its month's message once. */
export async function partnerReportJob(today = cairoToday()) {
  const ym = reportMonthOf(today)
  const company = await companyPrefs()
  const partners = await prisma.partner.findMany({ where: { isActive: true }, select: { id: true, kind: true, switches: true } })
  const out = { sent: 0, term: 0, skipped: 0 }
  const { resolvePrefs } = await import('@/lib/partners/settings-rules')
  for (const p of partners) {
    if (!reportWindow(today, resolvePrefs(company, p.kind, p.switches).reports)) { out.skipped++; continue }
    try {
      const r = await sendMonthReport(p.id, ym)
      if (r) { out.sent++; if (r.term) out.term++ }
    } catch (err) { console.error('[partner-report] failed', p.id, err) }
  }
  return out
}

/** Staff: what was sent to this partner (newest first). */
export async function reportSends(partnerId: string) {
  return prisma.partnerReportSend.findMany({ where: { partnerId }, orderBy: [{ ym: 'desc' }, { kind: 'asc' }], take: 24 })
}
