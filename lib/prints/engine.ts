/** S2765 (server): signatures + stamp once (AppSetting `prints.settings`, pictures = CertificateAsset), the check sheet (`prints.checks`), a real sample of each paper. */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission, type Action, type AcademicResource as Resource } from '@/lib/rbac'
import { staffNames } from '@/lib/contacts/contact-log'
import { canCustomise, checksOf, checkState, cleanPrints, isSigned, PAPERS, paperOf, PRINTS_DEFAULT, type PaperCheck, type PaperSet, type PrintsSettings } from './rules'

const KEY = 'prints.settings', CHECKED = 'prints.checks'
export class PrintError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }
type Me = { id: string; role: string }
export const printsSettings = async (): Promise<PrintsSettings> => cleanPrints(await getSetting<unknown>(KEY, PRINTS_DEFAULT))
export async function savePrints(raw: unknown, by: string) {
  const v = cleanPrints({ papers: (await printsSettings()).papers, ...(raw as object) }), ids = [...new Set([...v.signers.map((s) => s.imageId), v.stampId].filter((x): x is string => !!x))]
  if (ids.length && (await prisma.certificateAsset.count({ where: { id: { in: ids }, kind: 'SIGNATURE' } })) !== ids.length) throw new PrintError('NO_IMAGE', 'Upload the picture again · ارفع الصورة تاني')
  await setSetting(KEY, v, by)
  return v
}

/** What one paper carries (the «customise» button on it). The other papers are not touched. */
export async function savePaper(key: string, set: PaperSet, by: string) {
  const p = paperOf(key)
  if (!p || !canCustomise(p)) throw new PrintError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
  const now = await printsSettings(), v = cleanPrints({ ...now, papers: { ...now.papers, [key]: set } })
  await setSetting(KEY, v, by)
  return v.papers[key] ?? null
}

const FAMILY = new Set(['PARENT', 'GUARDIAN', 'STUDENT'])
async function picture(id: string | null | undefined) {
  if (!id) return null
  const a = await prisma.certificateAsset.findUnique({ where: { id }, select: { mime: true, bytes: true } })
  return a ? `data:${a.mime};base64,${Buffer.from(a.bytes).toString('base64')}` : null
}
/** What goes at the foot of one paper. A family gets it only on the papers a family may open. */
export async function footOf(me: Me, key: string) {
  const p = paperOf(key)
  if (!p || !canCustomise(p)) return null
  if (FAMILY.has(me.role) && !p.family) throw new PrintError('FORBIDDEN', 'Not allowed · مش مسموح', 403)
  const s = await printsSettings(), mine = s.papers[key]
  if (!mine) return null
  const person = async (id: string | null) => {
    const who = s.signers.find((x) => x.id === id)
    return who ? { nameAr: who.nameAr, nameEn: who.nameEn, titleAr: who.titleAr, titleEn: who.titleEn, image: await picture(who.imageId) } : null
  }
  return { signer: await person(mine.signer), signer2: await person(mine.signer2), stamp: mine.stamp ? await picture(s.stampId) : null, size: mine.size, place: mine.place, noteAr: mine.noteAr, noteEn: mine.noteEn }
}

/** The newest real paper of each kind (a sample from real life, not a drawn one). Each needs the read permission of its own screen. */
const NEWEST = { orderBy: { createdAt: 'desc' as const }, select: { id: true } }
const SAMPLE: Record<string, { perm: [Resource, Action]; url: () => Promise<string | null> }> = {
  receipt: { perm: ['fees', 'read'], url: async () => { const r = await prisma.feePayment.findFirst(NEWEST); return r && `/receipts/${r.id}` } },
  refund: { perm: ['refunds', 'read'], url: async () => { const r = await prisma.refund.findFirst(NEWEST); return r && `/refunds/${r.id}` } },
  topup: { perm: ['wallet', 'read'], url: async () => { const r = await prisma.walletTopUp.findFirst(NEWEST); return r && `/topups/${r.id}` } },
  walletStatement: { perm: ['wallet', 'read'], url: async () => { const r = await prisma.walletTopUp.findFirst({ orderBy: { createdAt: 'desc' }, select: { studentId: true } }); return r && `/wallet-statement/${r.studentId}` } },
  monthReport: { perm: ['month_close', 'read'], url: async () => { const r = await prisma.monthLock.findFirst({ where: { status: 'LOCKED' }, orderBy: { ym: 'desc' }, select: { ym: true, scopeKey: true } }); return r && `/reports/month/${r.ym}${r.scopeKey === 'ALL' ? '' : `?campusId=${r.scopeKey}`}` } },
  cashDay: { perm: ['treasury', 'read'], url: async () => `/reports/cash-day/${cairoToday()}` },
  booking: { perm: ['family_accounts', 'read'], url: async () => { const r = await prisma.courseBooking.findFirst(NEWEST); return r && `/reports/booking/${r.id}` } },
  groupRules: { perm: ['class_sections', 'read'], url: async () => { const r = await aGroup(); return r && `/reports/group-rules/${r}` } },
  classInvites: { perm: ['class_sections', 'read'], url: async () => { const r = await aGroup(); return r && `/reports/class-invites/${r}` } },
  studentMonth: { perm: ['students', 'read'], url: async () => { const r = await aChild(); return r && `/reports/student/${r.studentId}?kind=MONTHLY&group=${r.classSectionId}` } },
  monthCard: { perm: ['students', 'read'], url: async () => { const r = await aChild(); return r && `/reports/month-card/${r.studentId}?group=${r.classSectionId}` } },
  sessionReport: { perm: ['session_reports', 'read'], url: async () => { const r = await prisma.sessionReportStudent.findFirst({ orderBy: { report: { createdAt: 'desc' } }, select: { reportId: true, studentId: true } }); return r && `/reports/session/${r.reportId}?student=${r.studentId}` } },
  certificate: { perm: ['certificates', 'read'], url: async () => { const r = await prisma.certificate.findFirst({ where: { status: 'VALID' }, ...NEWEST }); return r && `/reports/certificates?ids=${r.id}` } },
  passport: { perm: ['passport', 'read'], url: async () => { const r = await aChild(); return r && `/passport/print/${r.studentId}` } },
  teacherPay: { perm: ['salaries', 'read'], url: async () => { const r = await prisma.teacher.findFirst({ where: { isActive: true, subjectOfferings: { some: {} } }, ...NEWEST }); return r && `/reports/teacher-pay/${r.id}` } },
  staffCertificate: { perm: ['certificates', 'read'], url: async () => { const r = await prisma.staffCertificate.findFirst(NEWEST); return r && `/reports/staff-certificate/${r.id}` } },
  partnerStatement: { perm: ['partner_finance', 'read'], url: async () => { const r = await prisma.partnerStatement.findFirst({ where: { status: { not: 'DRAFT' } }, ...NEWEST }); return r && `/reports/partner-statement/${r.id}` } },
  partnerContract: { perm: ['partners', 'read'], url: async () => { const r = await prisma.partner.findFirst(NEWEST); return r && `/reports/partner-contract/${r.id}` } },
  package: { perm: ['partners', 'read'], url: async () => { const r = await prisma.partnerPackage.findFirst(NEWEST); return r && `/reports/package/${r.id}` } },
  eventInvoice: { perm: ['events', 'read'], url: async () => { const r = await prisma.eventHost.findFirst({ orderBy: { eventId: 'desc' }, select: { eventId: true } }); return r && `/reports/event-invoice/${r.eventId}` } },
  eventPrints: { perm: ['events', 'read'], url: async () => { const r = await prisma.event.findFirst(NEWEST); return r && `/reports/event-prints/${r.id}` } },
  kitLabel: { perm: ['inventory', 'read'], url: async () => { const r = await prisma.invUnit.findFirst(NEWEST); return r && `/reports/inventory-labels?ids=${r.id}` } },
  weekFile: { perm: ['class_sections', 'update'], url: async () => { const r = await prisma.weekFile.findFirst({ where: { kind: 'FILE', openedAt: null, cancelledAt: null }, orderBy: { createdAt: 'desc' }, select: { classSectionId: true } }); return r && `/reports/week-files/${r.classSectionId}` } },
  rooms: { perm: ['class_sections', 'read'], url: async () => '/reports/rooms' },
}
const aGroup = async () => (await prisma.classSection.findFirst({ where: { status: 'ACTIVE', isActive: true }, orderBy: { createdAt: 'desc' }, select: { id: true } }))?.id ?? null
const aChild = () => prisma.enrollmentAttendanceRecord.findFirst({ orderBy: { attendanceDate: 'desc' }, select: { studentEnrollment: { select: { studentId: true, classSectionId: true } } } }).then((r) => r?.studentEnrollment ?? null)

const checks = () => getSetting<Record<string, PaperCheck>>(CHECKED, {})
export async function printsBoard(me: Me) {
  const [s, c] = await Promise.all([printsSettings(), checks()]), today = cairoToday()
  const canSet = checkPermission(me.role as never, 'platform_settings', 'update')
  const papers = await Promise.all(PAPERS.map(async (p) => {
    const x = SAMPLE[p.key], may = x ? checkPermission(me.role as never, ...x.perm) : checkPermission(me.role as never, 'documents', 'read'), signed = isSigned(s.papers[p.key])
    return may ? { ...p, sample: x ? await x.url().catch(() => null) : p.from, signedBy: s.papers[p.key] ?? null, toCheck: checksOf(p, signed), check: c[p.key] ?? null, state: checkState(c[p.key], today) } : null
  }))
  return { papers: papers.filter((p) => p !== null), signers: s.signers.map((x) => (canSet ? x : { ...x, imageId: null })), stampId: canSet ? s.stampId : null, canSet }
}

/** «I printed it»: what was fine; what is missing is written with it. */
export async function saveCheck(me: Me, i: { paper: string; good: string[]; note: string }) {
  const p = paperOf(i.paper)
  if (!p) throw new PrintError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
  const need = checksOf(p, isSigned((await printsSettings()).papers[p.key])), good = need.filter((k) => i.good.includes(k)), missing = need.filter((k) => !good.includes(k))
  if (missing.length && i.note.length < 3) throw new PrintError('NEEDS_NOTE', 'Write what was wrong · اكتب إيه اللي كان غلط')
  const row: PaperCheck = { at: cairoToday(), by: (await staffNames([me.id])).get(me.id) ?? '—', good, missing, note: i.note }
  await setSetting(CHECKED, { ...(await checks()), [p.key]: row }, me.id)
  return row
}
export const badPapers = async () => { const c = await checks(); return PAPERS.filter((p) => c[p.key]?.missing.length).length }
