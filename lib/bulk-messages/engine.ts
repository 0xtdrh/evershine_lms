/**
 * Batch B (owner 5/12) — one message to a list of families (server). Pure rules: ./rules.ts.
 * `familyList` builds the list inside the person's places (branch manager / secretary = own places, admin = all);
 * `sendBulk` re-builds the SAME list on the server and sends only to the families that were ticked in the preview.
 */
import { prisma } from '@/lib/prisma'
import { withMark } from '@/lib/http/once'
import { cairoToday } from '@/lib/dates/cairo'
import { BULK_FROM } from '@/lib/whatsapp/rules'
import { requestPlaces, canSeeGroup, type Who } from '@/lib/places/server'
import { allowsCampus, groupWhere, invoiceWhere, studentWhere } from '@/lib/places/rules'
import { whatsappLink } from '@/lib/messages/render'
import { BULK_AGAIN_MINUTES, bulkLine, fillText, keepPicked, notYetTold, oneRowPerFamily, textProblems, unreachedLine, type ListKind, type Row } from './rules'

export class BulkError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const OPEN = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']
const studentSel = { id: true, firstName: true, lastName: true, phoneNumber: true, gender: true, guardians: { where: { isActive: true }, select: { id: true, firstName: true, phoneNumber: true }, take: 1 } } as const
type S = { id: string; firstName: string; lastName: string; phoneNumber: string | null; gender?: string | null; guardians: { id: string; firstName: string | null; phoneNumber: string }[] }
const toRow = (s: S, extra: { group?: string | null; amount?: string | null } = {}): Row => ({ studentId: s.id, child: s.firstName, girl: s.gender === 'FEMALE', guardianId: s.guardians[0]?.id ?? null,
  // no guardian (an adult student): the message goes to his own phone, with his own name
  parent: s.guardians[0]?.firstName ?? s.firstName, phone: s.guardians[0]?.phoneNumber || s.phoneNumber || null, group: extra.group ?? null, amount: extra.amount ?? null })
const staffName = async (id: string) => {
  const { staffNames } = await import('@/lib/contacts/contact-log')
  const n = (await staffNames([id])).get(id) ?? ''
  return n.includes('@') || n === '—' ? '' : n.split(' ')[0]
}

export async function familyList(user: Who, q: { kind: ListKind; groupId?: string; campusId?: string; ids?: string }): Promise<Row[]> {
  const places = await requestPlaces(user)
  const sw = studentWhere(places)
  let rows: Row[] = []
  if (q.kind === 'GROUP') {
    if (!q.groupId) throw new BulkError('GROUP_REQUIRED', 'Pick a group · اختار جروب')
    if (!(await canSeeGroup(user, q.groupId))) throw new BulkError('FORBIDDEN', 'Not your group · الجروب مش عندك', 403)
    const en = await prisma.studentEnrollment.findMany({ where: { classSectionId: q.groupId, status: 'ACTIVE' }, select: { classSection: { select: { className: true } }, student: { select: studentSel } } }) as unknown as { classSection: { className: string } | null; student: S }[]
    rows = en.map((e) => toRow(e.student, { group: e.classSection?.className }))
  } else if (q.kind === 'BRANCH') {
    if (!q.campusId) throw new BulkError('BRANCH_REQUIRED', 'Pick a branch · اختار فرع')
    if (!places.all && !allowsCampus(places, q.campusId)) throw new BulkError('FORBIDDEN', 'Not your branch · الفرع مش عندك', 403)
    const st = await prisma.student.findMany({ where: { AND: [sw, { isActive: true, campusId: q.campusId, enrollments: { some: { status: 'ACTIVE' } } }] }, select: studentSel, take: 2000 }) as unknown as S[]
    rows = st.map((s) => toRow(s))
  } else if (q.kind === 'LATE_INVOICES') {
    const today = new Date(`${cairoToday()}T00:00:00Z`)
    const inv = await prisma.feeInvoice.findMany({ where: { AND: [invoiceWhere(places), { status: { in: OPEN as never[] }, dueDate: { lt: today } }] }, select: { totalAmount: true, paidAmount: true, student: { select: studentSel } }, orderBy: { dueDate: 'asc' }, take: 2000 }) as unknown as { totalAmount: unknown; paidAmount: unknown; student: S }[]
    rows = inv.map((i) => toRow(i.student, { amount: `${Math.round((Number(i.totalAmount) - Number(i.paidAmount)) * 100) / 100}` }))
  } else if (q.kind === 'ABSENT_TODAY') {
    const day = new Date(`${cairoToday()}T00:00:00Z`)
    const recs = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: day, status: 'ABSENT', studentEnrollment: { classSection: groupWhere(places) } } as never, select: { studentEnrollment: { select: { classSection: { select: { className: true } }, student: { select: studentSel } } } } }) as unknown as { studentEnrollment: { classSection: { className: string } | null; student: S } }[]
    rows = recs.map((r) => toRow(r.studentEnrollment.student, { group: r.studentEnrollment.classSection?.className }))
  } else if (q.kind === 'CHOSEN') {
    // S347: the ticked students — only those inside the person's places count
    const ids = [...new Set((q.ids ?? '').split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 300)
    if (!ids.length) throw new BulkError('NONE_CHOSEN', 'Tick the students first · علّم على الطلاب الأول')
    const st = await prisma.student.findMany({ where: { AND: [sw, { id: { in: ids } }] }, select: studentSel }) as unknown as S[]
    rows = st.map((s) => toRow(s))
  } else if (q.kind === 'WAITING_LIST') {
    const wl = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', ...(places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }) } as never, select: { studentId: true }, take: 2000 })
    const st = await prisma.student.findMany({ where: { id: { in: wl.map((w) => w.studentId).concat('-') } }, select: studentSel }) as unknown as S[]
    rows = st.map((s) => toRow(s))
  }
  return oneRowPerFamily(rows).sort((a, b) => a.child.localeCompare(b.child, 'ar'))
}

/** Preview: the list + the message filled for each family + the wa.me link (for sending by hand now). */
export async function previewBulk(user: Who, q: { kind: ListKind; groupId?: string; campusId?: string; ids?: string; text?: string }) {
  const rows = await familyList(user, q)
  const staff = await staffName(user.id)
  return rows.map((r) => {
    const msg = q.text ? fillText(q.text, { ...r, staff }) : ''
    return { ...r, message: msg, link: q.text && r.phone ? whatsappLink(r.phone, msg) : null }
  })
}

type BulkInput = { kind: ListKind; groupId?: string; campusId?: string; text: string; studentIds: string[] }
/** One send at a time for a person: no connection is held while it sends. The second press waits a little, then «who was told already» is read after the first one wrote it. */
export const sendBulk = (user: Who & { id: string }, v: BulkInput) => withMark(`bulk:${user.id}`, user.id, () => sendBulkOnce(user, v), () => {
  throw new BulkError('BUSY', 'Your last message is still going out. Look at the contact log, then try again in a moment · الرسالة اللي قبلها لسه بتتبعت. بص على سجل التواصل، وجرّب تاني بعد شوية', 409)
})

/** Send: the app message (event BULK_MESSAGE; WhatsApp too once the API is set) + a contact-log line per family. */
async function sendBulkOnce(user: Who & { id: string }, v: BulkInput) {
  const bad = textProblems(v.text)
  if (bad.length) throw new BulkError('BAD_TEXT', bad.includes('UNKNOWN_PLACEHOLDER') ? 'Only {parent} {child} {group} {amount} {staff} can be used · مسموح بس {parent} {child} {group} {amount} {staff}' : 'Never send passwords or password links · ممنوع تبعت باسورد أو لينك باسورد')
  const rows = keepPicked(await familyList(user, v), v.studentIds)
  if (!rows.length) throw new BulkError('EMPTY', 'Nobody to send to · مفيش حد يتبعتله')
  const { notifyFamilies } = await import('@/lib/notifications/events')
  const { logSystemContact } = await import('@/lib/contacts/contact-log')
  const staff = await staffName(user.id)
  let sent = 0
  // S2516: a send of 300 cut in the middle and pressed again goes on from where it stopped (the log line is the mark)
  const filled = rows.map((r) => { const msg = fillText(v.text, { ...r, staff }); return { ...r, msg, line: bulkLine(v.kind, msg) } })
  const told = await prisma.contactLog.findMany({ where: { studentId: { in: rows.map((r) => r.studentId) }, createdById: user.id, auto: true, createdAt: { gte: new Date(Date.now() - BULK_AGAIN_MINUTES * 60_000) } }, select: { studentId: true, summary: true } })
  const todo = notYetTold(filled, told)
  for (const { msg, line, ...r } of todo) {
    const n = await notifyFamilies([r.studentId], 'BULK_MESSAGE', () => ({ title: 'Message from TechNova', titleAr: 'رسالة من TechNova', message: msg, messageAr: msg, relatedId: r.studentId }), { bulk: rows.length > BULK_FROM })
    const wrote = n > 0 ? line : unreachedLine(line)
    if (n > 0 || !told.some((t) => t.studentId === r.studentId && t.summary === wrote)) await logSystemContact({ studentId: r.studentId, guardianId: r.guardianId, channel: 'WHATSAPP', reason: v.kind === 'LATE_INVOICES' ? 'PAYMENT' : v.kind === 'ABSENT_TODAY' ? 'ABSENCE' : 'OTHER', summary: wrote, userId: user.id })
    if (n > 0) sent++
  }
  return { families: rows.length, delivered: sent, already: rows.length - todo.length, links: rows.map((r) => ({ studentId: r.studentId, link: r.phone ? whatsappLink(r.phone, fillText(v.text, { ...r, staff })) : null })) }
}
