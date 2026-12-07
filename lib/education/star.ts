/**
 * Owner 4/12 (S299) — «star of the month» per branch. The system SUGGESTS the most improved student of each branch
 * (rank kind STAR, ≥ 5 points better); a manager (education_stats:approve; branch manager = own branch) APPROVES:
 *   passport stamp «Star of the month» (refKey STAR:<ym>:<campusId>) + an appreciation certificate (TN-CERT, ACHIEVEMENT,
 *   remarks STAR_MONTH:<ym>:<campusId>, hidden until revealed like every certificate). One star per branch per month.
 */
import { withNamedLock } from '@/lib/db/named-lock'
import QRCode from 'qrcode'
import { prisma } from '@/lib/prisma'
import { generateCertificateNumber } from '@/lib/certificates/generate-number'
import { ensurePassport } from '@/lib/passport/engine'
import { canSeeStudent } from '@/lib/places/server'
import { cairoToday } from '@/lib/dates/cairo'

type Who = { id: string; role: string }
export class StarError extends Error { constructor(public code: string, msg: string, public ar: string) { super(msg) } }

export const STAR_CODE = 'STAR_MONTH'
export const thisMonth = () => cairoToday().slice(0, 7)

async function starStamp() {
  const s = await prisma.passportStamp.findFirst({ where: { code: STAR_CODE } })
  if (s) return s
  return prisma.passportStamp.create({ data: { code: STAR_CODE, nameEn: 'Star of the month', nameAr: 'نجم الشهر', kind: 'MANUAL', shape: 'STAR', color: '#f59e0b', icon: '⭐', repeatable: true } })
}

/** The stars already approved this month (campusId → studentId). */
export async function starsOf(ym = thisMonth()) {
  const s = await prisma.passportStamp.findFirst({ where: { code: STAR_CODE }, select: { id: true } })
  if (!s) return new Map<string, string>()
  const rows = await prisma.studentStamp.findMany({ where: { stampId: s.id, refKey: { startsWith: `STAR:${ym}:` } }, select: { refKey: true, studentId: true } })
  return new Map(rows.map((r) => [r.refKey.split(':')[2], r.studentId]))
}

export async function approveStar(user: Who, studentId: string, ym = thisMonth()) {
  const st = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, firstName: true, lastName: true, campusId: true, campus: { select: { name: true } } } })
  if (!st) throw new StarError('NOT_FOUND', 'Student not found', 'الطالب مش موجود')
  if (!(await canSeeStudent(user as never, studentId))) throw new StarError('FORBIDDEN', 'Not your branch', 'الطالب مش في فرعك')
  const campusId = st.campusId
  return withNamedLock(`tn-star:${ym}:${campusId}`, () => approveOnce(user, st, ym), () => { throw new StarError('TAKEN', 'Being approved right now', 'بيتعتمد دلوقتي') }, 30)
}

async function approveOnce(user: Who, st: { id: string; campusId: string; campus: { name: string } }, ym: string) {
  const studentId = st.id
  const campusId = st.campusId
  if ((await starsOf(ym)).has(campusId)) throw new StarError('TAKEN', 'This branch already has a star this month', 'الفرع ده اتعتمد له نجم الشهر ده خلاص')
  const stamp = await starStamp()
  await ensurePassport(studentId)
  const refKey = `STAR:${ym}:${campusId}`.slice(0, 80)
  await prisma.studentStamp.create({ data: { stampId: stamp.id, studentId, refKey, label: ym, source: 'MANUAL', awardedById: user.id, note: `نجم الشهر ${ym} — ${st.campus.name}`.slice(0, 300) } })
  const tag = `STAR_MONTH:${ym}:${campusId}`
  if (!(await prisma.certificate.findFirst({ where: { studentId, remarks: tag } }))) {
    const certificateNumber = await generateCertificateNumber()
    const base = process.env.NEXT_PUBLIC_APP_URL || 'https://evershine-lms-technova.vercel.app'
    const qrCodeUrl = await QRCode.toDataURL(`${base}/verify/${certificateNumber}`, { errorCorrectionLevel: 'H', type: 'image/png', width: 300, margin: 2 })
    const tpl = await prisma.certificateTemplate.findFirst({ where: { isDefault: true }, select: { id: true } })
    await prisma.certificate.create({ data: { studentId, type: 'ACHIEVEMENT', title: `Star of the Month — ${st.campus.name} — ${ym}`, issuedBy: user.id, certificateNumber, qrCodeUrl, templateId: tpl?.id, remarks: tag, isRevealed: false } })
  }
  return { studentId, campusId, ym }
}
