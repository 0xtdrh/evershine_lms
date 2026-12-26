/**
 * 9-ب batch 3 (10/12) — what the print page draws for each certificate: its frozen words (snapshot) + the design picked
 * for its type and scope (design.ts pickTemplate). Places-limited; held (approval / payment) and revoked certificates are
 * never printed.
 */

import { prisma } from '@/lib/prisma'
import { loadPlaces, studentWhere, type Who } from '@/lib/places/server'
import { pickTemplate, type PrintData, type TemplateDesign, type CertPlace } from './design'
import { listDesigns } from './templates'
import { fullNameOf, type CertSnapshot } from './rules'

export interface PrintItem {
  /** event partners shown on the certificate */
  logos: string[]
  id: string
  number: string
  qr: string | null
  data: PrintData
  design: TemplateDesign | null
  designName: string | null
  designWhy: string
  copies: number
}

/** Branch / track / course / level of each certificate (for the design choice). */
async function placesOf(certs: { id: string; type: string; scopeKey: string | null; subjectId: string | null; student: { campusId: string }; levelResult: { studentEnrollment: { classSection: { levelId: string | null; campusId: string } } } | null }[]) {
  const levelIds = new Set<string>()
  const levelOf = new Map<string, string | null>()
  for (const c of certs) {
    const lid = c.levelResult?.studentEnrollment.classSection.levelId ?? (c.scopeKey?.startsWith('RECORDED:') ? c.scopeKey.slice(9) : null)
    levelOf.set(c.id, lid)
    if (lid) levelIds.add(lid)
  }
  const subjectIds = new Set(certs.map((c) => c.subjectId).filter((x): x is string => !!x))
  const [levels, subjects] = await Promise.all([
    levelIds.size ? prisma.level.findMany({ where: { id: { in: [...levelIds] } }, select: { id: true, subjectId: true } }) : [],
    prisma.academicSubject.findMany({ where: { id: { in: [...subjectIds, ...[]] } }, select: { id: true, trackId: true } }),
  ])
  const extraSubjects = levels.map((l) => l.subjectId).filter((s) => !subjectIds.has(s))
  const more = extraSubjects.length ? await prisma.academicSubject.findMany({ where: { id: { in: extraSubjects } }, select: { id: true, trackId: true } }) : []
  const trackOf = new Map([...subjects, ...more].map((s) => [s.id, s.trackId]))
  const out = new Map<string, CertPlace>()
  for (const c of certs) {
    const levelId = levelOf.get(c.id) ?? null
    const courseId = c.subjectId ?? levels.find((l) => l.id === levelId)?.subjectId ?? null
    out.set(c.id, {
      type: c.type, levelId, courseId, trackId: courseId ? trackOf.get(courseId) ?? null : null,
      campusId: c.levelResult?.studentEnrollment.classSection.campusId ?? c.student.campusId,
    })
  }
  return out
}

/** `familyStudentIds` (owner 11/12): a parent / student printing their OWN revealed certificates — no places, their children only. */
export async function printItems(user: Who, ids: string[], familyStudentIds?: string[]): Promise<PrintItem[]> {
  const places = familyStudentIds ? null : await loadPlaces(user)
  const own = familyStudentIds ? { studentId: { in: familyStudentIds.length ? familyStudentIds : ['__none__'] }, isRevealed: true } : null
  const certs = await prisma.certificate.findMany({
    where: { id: { in: ids.slice(0, 300) }, status: 'VALID', holdReason: null, ...(own ?? (places!.all ? {} : { student: studentWhere(places!) as never })) },
    select: {
      id: true, certificateNumber: true, title: true, type: true, issuedDate: true, qrCodeUrl: true, snapshot: true, scopeKey: true, subjectId: true, copies: true,
      student: { select: { firstName: true, lastName: true, fullNameEn: true, fullNameAr: true, campusId: true, campus: { select: { name: true } } } },
      subject: { select: { name: true } },
      levelResult: { select: { finalScore: true, studentEnrollment: { select: { classSection: { select: { levelId: true, campusId: true } } } } } },
    },
  })
  const where = await placesOf(certs as never)
  // S1129: the partner of each place (one query)
  const partnerRows = await prisma.campus.findMany({ where: { id: { in: [...new Set([...where.values()].map((w) => w.campusId))] }, partnerId: { not: null } }, select: { id: true, partner: { select: { id: true, name: true } } } })
  const partnerOf = new Map(partnerRows.map((c) => [c.id, c.partner?.name ?? null]))
  // S2410 + S133 (owner 24/12): the partner's logo beside ours on its children's certificates — partner setting «branding.certificates»
  const { companyPrefs, partnerPrefs } = await import('@/lib/partners/settings')
  const company = await companyPrefs()
  const logoRows = partnerRows.length ? await prisma.partnerLogo.findMany({ where: { partnerId: { in: [...new Set(partnerRows.map((c) => c.partner!.id))] } }, select: { partnerId: true, updatedAt: true } }) : []
  const logoAt = new Map(logoRows.map((l) => [l.partnerId, l.updatedAt.getTime()]))
  const partnerLogo = new Map<string, string>()
  for (const c of partnerRows) {
    if (!c.partner || !logoAt.has(c.partner.id) || !(await partnerPrefs(c.partner.id, company)).branding.certificates) continue
    partnerLogo.set(c.id, `/api/public/partner-logo/${c.partner.id}?v=${logoAt.get(c.partner.id)}`)
  }
  const designs = await listDesigns()
  // events batch 4 (S1232): the logos of the event's partners on its participation certificates
  const eventOf = (k: string | null) => (k?.startsWith('EVENT:') ? k.slice(6) : null)
  const { shownPartners } = await import('@/lib/events/partners')
  const logos = new Map(await Promise.all([...new Set(certs.map((c) => eventOf(c.scopeKey)).filter((x): x is string => !!x))].map(async (id) => [id, (await shownPartners(id)).map((p) => p.logo).filter((l): l is string => !!l).slice(0, 4)] as const)))
  const order = new Map(ids.map((id, i) => [id, i]))
  return certs
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .map((c) => {
      const snap = (c.snapshot ?? null) as Partial<CertSnapshot> | null
      const pick = pickTemplate(designs, where.get(c.id)!)
      return {
        logos: eventOf(c.scopeKey) ? logos.get(eventOf(c.scopeKey)!) ?? [] : partnerLogo.has(where.get(c.id)!.campusId) ? [partnerLogo.get(where.get(c.id)!.campusId)!] : [], id: c.id, number: c.certificateNumber, qr: c.qrCodeUrl, copies: c.copies,
        data: {
          number: c.certificateNumber, title: c.title,
          nameAr: snap?.fullNameAr ?? c.student.fullNameAr ?? null, nameEn: snap?.fullNameEn || fullNameOf(c.student),
          course: snap?.courseName ?? c.subject?.name ?? null, level: snap?.levelName ?? null, track: snap?.trackName ?? null,
          campus: snap?.campusName ?? c.student.campus?.name ?? null,
          partner: partnerOf.get(where.get(c.id)!.campusId) ?? null,
          issuedOn: snap?.issuedOn ?? c.issuedDate.toISOString().slice(0, 10),
          finalScore: c.levelResult?.finalScore ?? null,
        },
        design: pick.template?.design ?? null, designName: pick.template?.name ?? null, designWhy: pick.why,
      }
    })
}
